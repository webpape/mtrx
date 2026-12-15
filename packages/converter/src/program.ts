import ts from 'typescript';
import { formatMtrx } from '@mtrx/compiler';
import { rewriteExpr, simplify, soleExpression, toMtrx, toTs, type RewriteScope } from './js.js';
import { convertCssToMtrx, shortenTsType, type ConversionResult, type SignalRegistry } from './shared.js';
import { ViewEmitter, type View } from './view.js';

type FnNode = ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction;

/** Everything a source component boils down to, whatever its framework. Written out as one MTRX file. */
export class ProgramBuilder {
  public readonly warnings: string[] = [];
  private readonly types: string[] = [];
  private readonly fields = new Map<string, string[]>();
  private readonly consts: string[] = [];
  private readonly effects: string[] = [];
  private readonly fns = new Map<string, string>();
  /** Functions that still take the event once `preventDefault()` is gone */
  private readonly eventFns = new Set<string>();
  /** Names the source defines itself: the built-in of the same name is then left alone */
  public readonly taken = new Set<string>();
  private themeSignal: string | null = null;
  private themeEffect = '';

  constructor(
    private readonly framework: 'vue3' | 'react',
    private readonly sf: ts.SourceFile,
    public readonly signals: SignalRegistry
  ) {}

  public warn = (msg: string): void => {
    if (!this.warnings.includes(msg)) this.warnings.push(msg);
  };

  public code(raw: string, scope: Partial<RewriteScope> = {}): string {
    return simplify(rewriteExpr(raw, { names: this.signals, mode: this.framework, warn: this.warn, ...scope }), this.taken);
  }

  /** Interfaces and type aliases. Returns false for any other statement. */
  public typeDecl(stmt: ts.Statement): boolean {
    if (!ts.isInterfaceDeclaration(stmt) && !ts.isTypeAliasDeclaration(stmt)) return false;
    const params = stmt.typeParameters ? `<${stmt.typeParameters.map((p) => shortenTsType(p.getText(this.sf))).join(',')}>` : '';
    const members = ts.isInterfaceDeclaration(stmt) ? stmt.members : ts.isTypeLiteralNode(stmt.type) ? stmt.type.members : null;
    if (!members) {
      this.types.push(`T ${stmt.name.text}${params}=${shortenTsType((stmt as ts.TypeAliasDeclaration).type.getText(this.sf))}`);
      return true;
    }
    if (ts.isInterfaceDeclaration(stmt) && stmt.heritageClauses) {
      const bases = stmt.heritageClauses.flatMap((h) => h.types.map((t) => shortenTsType(t.getText(this.sf))));
      this.types.push(`T ${stmt.name.text}${params}=${bases.join('&')}&{${members.map((m) => this.member(m)).join(',')}}`);
      return true;
    }
    if (!params) this.fields.set(stmt.name.text, members.map((m) => m.name?.getText(this.sf) ?? ''));
    this.types.push(`T ${stmt.name.text}${params}{${members.map((m) => this.member(m)).join(',')}}`);
    return true;
  }

  private member(m: ts.TypeElement): string {
    return shortenTsType(m.getText(this.sf).replace(/[;,]\s*$/, ''));
  }

  public constant(code: string): void {
    this.consts.push(code.replace(/^export\s+/, ''));
  }

  /** To call before any handler is converted: they depend on how a function takes its event. */
  public declareFn(name: string, node: FnNode): void {
    this.taken.add(name);
    const p = node.parameters[0];
    if (p && node.parameters.length === 1 && !this.eventOnly(node) && /Event\b/.test(p.type?.getText(this.sf) ?? '')) this.eventFns.add(name);
  }

