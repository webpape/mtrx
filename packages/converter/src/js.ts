import ts from 'typescript';

/** Text of a `~bool` signal while code is handled as plain TypeScript (`~x = 1` would not parse). */
const BOOL = '_b_';
export const toTs = (sig: string) => (sig.startsWith('~') ? BOOL + sig.slice(1) : sig);
export const toMtrx = (code: string) => code.replace(/\b_b_(?=\w)/g, '~');

export interface SignalNames {
  /** `count` → `$count` */
  get(name: string): string | undefined;
  /** `setCount` → `$count` */
  setter(name: string): string | undefined;
}

export interface RewriteScope {
  names: SignalNames;
  mode: 'vue3' | 'react';
  /** Names that hide a signal (parameters, loop variables) */
  locals?: Set<string>;
  /** Identifiers to replace: the loop variable by `it`, an event parameter by `$ev`... */
  rename?: Map<string, string>;
  warn?: (msg: string) => void;
}

interface Parsed {
  file: ts.SourceFile;
  /** Length of the wrapper added before the code */
  offset: number;
  nodes: readonly ts.Node[];
}

type Edit = { from: number; to: number; text: string };

function parse(code: string): Parsed | null {
  const attempt = (text: string, offset: number) => {
    const file = ts.createSourceFile('x.ts', text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
    const failed = (file as ts.SourceFile & { parseDiagnostics: unknown[] }).parseDiagnostics.length > 0;
    return failed ? null : { file, offset };
  };
  const asExpr = attempt(`(${code}\n)`, 1);
  if (asExpr && asExpr.file.statements.length === 1) {
    const st = asExpr.file.statements[0];
    if (ts.isExpressionStatement(st) && ts.isParenthesizedExpression(st.expression)) {
      return { ...asExpr, nodes: [st.expression.expression] };
    }
  }
  const asCode = attempt(code, 0) ?? attempt(`async function _(){${code}\n}`, 19);
  if (!asCode) return null;
  const first = asCode.file.statements[0];
  return { ...asCode, nodes: asCode.offset ? (first as ts.FunctionDeclaration).body!.statements : asCode.file.statements };
}

function applyEdits(code: string, edits: Edit[]): string {
  return edits.sort((a, b) => b.from - a.from).reduce((out, e) => out.slice(0, e.from) + e.text + out.slice(e.to), code);
}

function bindingNames(name: ts.BindingName, out: Set<string>): void {
  if (ts.isIdentifier(name)) out.add(name.text);
  else for (const el of name.elements) if (ts.isBindingElement(el)) bindingNames(el.name, out);
}

/** Names declared directly in a function or a block */
function declaredIn(node: ts.Node): Set<string> {
  const out = new Set<string>();
  if (ts.isFunctionLike(node)) node.parameters.forEach((p) => bindingNames(p.name, out));
  if (ts.isCatchClause(node) && node.variableDeclaration) bindingNames(node.variableDeclaration.name, out);
  const lists: ts.VariableDeclarationList[] = [];
  if (ts.isBlock(node) || ts.isSourceFile(node)) {
    for (const s of node.statements) {
      if (ts.isVariableStatement(s)) lists.push(s.declarationList);
      if (ts.isFunctionDeclaration(s) && s.name) out.add(s.name.text);
    }
  }
  if ((ts.isForStatement(node) || ts.isForOfStatement(node) || ts.isForInStatement(node)) && node.initializer && ts.isVariableDeclarationList(node.initializer)) {
    lists.push(node.initializer);
  }
  for (const l of lists) for (const d of l.declarations) bindingNames(d.name, out);
  return out;
}

function isName(id: ts.Identifier): boolean {
  const up = id.parent;
  return (
    (ts.isPropertyAccessExpression(up) && up.name === id) ||
    (ts.isPropertyAssignment(up) && up.name === id) ||
    ((ts.isMethodDeclaration(up) || ts.isPropertyDeclaration(up) || ts.isFunctionLike(up)) && (up as ts.NamedDeclaration).name === id) ||
    (ts.isBindingElement(up) && (up.name === id || up.propertyName === id)) ||
    ((ts.isVariableDeclaration(up) || ts.isParameter(up)) && up.name === id) ||
    ts.isLabeledStatement(up) ||
    ts.isBreakOrContinueStatement(up)
  );
}

const strip = (n: ts.Expression): ts.Expression => {
  while (ts.isParenthesizedExpression(n) || ts.isNonNullExpression(n)) n = n.expression;
  return n;
};

const COMPOUND: Record<string, string> = { '+=': '+', '-=': '-', '*=': '*', '/=': '/', '%=': '%' };

/** An assignment needs no parentheses where its value is a whole statement or a whole arrow body. */
function standsAlone(node: ts.Node, root: boolean): boolean {
  return root || ts.isExpressionStatement(node.parent) || (ts.isArrowFunction(node.parent) && node.parent.body === node);
}

/** Rewrites framework state access (`count`, `count.value`, `setCount(…)`) into signal reads and writes, scope by scope. */
export function rewriteExpr(code: string, scope: RewriteScope): string {
  const parsed = parse(code);
  if (!parsed) {
    scope.warn?.(`Expression non analysée, laissée telle quelle : ${code.slice(0, 60)}`);
    return code;
  }
  const { file, offset, nodes } = parsed;
  const { names, mode } = scope;

  const sigOf = (e: ts.Node, hidden: Set<string>): string | undefined => {
    if (mode === 'vue3' && ts.isPropertyAccessExpression(e) && e.name.text === 'value') return sigOf(e.expression, hidden);
    if (!ts.isIdentifier(e) || hidden.has(e.text) || scope.rename?.has(e.text)) return undefined;
    const sig = names.get(e.text);
    return sig && toTs(sig);
  };

  const print = (node: ts.Node, hidden: Set<string>, rename: Map<string, string>, root = false): string => {
    const start = node.getStart(file);
    const edits: Edit[] = [];
    const put = (n: ts.Node, text: string): void => {
      edits.push({ from: n.getStart(file) - start, to: n.end - start, text });
    };

    const visit = (n: ts.Node, hid: Set<string>, top = false): void => {
      if (ts.isTypeNode(n)) return;
      const own = declaredIn(n);
      if (own.size) hid = new Set([...hid, ...own]);
      const sub = (x: ts.Node, ren = rename) => print(x, hid, ren, true);
      const set = (sig: string, value: string) =>
        put(n, standsAlone(n, top) ? `${sig}=${value}` : `(${sig}=${value})`);

      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && !hid.has(n.expression.text) && mode === 'react') {
        const found = names.setter(n.expression.text);
        if (found) {
          const sig = toTs(found);
          const arg = n.arguments[0] && strip(n.arguments[0]);
          if (!arg) return set(sig, 'undefined');
          if (ts.isArrowFunction(arg) && arg.parameters.length <= 1) {
            const p = arg.parameters[0];
            if (!ts.isBlock(arg.body) && (!p || ts.isIdentifier(p.name))) {
              const ren = new Map(rename);
              const inner = new Set(hid);
              if (p && ts.isIdentifier(p.name)) {
                ren.set(p.name.text, sig);
                inner.delete(p.name.text);
              }
              return set(sig, print(strip(arg.body), inner, ren, true));
            }
            return set(sig, `(${sub(arg)})(${sig})`);
          }
          return set(sig, sub(n.arguments[0]));
        }
      }
      // Vue: an array changed in place would not notify its signal
      if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && mode === 'vue3' && ts.isExpressionStatement(n.parent)) {
        const sig = sigOf(n.expression.expression, hid);
        const args = n.arguments.map((a) => sub(a));
        const method = n.expression.name.text;
        if (sig && method === 'push') return put(n, `${sig}=[...${sig},${args.join(',')}]`);
        if (sig && method === 'unshift') return put(n, `${sig}=[${args.join(',')},...${sig}]`);
        if (sig && method === 'splice' && args.length === 2 && args[1] === '1') return put(n, `${sig}=${sig}.filter((_,k)=>k!==${args[0]})`);
        if (sig && /^(splice|sort|reverse|pop|shift|fill)$/.test(method)) {
          return put(n, `${sig}.${method}(${args.join(',')});${sig}=[...${sig}]`);
        }
      }
      if (ts.isBinaryExpression(n)) {
        const op = n.operatorToken.getText(file);
        const sig = sigOf(n.left, hid);
        if (sig && op === '=') {
          const right = strip(n.right);
          const bit = right.kind === ts.SyntaxKind.TrueKeyword ? '1' : right.kind === ts.SyntaxKind.FalseKeyword ? '0' : null;
          return set(sig, (sig.startsWith(BOOL) && bit) || sub(n.right));
        }
        if (sig && COMPOUND[op]) {
          const value = sub(n.right);
          return set(sig, `${sig}${COMPOUND[op]}${/^[\w$.]+$/.test(value) ? value : `(${value})`}`);
        }
        if ((op === '=' || COMPOUND[op]) && ts.isPropertyAccessExpression(n.left) && mode === 'vue3') {
          const owner = sigOf(n.left.expression, hid);
          const key = n.left.name.text;
          if (owner) return set(owner, `{...${owner},${key}:${COMPOUND[op] ? `${owner}.${key}${COMPOUND[op]}` : ''}${sub(n.right)}}`);
          if (ts.isIdentifier(n.left.expression) && n.left.expression.text !== 'document') {
            scope.warn?.(`« ${n.getText(file)} » modifie un objet sur place : MTRX ne le voit pas. Utiliser up(liste,id,{…}).`);
          }
        }
      }
      if ((ts.isPostfixUnaryExpression(n) || ts.isPrefixUnaryExpression(n)) && /^(\+\+|--)$/.test(ts.tokenToString(n.operator) ?? '')) {
        const op = ts.tokenToString(n.operator)![0];
        const sig = sigOf(n.operand, hid);
        if (sig) return set(sig, `${sig}${op}1`);
        if (mode === 'vue3' && ts.isPropertyAccessExpression(n.operand)) {
          const owner = sigOf(n.operand.expression, hid);
          const key = n.operand.name.text;
          if (owner) return set(owner, `{...${owner},${key}:${owner}.${key}${op}1}`);
        }
      }
      if (ts.isShorthandPropertyAssignment(n)) {
        const to = !hid.has(n.name.text) ? (rename.get(n.name.text) ?? sigOf(n.name, hid)) : undefined;
        if (to) put(n, `${n.name.text}:${to}`);
        return;
      }
      const sig = sigOf(n, hid);
      if (sig && !(ts.isIdentifier(n) && isName(n))) return put(n, sig);
      if (ts.isIdentifier(n) && !isName(n) && !hid.has(n.text)) {
        const to = rename.get(n.text);
        if (to) put(n, to);
        else if (mode === 'react' && names.setter(n.text)) put(n, `(v=>${toTs(names.setter(n.text)!)}=v)`);
        return;
      }
      ts.forEachChild(n, (c) => visit(c, hid));
    };
    visit(node, hidden, root);
    return applyEdits(file.text.slice(start, node.end), edits);
  };

  const hidden = new Set(scope.locals);
  const rename = scope.rename ?? new Map<string, string>();
  for (const k of rename.keys()) hidden.delete(k);
  if (!offset && !ts.isSourceFile(nodes[0]?.parent ?? file)) return code;
  const own = nodes.length && ts.isStatement(nodes[0]) ? declaredIn(offset ? nodes[0].parent : file) : new Set<string>();
  return nodes.map((n) => print(n, new Set([...hidden, ...own]), rename, true)).join('\n');
}

