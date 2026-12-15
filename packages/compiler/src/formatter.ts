import ts from 'typescript';
import { MtrxLexer } from './lexer.js';

export interface FormatOptions {
  /** Spaces per indentation level (default: 3). */
  indent?: number;
}

export interface FormatResult {
  /** Formatted source, or the untouched input when `error` is set. */
  code: string;
  error: string | null;
}

export const DEFAULT_INDENT = 3;

const CLOSE_TO_OPEN: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
const VOID_TAGS = new Set('area base br col embed hr img input link meta source track wbr'.split(' '));
const VERBATIM_TAGS = new Set(['pre', 'textarea']);
/** Stands for `~` in signal names (`~open = 1`) so that TypeScript can parse them. Same width, valid identifier start. */
const TILDE_MASK = 'ǂ';

type Mode = 'mtrx' | 'css' | 'html';
/** `level` is the indentation level of the line holding the opening bracket / tag. */
interface Opener { ch: string; level: number }

/**
 * Formats MTRX source: re-indents zones, templates, css{} and html{}, and runs the TypeScript formatter on
 * multi-line ts{} / js{} / fn / afn / api bodies.
 *
 * Only whitespace outside strings ever changes. Line breaks are kept, so dense one-liners stay dense.
 * If brackets are unbalanced (file being typed), the source is returned untouched with an `error`.
 */
export function formatMtrx(source: string, options: FormatOptions = {}): FormatResult {
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const input = source.replace(/\r\n/g, '\n');
  try {
    const code = new Formatter(input, options.indent ?? DEFAULT_INDENT).run();
    if (squash(code) !== squash(input)) return { code: source, error: 'Le formatage aurait modifié le code : fichier laissé intact.' };
    return { code: code.replace(/\n/g, eol), error: null };
  } catch (err) {
    return { code: source, error: err instanceof Error ? err.message : String(err) };
  }
}

const squash = (s: string) => s.replace(/\s+/g, '');

class Formatter {
  private pos = 0;
  private line = 1;
  private level = 0;
  private cur = '';
  /** The current output line starts inside a string: neither its start nor the previous line's end may change. */
  private raw = false;
  private readonly lines: Array<{ text: string; raw: boolean }> = [];
  private readonly stack: Opener[] = [];
  private readonly unit: string;

  constructor(private readonly src: string, private readonly indent: number) {
    this.unit = ' '.repeat(indent);
  }

  run(): string {
    this.startLine('mtrx');
    this.scan('mtrx', 0);
    if (this.stack.length) {
      throw new Error(`« ${this.stack[this.stack.length - 1].ch} » n'est pas refermé.`);
    }
    this.endLine(false);

    const out: string[] = [];
    this.lines.forEach((l, i) => {
      const nextRaw = this.lines[i + 1]?.raw ?? false;
      const text = nextRaw ? l.text : l.text.trimEnd();
      if (!text && !l.raw && !nextRaw && (!out.length || out[out.length - 1] === '')) return;
      out.push(text);
    });
    while (out.length && !out[out.length - 1]) out.pop();
    return out.length ? out.join('\n') + '\n' : '';
  }

  // --- output -------------------------------------------------------------

  private endLine(nextRaw: boolean): void {
    this.lines.push({ text: this.cur, raw: this.raw });
    this.cur = '';
    this.raw = nextRaw;
  }

  /** Copies source text up to `end`. Line breaks inside it belong to a string, so they are kept as is. */
  private copy(end: number): void {
    const parts = this.src.slice(this.pos, end).split('\n');
    parts.forEach((p, i) => {
      if (i) { this.endLine(true); this.line++; }
      this.cur += p;
    });
    this.pos = end;
  }

  /** Copies a comment, shifting its following lines by as much as its first one moved. */
  private copyComment(end: number): void {
    const lineStart = this.src.lastIndexOf('\n', this.pos - 1) + 1;
    const before = /^[ \t]*/.exec(this.src.slice(lineStart))![0].length;
    const shift = this.level * this.indent - before;
    const parts = this.src.slice(this.pos, end).split('\n');
    parts.forEach((p, i) => {
      if (!i) { this.cur += p; return; }
      this.endLine(false);
      this.line++;
      const own = /^[ \t]*/.exec(p)![0].length;
      this.cur = p.trim() ? ' '.repeat(Math.max(0, own + shift)) + p.slice(own) : '';
    });
    this.pos = end;
  }

  // --- indentation --------------------------------------------------------

