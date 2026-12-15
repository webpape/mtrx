import { parse as parseSfc } from '@vue/compiler-sfc';
import { baseParse, NodeTypes, type DirectiveNode, type ElementNode, type TemplateChildNode } from '@vue/compiler-dom';
import ts from 'typescript';
import { ProgramBuilder, decodeEntities, styleExpr } from './program.js';
import { SignalRegistry, inferKindFromTypeOrInit, normalizeInitForKind, shortenTsType, type ConversionResult } from './shared.js';
import { splitClassExpr, type ElementView, type View } from './view.js';

export interface VueConvertOptions {
  filename?: string;
  extraCss?: string;
}

type FnNode = ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction;

/** Converts a Vue 3 single-file component (`<script setup lang="ts">`) into dense, strictly typed MTRX. */
export function convertVueToMtrx(source: string, options: VueConvertOptions = {}): ConversionResult {
  const filename = options.filename ?? 'App.vue';
  const { descriptor, errors } = parseSfc(source, { filename });
  const script = descriptor.scriptSetup?.content ?? descriptor.script?.content ?? '';
  const sf = ts.createSourceFile(`${filename}.ts`, script, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  const signals = new SignalRegistry();
  const out = new ProgramBuilder('vue3', sf, signals);
  for (const err of errors) out.warn(`Analyse Vue : ${err.message}`);

  // --------------------------------------------------------------------------
  // 1. <script setup>
  // --------------------------------------------------------------------------
  const fns: Array<[string, FnNode]> = [];
  const constants: string[] = [];
  const calls: ts.CallExpression[] = [];
  const others: ts.Statement[] = [];
  const called = (e: ts.Node): string => (ts.isCallExpression(e) && ts.isIdentifier(e.expression) ? e.expression.text : '');

  for (const stmt of sf.statements) {
    if (ts.isImportDeclaration(stmt) || out.typeDecl(stmt)) continue;
    if (ts.isFunctionDeclaration(stmt) && stmt.name) {
      fns.push([stmt.name.text, stmt]);
      continue;
    }
    if (ts.isExpressionStatement(stmt) && called(stmt.expression)) {
      calls.push(stmt.expression as ts.CallExpression);
      continue;
    }
    if (!ts.isVariableStatement(stmt)) {
      others.push(stmt);
      continue;
    }
    for (const d of stmt.declarationList.declarations) {
      const init = d.initializer;
      if (!init || !ts.isIdentifier(d.name)) {
        constants.push(stmt.getText(sf));
        continue;
      }
      const name = d.name.text;
      const hook = called(init);
      const args = ts.isCallExpression(init) ? init.arguments : [];
      if (hook === 'ref' || hook === 'shallowRef' || hook === 'reactive') {
        const type = (init as ts.CallExpression).typeArguments?.[0];
        const tsType = type && shortenTsType(type.getText(sf));
        const text = args[0]?.getText(sf) ?? 'undefined';
        const kind = inferKindFromTypeOrInit(tsType, text);
        signals.register({ name, kind, tsType, initializer: normalizeInitForKind(text, kind) });
      } else if (hook === 'computed') {
        if (!ts.isArrowFunction(args[0]) && !ts.isFunctionExpression(args[0])) out.warn(`computed « ${name} » avec get/set : à reprendre à la main.`);
        signals.register({ name, kind: 'val', isComputed: true, initializer: `(${args[0]?.getText(sf)})()` });
      } else if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) fns.push([name, init]);
      else if (/^(defineProps|defineEmits|withDefaults|use[A-Z]\w*)$/.test(hook)) out.warn(`« ${hook} » sans équivalent direct : à reprendre à la main.`);
      else constants.push(`${stmt.declarationList.flags & ts.NodeFlags.Const ? 'const' : 'let'} ${d.getText(sf)}`);
    }
  }

  const fnNames = new Set(fns.map(([name]) => name));
  for (const [name, fn] of fns) out.declareFn(name, fn);
  for (const c of constants) out.constant(out.code(c));
  for (const [name, fn] of fns) out.fn(name, fn);
  const bodyOf = (arrow: string) => arrow.slice(arrow.indexOf('=>') + 2);
  for (const call of calls) {
    const name = called(call);
    const [a, b] = call.arguments;
    if (name === 'watchEffect') out.effect(bodyOf(out.code(a.getText(sf))));
    else if (name === 'onMounted') out.once(out.code(a.getText(sf)));
    else if (name === 'watch' && b) {
      const src = ts.isArrowFunction(a) && !ts.isBlock(a.body) ? a.body : a;
      const cb = ts.isArrowFunction(b) || ts.isFunctionExpression(b) ? b : null;
      const p = cb?.parameters[0];
      const read = out.code(src.getText(sf));
      if (cb && cb.parameters.length <= 1 && (!p || ts.isIdentifier(p.name)) && /^[\w$.]+$/.test(read)) {
        const rename = p ? new Map([[p.name.getText(sf), read]]) : undefined;
        const body = bodyOf(out.code(`()=>${cb.body!.getText(sf)}`, { rename }));
        const reads = body.includes(read) || !cb.body;
        out.effect(reads ? body : `{void ${read};${body.replace(/^\{([\s\S]*)\}$/, '$1')}}`);
      } else {
        if (cb && cb.parameters.length > 1) out.warn('watch : l\'ancienne valeur n\'est pas transmise.');
        out.effect(`{const _v=${ts.isArrayLiteralExpression(src) ? read : `(${read})`};(${out.code(b.getText(sf))})(_v)}`);
      }
    } else if (/^(onUnmounted|onBeforeUnmount|defineExpose|defineOptions|defineProps|defineEmits)$/.test(name)) out.warn(`« ${name} » non repris.`);
    else out.script(out.code(call.getText(sf)));
  }
  for (const s of others) out.script(out.code(s.getText(sf)));

  // --------------------------------------------------------------------------
  // 2. <template> → neutral tree
  // --------------------------------------------------------------------------
  type Rename = Map<string, string>;
  const code = (raw: string, rename: Rename) => out.code(raw, { rename });
  const exp = (d: DirectiveNode) => (d.exp?.type === NodeTypes.SIMPLE_EXPRESSION ? d.exp.content.trim() : '');
  const arg = (d: DirectiveNode) => (d.arg?.type === NodeTypes.SIMPLE_EXPRESSION ? d.arg.content : '');
  const directive = (el: ElementNode, name: string) => el.props.find((p): p is DirectiveNode => p.type === NodeTypes.DIRECTIVE && p.name === name);

  const handler = (raw: string, mods: string[], rename: Rename): string => {
    const ren = new Map(rename).set('$event', '$ev');
    let text = /^[\w$]+$/.test(raw) ? (fnNames.has(raw) ? out.callByName(raw) : `${raw}($ev)`) : raw && code(raw, ren);
    const arrow = /^(?:\(\)|\(?([\w$]+)\)?)=>(?!\{)([\s\S]+)$/.exec(text);
    if (arrow) text = arrow[1] ? `(${text})($ev)` : arrow[2];
    else if (/^\(?[\w$,]*\)?=>/.test(text)) text = `(${text})($ev)`;
    const key = mods.map((m) => ({ enter: 'Enter', esc: 'Escape', space: ' ', tab: 'Tab', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', delete: 'Delete' })[m]).find(Boolean);
    const before = [mods.includes('prevent') ? '$ev.preventDefault()' : '', mods.includes('stop') ? '$ev.stopPropagation()' : ''].filter(Boolean);
    const all = [...before, text].filter(Boolean).join(';');
    return (key ? `if($ev.key==="${key}"){${all}}` : all).replace(/;$/, '');
  };

  const element = (node: ElementNode, rename: Rename): ElementView => {
    const el: ElementView = { kind: 'el', tag: node.tag, classes: [], attrs: [], events: [], children: children(node.children, rename) };
    if (/^[A-Z]|-/.test(node.tag)) {
      out.warn(`<${node.tag}> : composant à reprendre, seul son contenu est converti.`);
      el.tag = 'div';
    }
    const exprs: string[] = [];
    for (const p of node.props) {
      if (p.type === NodeTypes.ATTRIBUTE) {
        const value = p.value && decodeEntities(p.value.content);
        if (p.name === 'class') el.classes.push(...(value ?? '').split(/\s+/).filter(Boolean));
        else if (p.name !== 'key' && p.name !== 'ref') el.attrs.push({ name: p.name, value });
        else if (p.name === 'ref') out.warn(`<${node.tag}> : « ref » non repris.`);
        continue;
      }
      const raw = exp(p);
      const name = arg(p);
      if (p.name === 'on') el.events.push({ name: name.toLowerCase(), code: handler(raw, p.modifiers.map((m) => m.content), rename) });
      else if (p.name === 'model') bind(el, raw, rename, node);
      else if (p.name === 'bind' && name === 'class') {
        for (const part of classParts(code(raw.startsWith('{') ? `(${raw})` : raw, rename))) {
          const split = splitClassExpr(part);
          el.classes.push(...split.classes);
          if (split.expr) exprs.push(split.expr);
        }
      } else if (p.name === 'bind' && name && name !== 'key' && name !== 'ref') {
        el.attrs.push({ name, expr: name === 'style' ? code(styleExpr(raw), rename) : code(raw, rename) });
      } else if (p.name === 'text') el.children = [{ kind: 'expr', code: code(raw, rename) }];
      else if (p.name === 'html' || (p.name === 'bind' && !name)) out.warn(`<${node.tag}> : « v-${p.name} » non repris.`);
    }
    el.classExpr = exprs.length > 1 ? exprs.map((e) => `(${e.replace(/&&("[^"]*")$/, '?$1:""')})`).join('+" "+') : exprs[0];
    return el;
  };

  const bind = (el: ElementView, raw: string, rename: Rename, node: ElementNode): void => {
    const sig = code(raw, rename);
    if (/^(\$|_b_)\w+$/.test(sig)) {
      el.model = sig;
      return;
    }
    // `state.name` or `task.done`: no signal of its own, so read and write go through an event
    const type = node.props.find((p) => p.type === NodeTypes.ATTRIBUTE && p.name === 'type');
    const box = type?.type === NodeTypes.ATTRIBUTE && type.value?.content === 'checkbox';
    el.attrs.push({ name: box ? 'checked' : 'value', expr: sig });
    el.events.push({ name: box || el.tag === 'select' ? 'change' : 'input', code: code(`${raw}=$event.target.${box ? 'checked' : 'value'}`, new Map(rename).set('$event', '$ev')) });
  };

  const child = (node: TemplateChildNode, rename: Rename): View[] => {
    if (node.type === NodeTypes.TEXT) return node.content.trim() || !node.content.includes('\n') ? [{ kind: 'text', text: decodeEntities(node.content.replace(/\s+/g, ' ')) }] : [];
    if (node.type === NodeTypes.INTERPOLATION) return node.content.type === NodeTypes.SIMPLE_EXPRESSION ? [{ kind: 'expr', code: code(node.content.content.trim(), rename) }] : [];
    if (node.type !== NodeTypes.ELEMENT) return [];
    const loop = directive(node, 'for');
    if (loop) {
      const m = /^\s*\(?\s*([\w$]+|\{[^}]*\})(?:\s*,\s*([\w$]+))?\s*\)?\s+(?:in|of)\s+([\s\S]+)$/.exec(exp(loop));
      if (m) {
        const list = /^\d+$/.test(m[3].trim()) ? `Array.from({length:${m[3].trim()}},(_,i)=>i+1)` : code(m[3].trim(), rename);
        const inner = new Map(rename);
        if (m[1].startsWith('{')) for (const f of m[1].slice(1, -1).split(',')) inner.set(f.split(':').pop()!.trim(), `it.${f.split(':')[0].trim()}`);
        else inner.set(m[1], 'it');
        if (m[2]) inner.set(m[2], /^[\w$]+$/.test(list) ? `${list}.indexOf(it)` : `(${list}).indexOf(it)`);
        const item = { ...node, props: node.props.filter((p) => p !== loop) };
        return [{ kind: 'list', source: list, body: children([item], inner) }];
      }
    }
    const show = directive(node, 'show');
    if (show) return [{ kind: 'if', branches: [{ cond: code(exp(show), rename), body: child({ ...node, props: node.props.filter((p) => p !== show) }, rename) }] }];
    return node.tag === 'template' ? children(node.children, rename) : [element(node, rename)];
  };

  /** `v-if`, `v-else-if` and `v-else` siblings form one condition. */
  const children = (nodes: readonly TemplateChildNode[], rename: Rename): View[] => {
    const views: View[] = [];
    let open: Extract<View, { kind: 'if' }> | null = null;
    for (const n of nodes) {
      if (n.type === NodeTypes.COMMENT || (n.type === NodeTypes.TEXT && !n.content.trim() && n.content.includes('\n'))) continue;
      const test = n.type === NodeTypes.ELEMENT ? (directive(n, 'if') ?? directive(n, 'else-if') ?? directive(n, 'else')) : undefined;
      if (!test || n.type !== NodeTypes.ELEMENT) {
        open = null;
        views.push(...child(n, rename));
        continue;
      }
      const body = child({ ...n, props: n.props.filter((p) => p !== test) }, rename);
      const branch = { cond: test.name === 'else' ? undefined : code(exp(test), rename), body };
      if (test.name === 'if' || !open) {
        open = { kind: 'if', branches: [branch] };
        views.push(open);
      } else open.branches.push(branch);
    }
    return views;
  };

  const template = descriptor.template?.content ?? '';
  const page = template.trim() ? children(baseParse(template).children, new Map()) : [];
  return out.finish(page, [...descriptor.styles.map((s) => s.content), options.extraCss ?? ''].filter(Boolean).join('\n'));
}

/** Vue class value (`{ done: it.done }`, `["a", {…}]`) → one expression per class */
function classParts(raw: string): string[] {
  const file = ts.createSourceFile('c.ts', `(${raw})`, ts.ScriptTarget.ES2022, true);
  const st = file.statements[0];
  const write = (e: ts.Expression): string[] => {
    while (ts.isParenthesizedExpression(e)) e = e.expression;
    if (ts.isArrayLiteralExpression(e)) return e.elements.flatMap(write);
    if (!ts.isObjectLiteralExpression(e)) return [e.getText(file)];
    return e.properties.map((p) => {
      const name = p.name && (ts.isStringLiteral(p.name) ? p.name.text : p.name.getText(file));
      return `${ts.isPropertyAssignment(p) ? p.initializer.getText(file) : name}?${JSON.stringify(name)}:""`;
    });
  };
  return ts.isExpressionStatement(st) ? write(st.expression) : [raw];
}