// ----------------------------------------------------------------------------
// Denser code, same behaviour
// ----------------------------------------------------------------------------

const same = (a: ts.Node, b: ts.Node) => a.getText().replace(/\s+/g, '') === b.getText().replace(/\s+/g, '');

function uses(node: ts.Node, name: string): ts.Identifier[] {
  const out: ts.Identifier[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isIdentifier(n) && n.text === name && !isName(n)) out.push(n);
    ts.forEachChild(n, visit);
  };
  visit(node);
  return out;
}

const callTo = (n: ts.Node, method: string, argc: number): (ts.CallExpression & { expression: ts.PropertyAccessExpression }) | null =>
  ts.isCallExpression(n) && n.arguments.length === argc && ts.isPropertyAccessExpression(n.expression) && !n.questionDotToken && !n.expression.questionDotToken && n.expression.name.text === method
    ? (n as ts.CallExpression & { expression: ts.PropertyAccessExpression })
    : null;

/** `x => expr` with a single plain parameter */
function arrow(n: ts.Node): { param: string; body: ts.Expression } | null {
  if (!ts.isArrowFunction(n) || n.parameters.length !== 1 || ts.isBlock(n.body) || n.modifiers?.length) return null;
  const p = n.parameters[0];
  return ts.isIdentifier(p.name) && !p.initializer && !p.dotDotDotToken ? { param: p.name.text, body: strip(n.body) } : null;
}