  private startLine(mode: Mode): void {
    while (this.src[this.pos] === ' ' || this.src[this.pos] === '\t') this.pos++;
    if (this.pos >= this.src.length || this.src[this.pos] === '\n') return;
    this.level = this.levelAt(mode);
    this.cur = this.unit.repeat(this.level);
  }

  private levelAt(mode: Mode): number {
    // A line starting with closers aligns with the line that opened the outermost of them.
    let depth = this.stack.length;
    let p = this.pos;
    for (;;) {
      const tag = mode === 'html' ? /^<\/([\w-]+)\s*>/.exec(this.src.slice(p, p + 80)) : null;
      if (tag) {
        const at = this.findTag(tag[1], depth);
        if (at === -1) break;
        depth = at;
        p += tag[0].length;
      } else if (depth && CLOSE_TO_OPEN[this.src[p]] === this.stack[depth - 1].ch && this.src[p]) {
        depth--;
        p++;
      } else if (depth && mode === 'html' && this.stack[depth - 1].ch === '<' && /^\/?>/.test(this.src.slice(p, p + 2))) {
        return this.stack[depth - 1].level;
      } else break;
    }
    if (p > this.pos) return this.stack[depth].level;

    const top = this.stack[this.stack.length - 1];
    return (top ? top.level + 1 : 0) + (this.isContinuation(mode, top) ? 1 : 0);
  }