  public fn(name: string, node: FnNode): void {
    if (!node.body) return;
    const drop = this.eventOnly(node);
    const async = node.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword);
    const generics = node.typeParameters ? `<${node.typeParameters.map((p) => shortenTsType(p.getText(this.sf))).join(',')}>` : '';
    const params = drop ? '' : node.parameters.map((p) => shortenTsType(p.getText(this.sf))).join(',');
    const names = drop ? '' : node.parameters.map((p) => p.name.getText(this.sf)).join(',');
    let body = node.body.getText(this.sf);
    if (drop) body = body.replace(new RegExp(`\\b${drop}\\.(preventDefault|stopPropagation)\\(\\);?\\s*`, 'g'), '');
    const whole = this.code(`${async ? 'async ' : ''}(${names})=>${body}`);
    const at = whole.indexOf('=>', matchingParen(whole)) + 2;
    const block = whole.slice(at).trim();
    const sole = block.startsWith('{') ? soleExpression(block) : block;
    const ret = node.type?.getText(this.sf).replace(/\s/g, '') ?? '';
    const type = !ret || /^(void|Promise<void>)$/.test(ret) ? '' : `:${shortenTsType(ret)}`;
    this.fns.set(name, `${async ? 'afn' : 'fn'} ${name}${generics}(${params})${type}${sole ? `=>${sole}` : block}`);
  }

  /** Name of an event parameter only used for `preventDefault()` / `stopPropagation()` */
  private eventOnly(node: FnNode): string | null {
    const p = node.parameters[0];
    if (!p || node.parameters.length !== 1 || !ts.isIdentifier(p.name) || !node.body) return null;
    const name = p.name.text;
    const rest = node.body.getText(this.sf).replace(new RegExp(`\\b${name}\\.(preventDefault|stopPropagation)\\(\\)`, 'g'), '');
    return rest !== node.body.getText(this.sf) && !new RegExp(`\\b${name}\\b`).test(rest) ? name : null;
  }

  /** A function given by name to an event: `onClick={add}`, `@click="add"` */
  public callByName(name: string): string {
    return `${name}(${this.eventFns.has(name) ? '$ev' : ''})`;
  }

  /** Reactive side effect. Saving to localStorage and mirroring the theme have a built-in equivalent. */
  public effect(body: string): void {
    const flat = body.replace(/^\{([\s\S]*)\}$/, '$1').trim().replace(/;$/, '');
    const save = /^localStorage\.setItem\((["'])([^"']+)\1,(?:JSON\.stringify\(([\w$]+)\)|String\(([\w$]+)\))\)$/.exec(flat);
    const sig = save && this.signals.entries.find((s) => toTs(s.mtrxSig) === (save[3] ?? save[4]) && !s.isComputed);
    if (save && sig && this.adoptStorage(sig, save[2])) return;
    const theme = /^document\.documentElement\.(?:dataset\.theme=|setAttribute\(["']data-theme["'],)(_b_\w+)\?(["'])1\2:(["'])0\3\)?$/.exec(flat);
    if (theme) {
      this.themeSignal = theme[1];
      this.themeEffect = `eff(()=>{${flat}})`;
      return;
    }
    if (flat) this.effects.push(`eff(()=>{${flat}})`);
  }

  public once(body: string): void {
    this.effects.push(`queueMicrotask(${body})`);
  }
  public script(code: string): void {
    this.effects.push(code);
  }

  /** `useState(() => JSON.parse(localStorage.getItem(key) || "[]"))` → `@local(key)` and its default value */
  private adoptStorage(sig: { initializer: string; persist?: string }, key: string): boolean {
    const init = sig.initializer;
    if (!init.includes('localStorage')) {
      sig.persist = key;
      return true;
    }
    const flat = init.replace(/\s+/g, ' ');
    const read = /localStorage\.getItem\((["'])([^"']+)\1\)/.exec(flat);
    if (read?.[2] !== key) return false;
    const text = /JSON\.parse\(localStorage\.getItem\([^)]*\) ?(?:\|\||\?\?) ?(["'])(.*?)\1\)/.exec(flat);
    const other = /\? ?JSON\.parse\([^?:]*\) ?: ?([^;]+?) ?;? ?\}?(?:\)\(\))?$/.exec(flat) ?? /JSON\.parse\(localStorage\.getItem\([^)]*\)!?\) ?(?:\|\||\?\?) ?([^;]+?) ?;? ?\}?(?:\)\(\))?$/.exec(flat);
    const value = text?.[2] ?? other?.[1];
    if (value === undefined) return false;
    sig.persist = key;
    sig.initializer = value === 'true' ? '1' : value === 'false' ? '0' : value;
    return true;
  }

  public finish(page: View[], rawCss: string): ConversionResult {
    const css = convertCssToMtrx(rawCss);
    const emitter = new ViewEmitter(this.warn, this.themeSignal, (call) => {
      const body = /^fn \w+\(\)=>([\s\S]+)$/.exec(this.fns.get(call.replace(/\(\)$/, '')) ?? '');
      return body ? body[1] : call;
    });
    const zones = emitter.page(page);
    if (this.themeEffect && !emitter.themeToggled) this.effects.push(this.themeEffect);

    const simple: string[] = [];
    const typed: string[] = [];
    const computed: string[] = [];
    for (const s of this.signals.entries) {
      if (s.isComputed) {
        computed.push(`=${s.mtrxSig}=(${this.code(s.initializer)})`);
        continue;
      }
      const init = this.rows(this.code(this.inlined(s.initializer)), s.tsType);
      const obvious = !s.tsType || (s.tsType === 'str' && /^["']/.test(init)) || (s.tsType === 'num' && /^-?[\d.]+$/.test(init)) || (s.tsType === 'bool' && /^[01]$/.test(init));
      const line = `${s.mtrxSig}${s.persist ? `@local("${s.persist}")` : ''}${obvious ? '' : `:${s.tsType}`}=${init.replace(/^'([^'"\\]*)'$/, '"$1"')}`;
      (obvious && line.length < 40 ? simple : typed).push(line);
    }

    const rest = [zones, ...computed, ...this.effects, ...this.consts].join('\n');
    const fns = [...this.fns].filter(([name, text]) => {
      // The handler of a theme button is now built in
      const others = [rest, ...[...this.fns].filter(([n]) => n !== name).map(([, t]) => t)].join('\n');
      return !(emitter.themeToggled && text === `fn ${name}()=>${this.themeSignal}=!${this.themeSignal}` && !new RegExp(`\\b${name}\\b`).test(others));
    });

    const sections = [
      [...css.themes, css.cssBlock ?? '', ...css.responsiveBlocks],
      this.types,
      this.consts.length ? [`ts{\n${this.consts.join('\n')}\n}`] : [],
      [simple.join('; '), ...typed, ...computed],
      fns.map(([, text]) => text),
      this.effects.length ? [`ts{\n${this.effects.join('\n')}\n}`] : [],
      [zones],
    ];
    const text = sections.map((s) => s.filter(Boolean).join('\n')).filter(Boolean).join('\n\n');
    return {
      framework: this.framework,
      mtrx: formatMtrx(`${toMtrx(text)}\n`).code,
      signalMap: this.signals.entries,
      warnings: this.warnings,
      templatesCount: emitter.lists,
    };
  }

  /** `useState(INITIAL)`: a constant only used as a first value is written in place. */
  private inlined(init: string): string {
    if (!/^[\w$]+$/.test(init)) return init;
    const at = this.consts.findIndex((c) => new RegExp(`^const ${init.replace(/\$/g, '\\$')}\\b`).test(c));
    if (at < 0 || this.sf.text.split(new RegExp(`\\b${init}\\b`)).length !== 3) return init;
    const file = ts.createSourceFile('c.ts', this.consts[at], ts.ScriptTarget.ES2022, true);
    const stmt = file.statements[0];
    if (!ts.isVariableStatement(stmt) || stmt.declarationList.declarations.length !== 1) return init;
    const value = stmt.declarationList.declarations[0].initializer;
    if (!value) return init;
    this.consts.splice(at, 1);
    return value.getText(file);
  }

  /** `[{id:1,title:"A"},{id:2,title:"B"}]` → `Task[[1,"A"],[2,"B"]]` when every row fills every field in order */
  private rows(init: string, type?: string): string {
    const name = /^(\w+)\[\]$/.exec(type ?? '')?.[1];
    const fields = name && this.fields.get(name);
    if (!fields) return init;
    const file = ts.createSourceFile('r.ts', `(${init})`, ts.ScriptTarget.ES2022, true);
    const st = file.statements[0];
    const arr = ts.isExpressionStatement(st) && ts.isParenthesizedExpression(st.expression) ? st.expression.expression : undefined;
    if (!arr || !ts.isArrayLiteralExpression(arr) || arr.elements.length < 2) return init;
    const rows: string[] = [];
    for (const el of arr.elements) {
      if (!ts.isObjectLiteralExpression(el) || !el.properties.length || el.properties.length > fields.length) return init;
      const cells: string[] = [];
      for (const [i, p] of el.properties.entries()) {
        if (!ts.isPropertyAssignment(p) || p.name.getText(file) !== fields[i]) return init;
        cells.push(p.initializer.getText(file));
      }
      rows.push(`[${cells.join(',')}]`);
    }
    return `${name}[\n${rows.join(',\n')}\n]`;
  }
}

function matchingParen(code: string): number {
  let i = code.indexOf('(');
  if (i < 0 || code.slice(0, i).includes('=>')) return 0;
  for (let depth = 0; i < code.length; i++) {
    if (code[i] === '(') depth++;
    if (code[i] === ')' && --depth === 0) return i;
  }
  return 0;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', hellip: '…', copy: '©', times: '×', middot: '·', bull: '•', rarr: '→', larr: '←', laquo: '«', raquo: '»', eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', mdash: '—', ndash: '–', rsquo: '’' };

export function decodeEntities(text: string): string {
  return text.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, dec, hex, name) =>
    dec ? String.fromCodePoint(+dec) : hex ? String.fromCodePoint(parseInt(hex, 16)) : (ENTITIES[name] ?? all)
  );
}

const UNITLESS = /^(opacity|z-index|flex|flex-grow|flex-shrink|order|font-weight|line-height|zoom|--.*)$/;

/** `{ width: w, marginTop: 8 }` → `"width:"+w+";margin-top:8px"` */
export function styleExpr(code: string): string {
  const file = ts.createSourceFile('s.ts', `(${code})`, ts.ScriptTarget.ES2022, true);
  const st = file.statements[0];
  const obj = ts.isExpressionStatement(st) && ts.isParenthesizedExpression(st.expression) ? st.expression.expression : undefined;
  if (!obj || !ts.isObjectLiteralExpression(obj)) return code;
  const parts: string[] = [];
  let text = '';
  for (const p of obj.properties) {
    if (!ts.isPropertyAssignment(p) && !ts.isShorthandPropertyAssignment(p)) return code;
    const raw = ts.isStringLiteral(p.name!) ? p.name!.text : p.name!.getText(file);
    const name = raw.startsWith('--') ? raw : raw.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    text += `${text || parts.length ? ';' : ''}${name}:`;
    const value = ts.isPropertyAssignment(p) ? p.initializer : p.name;
    if (ts.isStringLiteral(value)) text += value.text;
    else if (ts.isNumericLiteral(value)) text += `${value.text}${UNITLESS.test(name) || value.text === '0' ? '' : 'px'}`;
    else {
      const v = value.getText(file);
      parts.push(JSON.stringify(text), /^[\w$.()]+$/.test(v) ? v : `(${v})`);
      text = '';
    }
  }
  if (text) parts.push(JSON.stringify(text));
  return parts.join('+');
}