const isIdOf = (n: ts.Node, param: string) =>
  ts.isPropertyAccessExpression(n) && n.name.text === 'id' && ts.isIdentifier(n.expression) && n.expression.text === param;

/** `x.id === ID` → ID, when it does not depend on x */
function idTest(n: ts.Expression, param: string, op: ts.SyntaxKind): ts.Expression | null {
  const b = strip(n);
  if (!ts.isBinaryExpression(b) || b.operatorToken.kind !== op) return null;
  const [l, r] = [strip(b.left), strip(b.right)];
  const other = isIdOf(l, param) ? r : isIdOf(r, param) ? l : null;
  return other && !uses(other, param).length ? other : null;
}

/** `S.toLowerCase().includes(Q.toLowerCase())` or `has(S,Q)` */
function search(n: ts.Expression): { text: ts.Expression; query: ts.Expression } | null {
  const e = strip(n);
  const inc = callTo(e, 'includes', 1);
  const unTrim = (x: ts.Expression) => {
    const t = callTo(strip(x), 'trim', 0);
    return t ? strip(t.expression.expression) : strip(x);
  };
  if (inc) {
    const s = callTo(strip(inc.expression.expression), 'toLowerCase', 0);
    const q = strip(inc.arguments[0]);
    const ql = callTo(unTrim(q), 'toLowerCase', 0);
    return s && ql ? { text: strip(s.expression.expression), query: unTrim(ql.expression.expression) } : null;
  }
  if (ts.isCallExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === 'has' && e.arguments.length === 2) {
    return { text: e.arguments[0], query: strip(e.arguments[1]) };
  }
  return null;
}