  private isContinuation(mode: Mode, top: Opener | undefined): boolean {
    const rest = this.src.slice(this.pos, this.pos + 2);
    if (mode === 'css') {
      // Second line of a `property: a,\n b` declaration (but not of a selector list).
      const stmt = this.src.slice(0, this.pos).replace(/\/\*[\s\S]*?\*\//g, '');
      const since = stmt.slice(Math.max(stmt.lastIndexOf(';'), stmt.lastIndexOf('{'), stmt.lastIndexOf('}')) + 1);
      return /^\s*[\w-]+\s*:/.test(since) && /[;{}]/.exec(this.src.slice(this.pos))?.[0] !== '{';
    }
    if (mode === 'html') return false;
    const prev = this.src.slice(0, this.pos).trimEnd().slice(-1);
    if (top?.ch === '(') return !'(,'.includes(prev) && /^(?:[.?:+|]|&&)/.test(rest) && !rest.startsWith('...');
    return !top && rest[0] === '|';
  }

  private open(ch: string): void {
    this.stack.push({ ch, level: this.level });
  }

  private close(ch: string): void {
    const top = this.stack[this.stack.length - 1];
    if (top?.ch !== CLOSE_TO_OPEN[ch]) throw new Error(`Ligne ${this.line} : « ${ch} » ne ferme rien.`);
    this.stack.pop();
  }

  private findTag(name: string, below = this.stack.length): number {
    for (let i = below - 1; i >= 0 && this.stack[i].ch.startsWith('<'); i--) if (this.stack[i].ch === '<' + name) return i;
    return -1;
  }

  // --- scanning -----------------------------------------------------------

  private newline(mode: Mode): void {
    this.endLine(false);
    this.line++;
    this.pos++;
    this.startLine(mode);
  }

  /** Scans until the end of the source, or until the bracket opened at stack depth `base` is closed. */
  private scan(mode: 'mtrx' | 'css', base: number): void {
    while (this.pos < this.src.length) {
      const ch = this.src[this.pos];
      if (ch === '\n') { this.newline(mode); continue; }
      if (ch === '"' || ch === "'" || ch === '`') { this.copy(stringEnd(this.src, this.pos)); continue; }
      if (this.src.startsWith('//', this.pos)) { this.copy(indexOr(this.src, '\n', this.pos)); continue; }
      if (this.src.startsWith('/*', this.pos)) { this.copyComment(indexOr(this.src, '*/', this.pos + 2, 2)); continue; }
      // Derived signal or arrow body: `=$x = ( ... )`, `fn f() => ( ... )`
      if (mode === 'mtrx' && ch === '(' && !this.stack.length && /=>?\s*$/.test(this.cur) && this.script(this.pos)) continue;
      if (ch === '(' || ch === '[' || ch === '{') { this.open(ch); this.copy(this.pos + 1); continue; }
      if (ch === ')' || ch === ']' || ch === '}') {
        this.close(ch);
        this.copy(this.pos + 1);
        if (base && this.stack.length < base) return;
        continue;
      }
      if (mode === 'mtrx' && /[A-Za-z_]/.test(ch)) { this.word(); continue; }
      if (mode === 'mtrx' && ch === '@') {
        const media = /^@[whc][<>=][^{\n]*\{/.exec(this.src.slice(this.pos, this.pos + 200));
        if (media) { this.block('css', this.pos + media[0].length - 1); continue; }
      }
      this.copy(this.pos + 1);
    }
  }

  private word(): void {
    const word = /^[\w-]+/.exec(this.src.slice(this.pos, this.pos + 200))![0];
    const after = this.pos + word.length;
    const brace = after + /^\s*/.exec(this.src.slice(after))![0].length;
    if (this.src[brace] === '{') {
      if (word === 'css' || word === 'html') return this.block(word, brace);
      if (word === 'ts' || word === 'js') return void this.script(brace);
    }
    if (!this.stack.length && (word === 'fn' || word === 'afn' || word === 'api')) {
      const body = this.bodyStart(after);
      if (body !== -1) return void this.script(body);
    }
    this.copy(after);
  }

  private block(mode: 'css' | 'html', brace: number): void {
    this.copy(brace);
    this.open('{');
    this.copy(brace + 1);
    if (mode === 'css') this.scan('css', this.stack.length);
    else this.html(this.stack.length);
  }

  /** Offset of the `{` opening a function body, skipping parameters and object types (`fn f(): {a:num} {`). */
  private bodyStart(from: number): number {
    for (let i = from; i < this.src.length; i++) {
      const ch = this.src[i];
      if (ch === '\n') return -1;
      if (ch === '"' || ch === "'" || ch === '`') { i = stringEnd(this.src, i) - 1; continue; }
      if (ch !== '(' && ch !== '[' && ch !== '{') continue;
      const end = MtrxLexer.extractBalanced(this.src, i, ch, ch === '(' ? ')' : ch === '[' ? ']' : '}');
      if (!end.closed) return -1;
      if (ch === '{' && !/^[ \t]*(?:[{[|&>,]|=>)/.test(this.src.slice(end.endOffset, end.endOffset + 40))) return i;
      if (ch === '(' && /=>\s*$/.test(this.src.slice(from, i))) return -1;
      i = end.endOffset - 1;
    }
    return -1;
  }

  /** Formats a `{ ... }` body or `( ... )` expression. Returns false if a `(` was left to the bracket scanner. */
  private script(brace: number): boolean {
    const paren = this.src[brace] === '(';
    const block = paren
      ? MtrxLexer.extractBalanced(this.src, brace, '(', ')')
      : MtrxLexer.extractBalanced(this.src, brace, '{', '}');
    if (!block.closed) throw new Error(`Ligne ${this.line} : « ${this.src[brace]} » n'est pas refermé.`);
    // Header (`fn name(params): type`) may itself span several lines.
    const header = this.stack.length;
    while (this.pos < brace) {
      const ch = this.src[this.pos];
      if (ch === '\n') this.newline('mtrx');
      else if (ch === '"' || ch === "'" || ch === '`') this.copy(stringEnd(this.src, this.pos));
      else {
        if (ch === '(' || ch === '[' || ch === '{') this.open(ch);
        else if (ch === ')' || ch === ']' || ch === '}') this.close(ch);
        this.copy(this.pos + 1);
      }
    }
    if (this.stack.length !== header) throw new Error(`Ligne ${this.line} : en-tête de fonction mal refermé.`);

    const formatted = block.content.includes('\n') ? formatScript(block.content, this.indent, paren) : null;
    if (!formatted) {
      if (paren) return false;
      this.open('{');
      this.copy(this.pos + 1);
      this.scan('mtrx', this.stack.length);
      return true;
    }
    const pad = this.unit.repeat(this.level);
    formatted.forEach((l, i) => {
      if (i) this.endLine(l.raw);
      this.cur += i && !l.raw && l.text ? pad + l.text : l.text;
    });
    this.line += block.content.split('\n').length - 1;
    this.pos = block.endOffset;
    return true;
  }

  private html(base: number): void {
    while (this.pos < this.src.length) {
      const ch = this.src[this.pos];
      const inTag = this.stack[this.stack.length - 1].ch === '<';
      if (ch === '\n') { this.newline('html'); continue; }
      if (this.src.startsWith('<!--', this.pos)) { this.copyComment(indexOr(this.src, '-->', this.pos + 4, 3)); continue; }
      if (inTag && (ch === '"' || ch === "'")) { this.copy(indexOr(this.src, ch, this.pos + 1, 1)); continue; }
      if (ch === '{') {
        this.open('{');
        this.copy(this.pos + 1);
        this.scan('mtrx', this.stack.length);
        continue;
      }
      if (ch === '}') {
        while (this.stack.length > base) this.stack.pop(); // tags whose closing is optional (<li>, <p>)
        this.close('}');
        this.copy(this.pos + 1);
        return;
      }
      const closing = /^<\/([\w-]+)\s*>/.exec(this.src.slice(this.pos, this.pos + 80));
      if (closing) {
        const at = this.findTag(closing[1]);
        if (at !== -1) this.stack.length = at;
        this.copy(this.pos + closing[0].length);
        continue;
      }
      const opening = /^<([a-zA-Z][\w-]*)/.exec(this.src.slice(this.pos, this.pos + 80));
      if (opening) {
        const name = opening[1];
        if (VERBATIM_TAGS.has(name)) { this.copy(indexOr(this.src, `</${name}>`, this.pos, name.length + 3)); continue; }
        this.tag = name;
        this.open('<');
        this.copy(this.pos + opening[0].length);
        continue;
      }
      if (inTag && ch === '>') {
        const selfClosed = this.src[this.pos - 1] === '/' || VOID_TAGS.has(this.tag);
        const { level } = this.stack.pop()!;
        if (!selfClosed) this.stack.push({ ch: '<' + this.tag, level });
      }
      this.copy(this.pos + 1);
    }
  }

  private tag = '';
}

function indexOr(src: string, needle: string, from: number, extra = 0): number {
  const i = src.indexOf(needle, from);
  return i === -1 ? src.length : i + extra;
}

function stringEnd(src: string, start: number): number {
  for (let i = start + 1; i < src.length; i++) {
    if (src[i] === '\\') i++;
    else if (src[i] === src[start]) return i + 1;
  }
  throw new Error(`Ligne ${src.slice(0, start).split('\n').length} : chaîne ${src[start]} non terminée.`);
}

/**
 * Runs TypeScript's own formatter on a block body (whitespace only, line breaks kept).
 * Returns the lines of `{ ... }` / `( ... )`, or null when the body is not plain TypeScript.
 */
function formatScript(body: string, indent: number, paren = false): Array<{ text: string; raw: boolean }> | null {
  if (body.includes(TILDE_MASK)) return null;
  const head = paren ? 'void ' : 'async function _() ';
  const [open, close] = paren ? '()' : '{}';
  const text = head + open + body.replace(/~(?=[A-Za-z_0-9])/g, TILDE_MASK) + close;
  const file = 'block.ts';
  const host: ts.LanguageServiceHost = {
    getCompilationSettings: () => ({ target: ts.ScriptTarget.ESNext, noLib: true }),
    getScriptFileNames: () => [file],
    getScriptVersion: () => '1',
    getScriptSnapshot: (f) => (f === file ? ts.ScriptSnapshot.fromString(text) : undefined),
    getCurrentDirectory: () => '/',
    getDefaultLibFileName: () => 'lib.d.ts',
    fileExists: (f) => f === file,
    readFile: () => undefined,
  };
  const service = ts.createLanguageService(host);
  if (service.getSyntacticDiagnostics(file).length) return null;
  const edits = service.getFormattingEditsForDocument(file, {
    ...ts.getDefaultFormatCodeSettings('\n'),
    indentSize: indent,
    tabSize: indent,
    convertTabsToSpaces: true,
    indentStyle: ts.IndentStyle.Smart,
    insertSpaceAfterOpeningAndBeforeClosingEmptyBraces: false,
  });
  let out = text;
  for (const e of [...edits].sort((a, b) => b.span.start - a.span.start)) {
    out = out.slice(0, e.span.start) + e.newText + out.slice(e.span.start + e.span.length);
  }
  if (!out.startsWith(head + open)) return null;

  // Lines that start inside a template literal belong to a string.
  const sf = ts.createSourceFile(file, out, ts.ScriptTarget.ESNext, true);
  const rawLines = new Set<number>();
  const visit = (n: ts.Node): void => {
    if (ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n) || ts.isStringLiteral(n)) {
      const from = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line;
      const to = sf.getLineAndCharacterOfPosition(n.end).line;
      for (let l = from + 1; l <= to; l++) rawLines.add(l);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);

  return out
    .slice(head.length)
    .replaceAll(TILDE_MASK, '~')
    .split('\n')
    .map((t, i) => ({ text: t, raw: rawLines.has(i) }));
}
