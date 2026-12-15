import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { ProgramBuilder, decodeEntities, styleExpr } from './program.js';
import { SignalRegistry, inferKindFromTypeOrInit, normalizeInitForKind, shortenTsType, type ConversionResult } from './shared.js';
import { splitClassExpr, type ElementView, type View } from './view.js';

export interface ReactConvertOptions {
  filename?: string;
  baseDir?: string;
  extraCss?: string;
}

/** Names that mean something else where a piece of JSX sits (list item, index...) */
interface Scope {
  rename: Map<string, string>;
}

/** Converts a React + TypeScript component (`.tsx` / `.jsx`) into dense, strictly typed MTRX. */
export function convertReactToMtrx(source: string, options: ReactConvertOptions = {}): ConversionResult {
  const sf = ts.createSourceFile(options.filename ?? 'App.tsx', source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  const signals = new SignalRegistry();
  const out = new ProgramBuilder('react', sf, signals);
  const css: string[] = [];

  // --------------------------------------------------------------------------
  // 1. Top level: types, constants, helpers, and the component itself
  // --------------------------------------------------------------------------
  const components: Array<{ name: string; body: ts.Block | ts.Expression; main: boolean }> = [];
  const helpers: Array<[string, FnNode]> = [];
  const constants: string[] = [];
  let exported = '';

  for (const stmt of sf.statements) {
    if (ts.isImportDeclaration(stmt)) {
      const spec = ts.isStringLiteral(stmt.moduleSpecifier) ? stmt.moduleSpecifier.text : '';
      const file = spec.endsWith('.css') && options.baseDir ? path.resolve(options.baseDir, spec) : '';
      if (file && fs.existsSync(file)) css.push(fs.readFileSync(file, 'utf-8'));
      continue;
    }
    if (ts.isExportAssignment(stmt)) {
      if (ts.isIdentifier(stmt.expression)) exported = stmt.expression.text;
      continue;
    }
    if (out.typeDecl(stmt)) continue;
    const isDefault = ts.canHaveModifiers(stmt) && Boolean(ts.getModifiers(stmt)?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword));
    if (ts.isFunctionDeclaration(stmt) && stmt.body) {
      const name = stmt.name?.text ?? 'App';
      if (holdsJsx(stmt.body)) components.push({ name, body: stmt.body, main: isDefault });
      else helpers.push([name, stmt]);
      continue;
    }
    if (ts.isVariableStatement(stmt)) {
      let handled = false;
      for (const d of stmt.declarationList.declarations) {
        const fn = d.initializer && ts.isIdentifier(d.name) ? asFunction(d.initializer) : null;
        if (!fn || !ts.isIdentifier(d.name)) continue;
        handled = true;
        if (holdsJsx(fn.body!)) components.push({ name: d.name.text, body: fn.body as ts.Block, main: false });
        else helpers.push([d.name.text, fn]);
      }
      if (!handled) constants.push(stmt.getText(sf));
      continue;
    }
    constants.push(stmt.getText(sf));
  }

  const main = components.find((c) => c.name === exported) ?? components.find((c) => c.main) ?? components[components.length - 1];
  for (const c of components) if (c !== main) out.warn(`Le composant « ${c.name} » n'est pas converti : le réécrire avec C ${c.name}(…){…}.`);
  for (const [name, fn] of helpers) out.declareFn(name, fn);

  // --------------------------------------------------------------------------
  // 2. Hooks and local functions
  // --------------------------------------------------------------------------
  const fnNames = new Set(helpers.map(([name]) => name));
  const local: Array<[string, FnNode]> = [];
  const effects: ts.CallExpression[] = [];
  let root: ts.Expression | undefined;

  if (!main) out.warn('Aucun composant React renvoyant du JSX.');
  else if (!ts.isBlock(main.body)) root = main.body;
  else {
    for (const stmt of main.body.statements) {
      if (ts.isReturnStatement(stmt)) {
        root = stmt.expression;
        continue;
      }
      if (ts.isFunctionDeclaration(stmt) && stmt.name) {
        local.push([stmt.name.text, stmt]);
        continue;
      }
      if (ts.isExpressionStatement(stmt) && isHook(stmt.expression, 'useEffect', 'useLayoutEffect')) {
        effects.push(stmt.expression as ts.CallExpression);
        continue;
      }
      if (!ts.isVariableStatement(stmt)) {
        out.warn(`Instruction non reprise : ${stmt.getText(sf).slice(0, 60)}`);
        continue;
      }
      for (const d of stmt.declarationList.declarations) if (d.initializer) declare(d, d.initializer);
    }
    for (const [name, fn] of local) {
      fnNames.add(name);
      out.declareFn(name, fn);
    }
  }

  function declare(d: ts.VariableDeclaration, init: ts.Expression): void {
    if (isHook(init, 'useState') && ts.isArrayBindingPattern(d.name)) {
      const [value, setter] = d.name.elements.map((e) => (ts.isBindingElement(e) && ts.isIdentifier(e.name) ? e.name.text : undefined));
      if (!value) return;
      const first = init.arguments[0];
      const lazy = first && ts.isArrowFunction(first);
      const text = lazy ? `(${first.getText(sf)})()` : (first?.getText(sf) ?? 'undefined');
      const tsType = init.typeArguments?.[0] && shortenTsType(init.typeArguments[0].getText(sf));
      const kind = inferKindFromTypeOrInit(tsType, text);
      signals.register({ name: value, setterName: setter, kind, tsType, initializer: normalizeInitForKind(text, kind) });
      return;
    }
    if (!ts.isIdentifier(d.name)) {
      out.warn(`Déclaration non reprise : ${d.getText(sf).slice(0, 60)}`);
      return;
    }
    const name = d.name.text;
    if (isHook(init, 'useRef')) {
      const type = init.typeArguments?.[0] ? `:{current:${init.typeArguments[0].getText(sf)}}` : '';
      constants.push(`const ${name}${type}={current:${init.arguments[0]?.getText(sf) ?? 'null'}}`);
      return;
    }
    const fn = asFunction(init);
    if (fn) local.push([name, fn]);
    else if (isHook(init, 'useMemo')) signals.register({ name, kind: 'val', isComputed: true, initializer: `(${init.arguments[0].getText(sf)})()` });
    else if (ts.isCallExpression(init) && /^use[A-Z]/.test(init.expression.getText(sf))) out.warn(`Hook « ${init.expression.getText(sf)} » sans équivalent direct : à reprendre à la main.`);
    // A plain value recomputed at each render
    else signals.register({ name, kind: 'val', isComputed: true, initializer: init.getText(sf) });
  }

  for (const c of constants) out.constant(out.code(c));
  for (const [name, fn] of [...helpers, ...local]) out.fn(name, fn);
  for (const call of effects) {
    const cb = call.arguments[0];
    if (!cb || !ts.isArrowFunction(cb)) continue;
    let body = cb.body.getText(sf);
    if (ts.isBlock(cb.body)) {
      const kept = cb.body.statements.filter((s) => !ts.isReturnStatement(s));
      if (kept.length < cb.body.statements.length) out.warn('useEffect : la fonction de nettoyage renvoyée n\'est pas reprise.');
      body = `{${kept.map((s) => s.getText(sf)).join('\n')}}`;
    }
    const deps = call.arguments[1];
    const code = out.code(`()=>${body}`);
    if (deps && ts.isArrayLiteralExpression(deps) && !deps.elements.length) out.once(code);
    else out.effect(code.slice(code.indexOf('=>') + 2));
  }

  // --------------------------------------------------------------------------
  // 3. JSX → neutral tree
  // --------------------------------------------------------------------------
  const top: Scope = { rename: new Map() };
  const code = (n: ts.Node, scope: Scope) => out.code(n.getText(sf), { rename: scope.rename });

  const handler = (expr: ts.Expression, scope: Scope): string => {
    const e = unwrap(expr);
    if (ts.isIdentifier(e)) {
      const setter = signals.setter(e.text);
      return setter ? out.code(`${e.text}($ev)`, { rename: scope.rename }) : fnNames.has(e.text) ? out.callByName(e.text) : `${e.text}($ev)`;
    }
    if (ts.isArrowFunction(e) || ts.isFunctionExpression(e)) {
      const p = e.parameters[0];
      const rename = new Map(scope.rename);
      if (p && !ts.isIdentifier(p.name)) return `(${code(e, scope)})($ev)`;
      if (p) rename.set(p.name.getText(sf), '$ev');
      const text = ts.isBlock(e.body) ? e.body.statements.map((s) => s.getText(sf).replace(/;?$/, ';')).join('') : e.body.getText(sf);
      return out.code(text, { rename }).replace(/;$/, '');
    }
    return `(${code(e, scope)})($ev)`;
  };

  const element = (node: ts.JsxElement | ts.JsxSelfClosingElement, scope: Scope): View => {
    const open = ts.isJsxElement(node) ? node.openingElement : node;
    const tag = open.tagName.getText(sf);
    const el: ElementView = { kind: 'el', tag, classes: [], attrs: [], events: [], children: ts.isJsxElement(node) ? children(node.children, scope) : [] };
    if (/^[A-Z]/.test(tag)) {
      out.warn(`<${tag}> : composant à reprendre, seul son contenu est converti.`);
      el.tag = 'div';
    }
    for (const prop of open.attributes.properties) {
      if (!ts.isJsxAttribute(prop)) {
        out.warn(`<${tag}> : attributs {...} non repris.`);
        continue;
      }
      const raw = prop.name.getText(sf);
      const init = prop.initializer;
      const expr = init && ts.isJsxExpression(init) ? init.expression && unwrap(init.expression) : undefined;
      const text = init && ts.isStringLiteral(init) ? decodeEntities(init.text) : expr && ts.isStringLiteralLike(expr) ? expr.text : undefined;
      if (raw === 'key' || raw === 'ref' || raw === 'dangerouslySetInnerHTML') {
        if (raw !== 'key') out.warn(`<${tag}> : « ${raw} » non repris.`);
      } else if (raw === 'className' || raw === 'class') {
        if (text !== undefined) el.classes.push(...text.split(/\s+/).filter(Boolean));
        else if (expr) {
          const split = splitClassExpr(code(expr, scope));
          el.classes.push(...split.classes);
          el.classExpr = split.expr;
        }
      } else if (/^on[A-Z]/.test(raw)) {
        if (!expr) continue;
        const type = attr(open, 'type', sf);
        const name = raw === 'onChange' ? (tag === 'select' || /^(checkbox|radio|file)$/.test(type ?? '') ? 'change' : 'input') : raw === 'onDoubleClick' ? 'dblclick' : raw.slice(2).toLowerCase();
        el.events.push({ name, code: handler(expr, scope) });
      } else {
        const name = raw === 'htmlFor' ? 'for' : raw === 'defaultValue' ? 'value' : /^(aria-|data-)/.test(raw) ? raw : /^(viewBox|preserveAspectRatio|pathLength|gradientUnits|clipPathUnits)$/.test(raw) ? raw : /^(stroke|fill|font|text|stop|clip)[A-Z]/.test(raw) ? raw.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`) : raw.toLowerCase();
        if (text !== undefined) el.attrs.push({ name, value: text });
        else if (!init) el.attrs.push({ name });
        else if (expr?.kind === ts.SyntaxKind.TrueKeyword) el.attrs.push({ name });
        else if (expr && ts.isNumericLiteral(expr)) el.attrs.push({ name, value: expr.text });
        else if (expr && expr.kind !== ts.SyntaxKind.FalseKeyword) el.attrs.push({ name, expr: raw === 'style' ? out.code(styleExpr(expr.getText(sf)), { rename: scope.rename }) : code(expr, scope) });
      }
    }
    bindField(el);
    return el;
  };

  const expression = (raw: ts.Expression, scope: Scope): View[] => {
    const e = unwrap(raw);
    if (ts.isJsxElement(e) || ts.isJsxSelfClosingElement(e)) return [element(e, scope)];
    if (ts.isJsxFragment(e)) return children(e.children, scope);
    if (ts.isStringLiteralLike(e)) return e.text ? [{ kind: 'text', text: e.text }] : [];
    if (ts.isNumericLiteral(e)) return [{ kind: 'text', text: e.text }];
    if (e.kind === ts.SyntaxKind.NullKeyword || e.kind === ts.SyntaxKind.TrueKeyword || e.kind === ts.SyntaxKind.FalseKeyword || (ts.isIdentifier(e) && e.text === 'undefined')) return [];

    if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
      if (holdsJsx(e.right)) return [{ kind: 'if', branches: [{ cond: code(e.left, scope), body: expression(e.right, scope) }] }];
      return [{ kind: 'expr', code: out.code(`(${e.left.getText(sf)})?(${e.right.getText(sf)}):""`, { rename: scope.rename }) }];
    }
    if (ts.isConditionalExpression(e) && holdsJsx(e)) {
      const branches: Array<{ cond?: string; body: View[] }> = [];
      let cur: ts.Expression = e;
      while (ts.isConditionalExpression(cur)) {
        branches.push({ cond: code(cur.condition, scope), body: expression(cur.whenTrue, scope) });
        cur = unwrap(cur.whenFalse);
      }
      const last = expression(cur, scope);
      if (last.length) branches.push({ body: last });
      if (branches.length === 2 && !branches[0].body.length && !branches[1].cond) {
        return [{ kind: 'if', branches: [{ cond: out.code(`!(${e.condition.getText(sf)})`, { rename: scope.rename }), body: last }] }];
      }
      return [{ kind: 'if', branches }];
    }
    if (ts.isCallExpression(e) && ts.isPropertyAccessExpression(e.expression) && e.expression.name.text === 'map' && holdsJsx(e.arguments[0])) {
      const cb = e.arguments[0];
      if (ts.isArrowFunction(cb) || ts.isFunctionExpression(cb)) {
        const list = code(e.expression.expression, scope);
        const rename = new Map(scope.rename);
        const [item, index] = cb.parameters;
        if (item && ts.isIdentifier(item.name)) rename.set(item.name.text, 'it');
        else if (item && ts.isObjectBindingPattern(item.name)) {
          for (const b of item.name.elements) if (ts.isIdentifier(b.name)) rename.set(b.name.text, `it.${(b.propertyName ?? b.name).getText(sf)}`);
        } else if (item && ts.isArrayBindingPattern(item.name)) item.name.elements.forEach((b, i) => ts.isBindingElement(b) && ts.isIdentifier(b.name) && rename.set(b.name.text, `it[${i}]`));
        if (index && ts.isIdentifier(index.name)) rename.set(index.name.text, /^[\w$]+$/.test(list) ? `${list}.indexOf(it)` : `(${list}).indexOf(it)`);
        let body: ts.Expression | undefined = ts.isBlock(cb.body) ? undefined : cb.body;
        if (ts.isBlock(cb.body)) {
          for (const s of cb.body.statements) {
            if (ts.isReturnStatement(s)) body = s.expression;
            else if (ts.isVariableStatement(s)) {
              for (const d of s.declarationList.declarations) {
                if (ts.isIdentifier(d.name) && d.initializer) rename.set(d.name.text, `(${out.code(d.initializer.getText(sf), { rename })})`);
              }
            } else out.warn(`Liste ${list} : instruction non reprise : ${s.getText(sf).slice(0, 50)}`);
          }
        }
        return body ? [{ kind: 'list', source: list, body: expression(body, { rename }) }] : [];
      }
    }
    if (holdsJsx(e)) {
      out.warn(`JSX non converti : ${e.getText(sf).slice(0, 60)}`);
      return [];
    }
    return [{ kind: 'expr', code: code(e, scope) }];
  };

  const children = (kids: readonly ts.JsxChild[], scope: Scope): View[] =>
    kids.flatMap((k): View[] => {
      if (ts.isJsxText(k)) {
        const text = jsxText(k.text);
        return text ? [{ kind: 'text', text }] : [];
      }
      if (ts.isJsxExpression(k)) return k.expression ? expression(k.expression, scope) : [];
      return expression(k, scope);
    });

  return out.finish(root ? expression(root, top) : [], [...css, options.extraCss ?? ''].filter(Boolean).join('\n'));
}

type FnNode = ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction;

/** `value={x} onChange={e => setX(e.target.value)}` → one two-way bound field */
function bindField(el: ElementView): void {
  if (!/^(input|select|textarea)$/.test(el.tag)) return;
  const i = el.attrs.findIndex((a) => (a.name === 'value' || a.name === 'checked') && /^[$\w]+$/.test(a.expr ?? ''));
  if (i < 0) return;
  const sig = el.attrs[i].expr!;
  if (!/^(\$|_b_)/.test(sig)) return;
  const j = el.events.findIndex((e) => e.name === 'input' || e.name === 'change');
  const set = el.events[j]?.code.replace(/\s/g, '');
  const field = el.attrs[i].name === 'checked' ? 'checked' : 'value';
  const isNum = el.attrs.some((a) => a.name === 'type' && /^(number|range)$/.test(a.value ?? ''));
  const exact = [`${sig}=$ev.target.${field}`, `${sig}=$ev.currentTarget.${field}`, ...(field === 'checked' ? [`${sig}=!${sig}`] : []), ...(isNum ? [`${sig}=Number($ev.target.value)`, `${sig}=+$ev.target.value`, `${sig}=parseFloat($ev.target.value)`] : [])];
  // A typed list of values: `setFilter(e.target.value as Filter)`
  const bare = set?.replace(/^(\S+?\.value)as.+$/, '$1');
  if (!bare || !exact.includes(bare)) return;
  if (set !== bare && el.tag === 'select') return;
  el.model = sig;
  el.attrs.splice(i, 1);
  el.events.splice(j, 1);
}

/** JSX whitespace: a line break and its indentation vanish, spaces inside a line stay. */
function jsxText(raw: string): string {
  const lines = raw.split('\n');
  return decodeEntities(
    lines
      .map((l, i) => {
        let t = l.replace(/\t/g, ' ');
        if (i > 0) t = t.trimStart();
        if (i < lines.length - 1) t = t.trimEnd();
        return t;
      })
      .filter(Boolean)
      .join(' ')
  );
}

function attr(open: ts.JsxOpeningLikeElement, name: string, sf: ts.SourceFile): string | undefined {
  for (const p of open.attributes.properties) {
    if (ts.isJsxAttribute(p) && p.name.getText(sf) === name && p.initializer && ts.isStringLiteral(p.initializer)) return p.initializer.text;
  }
  return undefined;
}

function unwrap(e: ts.Expression): ts.Expression {
  while (ts.isParenthesizedExpression(e)) e = e.expression;
  return e;
}

function isHook(e: ts.Node, ...names: string[]): e is ts.CallExpression {
  return ts.isCallExpression(e) && names.includes(e.expression.getText().replace(/^React\./, ''));
}

function asFunction(init: ts.Expression): FnNode | null {
  const e = isHook(init, 'useCallback', 'memo') ? init.arguments[0] : init;
  return e && (ts.isArrowFunction(e) || ts.isFunctionExpression(e)) ? e : null;
}

function holdsJsx(node: ts.Node | undefined): boolean {
  if (!node) return false;
  if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node)) return true;
  return Boolean(ts.forEachChild(node, (c) => holdsJsx(c) || undefined));
}