/** `!q`, `!q.trim()`, `q === ""`: the query is empty */
function emptyTest(n: ts.Expression): ts.Expression | null {
  const e = strip(n);
  const un = (x: ts.Expression) => {
    const t = callTo(strip(x), 'trim', 0);
    return t ? strip(t.expression.expression) : strip(x);
  };
  if (ts.isPrefixUnaryExpression(e) && e.operator === ts.SyntaxKind.ExclamationToken) return un(e.operand);
  if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken && ts.isStringLiteral(e.right) && !e.right.text) return un(e.left);
  return null;
}

/** An expression that can be moved to where it is used */
function movable(e: ts.Expression): boolean {
  let ok = true;
  const visit = (n: ts.Node) => {
    if (ts.isAwaitExpression(n) || ts.isNewExpression(n) || ts.isYieldExpression(n)) ok = false;
    if (ts.isBinaryExpression(n) && n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && n.operatorToken.kind <= ts.SyntaxKind.LastAssignment) ok = false;
    if ((ts.isPostfixUnaryExpression(n) || ts.isPrefixUnaryExpression(n)) && /\+\+|--/.test(ts.tokenToString(n.operator) ?? '')) ok = false;
    if (ts.isCallExpression(n) && !(ts.isPropertyAccessExpression(n.expression) && /^(trim|toLowerCase|toUpperCase|includes|startsWith|endsWith|filter|map|some|every|find|slice|toString|toFixed)$/.test(n.expression.name.text)) && !(ts.isIdentifier(n.expression) && /^(has|sum|cnt|String|Number|Boolean)$/.test(n.expression.text))) ok = false;
    ts.forEachChild(n, visit);
  };
  visit(e);
  return ok;
}

const needsParens = (e: ts.Expression) =>
  ts.isBinaryExpression(e) || ts.isConditionalExpression(e) || ts.isArrowFunction(e) || ts.isAsExpression(e) || ts.isObjectLiteralExpression(e) || ts.isPrefixUnaryExpression(e);

/** `{ const a = …; return f(a) }` → `f(…)` */
function blockToExpr(block: ts.Block): string | null {
  const stmts = [...block.statements];
  const last = stmts.pop();
  if (!last || !ts.isReturnStatement(last) || !last.expression) return null;
  const moves = new Map<string, ts.Expression>();
  for (const s of stmts) {
    if (!ts.isVariableStatement(s) || s.declarationList.declarations.length !== 1 || !(s.declarationList.flags & ts.NodeFlags.Const)) return null;
    const d = s.declarationList.declarations[0];
    if (!ts.isIdentifier(d.name) || !d.initializer || !movable(d.initializer)) return null;
    const count = uses(block, d.name.text).length;
    if (!count || count > (/^[\w$.~]+(\.(trim|toLowerCase|toUpperCase)\(\))*$/.test(d.initializer.getText()) ? 4 : 1)) return null;
    moves.set(d.name.text, d.initializer);
  }
  const write = (e: ts.Expression): string => {
    const start = e.getStart();
    const edits: Edit[] = [];
    for (const [name, value] of moves) {
      for (const id of uses(e, name)) {
        const text = write(value);
        const bare = ts.isCallExpression(id.parent) && id.parent.expression !== id;
        edits.push({ from: id.getStart() - start, to: id.end - start, text: needsParens(strip(value)) && !bare && id !== e ? `(${text})` : text });
      }
    }
    return applyEdits(e.getText(), edits);
  };
  return write(strip(last.expression));
}

function denser(n: ts.Node, taken: Set<string>): string | null {
  const free = (name: string) => !taken.has(name);
  // ID-based list edits
  const filter = callTo(n, 'filter', 1);
  if (filter && free('rm')) {
    const f = arrow(filter.arguments[0]);
    const id = f && idTest(f.body, f.param, ts.SyntaxKind.ExclamationEqualsEqualsToken);
    if (id) return `rm(${filter.expression.expression.getText()},${id.getText()})`;
  }
  const map = callTo(n, 'map', 1);
  if (map && free('up')) {
    const f = arrow(map.arguments[0]);
    if (f && ts.isConditionalExpression(f.body)) {
      const eq = idTest(f.body.condition, f.param, ts.SyntaxKind.EqualsEqualsEqualsToken);
      const ne = idTest(f.body.condition, f.param, ts.SyntaxKind.ExclamationEqualsEqualsToken);
      const [patch, keep] = eq ? [f.body.whenTrue, f.body.whenFalse] : [f.body.whenFalse, f.body.whenTrue];
      const obj = strip(patch);
      const kept = strip(keep);
      if ((eq || ne) && ts.isIdentifier(kept) && kept.text === f.param && ts.isObjectLiteralExpression(obj)) {
        const [spread, ...rest] = obj.properties;
        if (spread && ts.isSpreadAssignment(spread) && ts.isIdentifier(spread.expression) && spread.expression.text === f.param && rest.length) {
          const fields = `{${rest.map((p) => p.getText()).join(',')}}`;
          const dynamic = rest.some((p) => uses(p, f.param).length || (ts.isShorthandPropertyAssignment(p) && p.name.text === f.param));
          return `up(${map.expression.expression.getText()},${(eq ?? ne)!.getText()},${dynamic ? `${f.param}=>(${fields})` : fields})`;
        }
      }
    }
  }
  // Counting and adding
  if (ts.isPropertyAccessExpression(n) && n.name.text === 'length' && free('cnt')) {
    const f = callTo(strip(n.expression), 'filter', 1);
    if (f && !ts.isIdentifier(f.arguments[0])) return `cnt(${f.expression.expression.getText()},${f.arguments[0].getText()})`;
  }
  const reduce = callTo(n, 'reduce', 2);
  if (reduce && free('sum') && reduce.arguments[1].getText() === '0' && ts.isArrowFunction(reduce.arguments[0])) {
    const [a, x] = reduce.arguments[0].parameters;
    const body = reduce.arguments[0].body;
    if (x && reduce.arguments[0].parameters.length === 2 && ts.isIdentifier(a.name) && ts.isIdentifier(x.name) && !ts.isBlock(body)) {
      const b = strip(body);
      if (ts.isBinaryExpression(b) && b.operatorToken.kind === ts.SyntaxKind.PlusToken && ts.isIdentifier(b.left) && b.left.text === a.name.text && !uses(b.right, a.name.text).length) {
        return `sum(${reduce.expression.expression.getText()},${x.name.text}=>${b.right.getText()})`;
      }
    }
  }
  // Search: has(text, query) is case-insensitive and true for an empty query
  if (free('has')) {
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.BarBarToken) {
      const right = search(n.right);
      const empty = emptyTest(n.left);
      if (right && empty && same(empty, right.query)) return `has(${right.text.getText()},${right.query.getText()})`;
      const left = search(n.left);
      if (left && right && same(left.query, right.query)) {
        const list = (t: ts.Expression) => (ts.isArrayLiteralExpression(t) ? t.elements.map((x) => x.getText()).join() : t.getText());
        return `has([${list(left.text)},${list(right.text)}],${left.query.getText()})`;
      }
    }
    const direct = ts.isCallExpression(n) && !(ts.isIdentifier(n.expression) && n.expression.text === 'has') ? search(n) : null;
    if (direct) return `has(${direct.text.getText()},${direct.query.getText()})`;
  }
  // Plumbing
  if (ts.isCallExpression(n) && !n.arguments.length) {
    const f = strip(n.expression);
    if (ts.isArrowFunction(f) && !f.parameters.length && !f.modifiers?.length) {
      const body = ts.isBlock(f.body) ? blockToExpr(f.body) : f.body.getText();
      if (body) return `(${body})`;
    }
  }
  if (ts.isArrowFunction(n) && ts.isBlock(n.body)) {
    const body = blockToExpr(n.body);
    if (body) return `${n.getText().slice(0, n.body.getStart() - n.getStart())}${body.startsWith('{') ? `(${body})` : body}`;
  }
  if (ts.isNewExpression(n) && n.expression.getText() === 'Promise' && n.arguments?.length === 1 && free('wait')) {
    const m = /^\(?(\w+)\)?=>\{?setTimeout\(\1,(\d+)\);?\}?$/.exec(n.arguments[0].getText().replace(/\s+/g, ''));
    if (m) return `wait(${m[2]})`;
  }
  if (ts.isPropertyAssignment(n) && ts.isIdentifier(n.name) && n.initializer.getText() === n.name.text) return n.name.text;
  if (ts.isArrowFunction(n) && n.parameters.length === 1 && !n.type && !n.typeParameters) {
    const p = n.parameters[0];
    if (p.name.kind === ts.SyntaxKind.Identifier && !p.type && !p.initializer && !p.dotDotDotToken && /^(async\s*)?\(/.test(n.getText())) {
      return `${n.modifiers?.length ? 'async ' : ''}${p.name.getText()}=>${n.body.getText()}`;
    }
  }
  // `(a)` left over as a whole value
  if (ts.isParenthesizedExpression(n)) {
    const up = n.parent;
    const inner = n.expression;
    const whole =
      (ts.isVariableDeclaration(up) && up.initializer === n) || ts.isReturnStatement(up) || ts.isPropertyAssignment(up) || ts.isParenthesizedExpression(up) ||
      (ts.isCallExpression(up) && up.expression !== n) || (ts.isArrowFunction(up) && !ts.isObjectLiteralExpression(strip(inner))) || (ts.isConditionalExpression(up) && !ts.isArrowFunction(inner));
    const comma = ts.isBinaryExpression(inner) && inner.operatorToken.kind === ts.SyntaxKind.CommaToken;
    const atom = ts.isIdentifier(inner) || ts.isTemplateExpression(inner) || ts.isPropertyAccessExpression(inner) || (ts.isCallExpression(inner) && !ts.isNewExpression(up));
    if (!comma && (atom || whole)) return inner.getText();
  }
  return null;
}

/** Shortest equivalent of some code, using the functions MTRX provides. `taken` lists names the source defines itself. */
export function simplify(code: string, taken: Set<string> = new Set()): string {
  for (let pass = 0; pass < 20; pass++) {
    const parsed = parse(code);
    if (!parsed) return code;
    const edits: Edit[] = [];
    const visit = (n: ts.Node): void => {
      if (ts.isTypeNode(n)) return;
      const text = denser(n, taken);
      if (text !== null) edits.push({ from: n.getStart() - parsed.offset, to: n.end - parsed.offset, text });
      else ts.forEachChild(n, visit);
    };
    parsed.nodes.forEach(visit);
    if (!edits.length) return compact(code, parsed);
    code = applyEdits(code, edits);
  }
  return compact(code);
}

/** Removes spaces and line breaks that carry no meaning. Statements keep their own line, comments stay. */
function compact(code: string, parsed = parse(code)): string {
  if (!parsed) return code.trim();
  const { file, offset } = parsed;
  const end = offset + code.length;
  const starts = new Set<number>();
  const closes = new Set<number>();
  const tokens: ts.Node[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isStatement(n) || ts.isClassElement(n) || ts.isTypeElement(n)) starts.add(n.getStart(file));
    if (ts.isBlock(n) && n.statements.length > 1) closes.add(n.end - 1);
    const kids = n.getChildren(file).filter((k) => k.kind < ts.SyntaxKind.FirstJSDocNode || k.kind > ts.SyntaxKind.LastJSDocNode);
    if (!kids.length) {
      if (n.end > n.getStart(file) && n.kind !== ts.SyntaxKind.EndOfFileToken && n.getStart(file) >= offset && n.end <= end) tokens.push(n);
    } else kids.forEach(visit);
  };
  visit(file);
  let out = '';
  let last = offset;
  for (const t of tokens) {
    const from = t.getStart(file);
    const gap = file.text.slice(last, from);
    const raw = file.text.slice(from, t.end);
    const text = ts.isStringLiteral(t) && /^'[^'"\\]*'$/.test(raw) ? `"${raw.slice(1, -1)}"` : raw;
    if (gap.includes('/*') || gap.includes('//')) out += `${out && !/\s$/.test(out) ? ' ' : ''}${gap.trim()}${gap.includes('\n') ? '\n' : ' '}`;
    else if (out && (starts.has(from) || closes.has(from)) && gap.includes('\n')) out += '\n';
    else if (out && /[\w$]$/.test(out) && /^[\w$]/.test(text)) out += ' ';
    else if (/^[\]})]$/.test(text) && /[^,[({]\s*,$/.test(out)) out = out.replace(/\s*,$/, '');
    else if (/[+-]$/.test(out) && /^[+-]/.test(text) && gap) out += ' ';
    out += text;
    last = t.end;
  }
  const rest = file.text.slice(last, end).trim();
  return (out + (rest ? ` ${rest}` : '')).trim();
}

/** Same expression with '…' strings, to sit inside a "…" label or attribute */
export function singleQuoted(code: string): string {
  const parsed = parse(code);
  if (!parsed) return code;
  const edits: Edit[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isStringLiteral(n) && n.getText().startsWith('"')) {
      const body = JSON.stringify(n.text).slice(1, -1).replace(/\\"/g, '"').replace(/"/g, '\\x22').replace(/'/g, "\\'");
      edits.push({ from: n.getStart() - parsed.offset, to: n.end - parsed.offset, text: `'${body}'` });
    }
    ts.forEachChild(n, visit);
  };
  parsed.nodes.forEach(visit);
  return applyEdits(code, edits);
}

/** The single expression a block boils down to: `{ return x }`, `{ go() }` */
export function soleExpression(block: string): string | null {
  const file = ts.createSourceFile('x.ts', `async function _()${block}`, ts.ScriptTarget.ES2022, true);
  const body = (file.statements[0] as ts.FunctionDeclaration).body;
  if (body?.statements.length !== 1) return null;
  const s = body.statements[0];
  const e = ts.isReturnStatement(s) || ts.isExpressionStatement(s) ? s.expression : undefined;
  return e ? (ts.isObjectLiteralExpression(e) ? `(${e.getText()})` : e.getText()) : null;
}
