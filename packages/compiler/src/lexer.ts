import { MtrxDiagnostic, SourceLocation, Token, TokenType } from './tokens.js';

const GLYPH_MAP: Record<string, TokenType> = {
  '\u2328': TokenType.KEYBOARD,      // ⌨
  '\u26A1': TokenType.BOLT,          // ⚡
  '\u2197': TokenType.THEME_ARROW,   // ↗
  '\u23F1': TokenType.CLOCK,         // ⏱
  '\u21E2': TokenType.FETCH,         // ⇢
  '\u0192': TokenType.FILTER,        // ƒ
  '\u23F3': TokenType.HOURGLASS,     // ⏳
  '\u25CC': TokenType.SKELETON,      // ◌
  '\u26A0': TokenType.WARN,          // ⚠
  '\u21BB': TokenType.RETRY,         // ↻
  '\u2713': TokenType.CHECK,         // ✓
  '\u00A7': TokenType.SECTION,       // §
  '\u23FB': TokenType.SWITCH_ICON,   // ⏻
  '\u25EB': TokenType.CHIPS_ICON,    // ◫
  '\u2194': TokenType.SLIDER_ICON,   // ↔
  '\u25AC': TokenType.PROGRESS_ICON, // ▬
};

const SINGLE_CHAR_MAP: Record<string, TokenType> = {
  '@': TokenType.AT,
  '{': TokenType.LBRACE,
  '}': TokenType.RBRACE,
  '[': TokenType.LBRACKET,
  ']': TokenType.RBRACKET,
  '(': TokenType.LPAREN,
  ')': TokenType.RPAREN,
  ':': TokenType.COLON,
  ',': TokenType.COMMA,
  '.': TokenType.DOT,
  '|': TokenType.PIPE,
  '?': TokenType.QUESTION,
  '*': TokenType.STAR,
  '>': TokenType.GT,
  '+': TokenType.PLUS,
  '=': TokenType.EQUALS,
  '/': TokenType.SLASH,
  '#': TokenType.HASH,
  '$': TokenType.DOLLAR,
  '~': TokenType.TILDE,
  '^': TokenType.CARET,
  '!': TokenType.BANG,
  '<': TokenType.LT,
};

export interface LexResult {
  tokens: Token[];
  diagnostics: MtrxDiagnostic[];
}

/**
 * Multi-byte Unicode/ASCII Lexer for MTRX with exact line/column tracking.
 * Uses code-point iteration so astral plane symbols & variation selectors (U+FE0F)
 * are handled cleanly without corrupting offsets or columns.
 */
export class MtrxLexer {
  private readonly src: string;
  private readonly len: number;
  private pos = 0;
  private line = 1;
  private column = 1;
  private readonly tokens: Token[] = [];
  private readonly diagnostics: MtrxDiagnostic[] = [];

  constructor(source: string, private readonly file?: string) {
    this.src = source;
    this.len = source.length;
  }

  public tokenize(): LexResult {
    while (this.pos < this.len) {
      this.skipWhitespaceAndComments();
      if (this.pos >= this.len) break;

      const loc = this.loc();
      const ch = this.peekChar();

      // String literal "..."
      if (ch === '"') {
        this.tokens.push(this.readString(loc));
        continue;
      }

      // Single-quoted string or template literal inside embedded TS/JS expressions
      if (ch === "'" || ch === '`') {
        this.tokens.push(this.readEmbeddedString(loc, ch));
        continue;
      }

      // Two-char ASCII operators: ->, >>, ..
      if (ch === '-' && this.peekAt(1) === '>') {
        this.advance(2);
        this.tokens.push({ type: TokenType.THEME_ARROW, value: '->', loc });
        continue;
      }
      if (ch === '>' && this.peekAt(1) === '>') {
        this.advance(2);
        this.tokens.push({ type: TokenType.FETCH, value: '>>', loc });
        continue;
      }
      if (ch === '.' && this.peekAt(1) === '.') {
        this.advance(2);
        this.tokens.push({ type: TokenType.RANGE, value: '..', loc });
        continue;
      }

      // Multi-byte Unicode glyphs (including astral code points)
      const cp = this.src.codePointAt(this.pos)!;
      const glyph = String.fromCodePoint(cp);
      const glyphType = GLYPH_MAP[glyph];
      if (glyphType) {
        const step = cp > 0xffff ? 2 : 1;
        this.advance(step);
        // Consume optional Unicode variation selector-16 (U+FE0F)
        if (this.pos < this.len && this.src.charCodeAt(this.pos) === 0xfe0f) {
          this.advance(1);
        }
        this.tokens.push({ type: glyphType, value: glyph, loc });
        continue;
      }

      // Single-char ASCII punctuation
      const singleType = SINGLE_CHAR_MAP[ch];
      if (singleType) {
        // Responsive CSS shorthand: @w<768{...}, @h<600{...}, @w>=768&h<650{...}, @c>=500{...}
        if (ch === '@' && (this.peekAt(1) === 'w' || this.peekAt(1) === 'h' || this.peekAt(1) === 'c')) {
          const next2 = this.peekAt(2);
          if (next2 === '<' || next2 === '>' || next2 === '=') {
            this.advance(1);
            this.tokens.push({ type: TokenType.AT, value: '@', loc });
            const qStart = this.loc();
            const openBraceIdx = this.src.indexOf('{', this.pos);
            if (openBraceIdx !== -1) {
              const queryExpr = this.src.slice(this.pos, openBraceIdx).trim();
              this.advanceTo(openBraceIdx);
              const res = MtrxLexer.extractBalanced(this.src, openBraceIdx, '{', '}');
              this.advanceTo(res.endOffset);
              this.tokens.push({ type: TokenType.IDENT, value: `__resp__:${queryExpr}`, loc: qStart });
              this.tokens.push({ type: TokenType.RAW_EXPR, value: res.content, loc: qStart });
              continue;
            }
          }
        }
        this.advance(1);
        this.tokens.push({ type: singleType, value: ch, loc });
        continue;
      }

      // Numbers (including negative numbers only when not part of `->`)
      if (this.isDigit(ch)) {
        this.tokens.push(this.readNumber(loc));
        continue;
      }

      // Identifiers (letters, _, -) — note: hyphen allowed inside CSS property/class/route idents
      if (this.isIdentStart(ch)) {
        const identTok = this.readIdent(loc);
        this.tokens.push(identTok);
        // Raw embedded language blocks: css{...}, html{...}, js{...}, ts{...}
        if (
          identTok.value === 'css' ||
          identTok.value === 'html' ||
          identTok.value === 'js' ||
          identTok.value === 'ts'
        ) {
          const savedPos = this.pos;
          const savedLine = this.line;
          const savedCol = this.column;
          this.skipWhitespaceAndComments();
          if (this.pos < this.len && this.peekChar() === '{') {
            const braceLoc = this.loc();
            const res =
              identTok.value === 'html'
                ? MtrxLexer.extractHtmlBlock(this.src, this.pos)
                : MtrxLexer.extractBalanced(this.src, this.pos, '{', '}');
            if (!res.closed) {
              this.diagnostics.push({
                code: 'MTRX_LEX_004',
                severity: 'error',
                message: `Unterminated ${identTok.value}{ ... } block`,
                location: braceLoc,
              });
            }
            this.advanceTo(res.endOffset);
            this.tokens.push({ type: TokenType.RAW_EXPR, value: res.content, loc: braceLoc });
          } else {
            this.pos = savedPos;
            this.line = savedLine;
            this.column = savedCol;
          }
        }
        continue;
      }

      // JS/TS punctuation valid inside embedded expressions / ts{} / T / fn
      if (ch === ';' || ch === '&' || ch === '-' || ch === '%' || ch === '\\') {
        this.advance(1);
        this.tokens.push({ type: TokenType.RAW_EXPR, value: ch, loc });
        continue;
      }

      // Unknown character diagnostic
      const step = cp > 0xffff ? 2 : 1;
      this.advance(step);
      this.diagnostics.push({
        code: 'MTRX_LEX_001',
        severity: 'error',
        message: `Unexpected character '${glyph}' (U+${cp.toString(16).toUpperCase().padStart(4, '0')})`,
        location: loc,
      });
    }

    this.tokens.push({ type: TokenType.EOF, value: '', loc: this.loc() });
    return { tokens: this.tokens, diagnostics: this.diagnostics };
  }

  /**
   * Utility exposed to the parser to scan balanced raw blocks (`(...)`, `{...}`, `[...]`)
   * directly from the original source string, preserving exact TypeScript syntax
   * (generics, arrow functions, template literals, comments, regexes, etc.).
   */
  /**
   * Finds the end of an `html{ ... }` block. Quotes only delimit strings inside a `<tag ...>` or a `{expr}`:
   * in plain text an apostrophe ("l'interface") or `//` is just text.
   */
  public static extractHtmlBlock(source: string, openOffset: number): { content: string; endOffset: number; closed: boolean } {
    let i = openOffset + 1;
    let inTag = false;
    while (i < source.length) {
      const ch = source[i];
      if (inTag && (ch === '"' || ch === "'")) {
        const end = source.indexOf(ch, i + 1);
        if (end === -1) break;
        i = end + 1;
        continue;
      }
      if (source.startsWith('<!--', i)) {
        const end = source.indexOf('-->', i + 4);
        if (end === -1) break;
        i = end + 3;
        continue;
      }
      if (ch === '{') {
        const expr = MtrxLexer.extractBalanced(source, i, '{', '}');
        if (!expr.closed) break;
        i = expr.endOffset;
        continue;
      }
      if (ch === '}') return { content: source.slice(openOffset + 1, i), endOffset: i + 1, closed: true };
      if (ch === '<' && /[a-zA-Z/]/.test(source[i + 1] ?? '')) inTag = true;
      else if (ch === '>') inTag = false;
      i++;
    }
    return { content: source.slice(openOffset + 1), endOffset: source.length, closed: false };
  }

  public static extractBalanced(
    source: string,
    openOffset: number,
    openChar: '(' | '{' | '[',
    closeChar: ')' | '}' | ']'
  ): { content: string; endOffset: number; closed: boolean } {
    let depth = 0;
    let i = openOffset;
    let inString: '"' | "'" | '`' | null = null;
    let escaped = false;

    while (i < source.length) {
      const ch = source[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === inString) {
          inString = null;
        }
        i++;
        continue;
      }

      // Comments inside JS/TS expressions
      if (ch === '/' && source[i + 1] === '/') {
        while (i < source.length && source[i] !== '\n') i++;
        continue;
      }
      if (ch === '/' && source[i + 1] === '*') {
        i += 2;
        while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i++;
        i += 2;
        continue;
      }

      if (ch === '"' || ch === "'" || ch === '`') {
        inString = ch;
        i++;
        continue;
      }

      if (ch === openChar) {
        depth++;
      } else if (ch === closeChar) {
        depth--;
        if (depth === 0) {
          return {
            content: source.slice(openOffset + 1, i),
            endOffset: i + 1,
            closed: true,
          };
        }
      }
      i++;
    }

    return {
      content: source.slice(openOffset + 1),
      endOffset: source.length,
      closed: false,
    };
  }

  private loc(): SourceLocation {
    const loc: SourceLocation = { line: this.line, column: this.column, offset: this.pos };
    if (this.file) loc.file = this.file;
    return loc;
  }

  private peekChar(): string {
    return this.src[this.pos] ?? '';
  }

  private peekAt(delta: number): string {
    return this.src[this.pos + delta] ?? '';
  }

  private advance(count = 1): void {
    for (let i = 0; i < count; i++) {
      const ch = this.src[this.pos];
      this.pos++;
      if (ch === '\n') {
        this.line++;
        this.column = 1;
      } else {
        this.column++;
      }
    }
  }

  private advanceTo(targetOffset: number): void {
    if (targetOffset > this.pos) {
      this.advance(targetOffset - this.pos);
    }
  }

  private skipWhitespaceAndComments(): void {
    while (this.pos < this.len) {
      const ch = this.peekChar();
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
        this.advance(1);
        continue;
      }
      if (ch === '/' && this.peekAt(1) === '/') {
        while (this.pos < this.len && this.peekChar() !== '\n') {
          this.advance(1);
        }
        continue;
      }
      if (ch === '/' && this.peekAt(1) === '*') {
        const startLoc = this.loc();
        this.advance(2);
        let closed = false;
        while (this.pos < this.len) {
          if (this.peekChar() === '*' && this.peekAt(1) === '/') {
            this.advance(2);
            closed = true;
            break;
          }
          this.advance(1);
        }
        if (!closed) {
          this.diagnostics.push({
            code: 'MTRX_LEX_002',
            severity: 'error',
            message: 'Unterminated block comment',
            location: startLoc,
          });
        }
        continue;
      }
      break;
    }
  }

  private readString(startLoc: SourceLocation): Token {
    this.advance(1); // skip opening "
    let value = '';
    let closed = false;

    while (this.pos < this.len) {
      const ch = this.peekChar();
      if (ch === '\\') {
        this.advance(1);
        if (this.pos >= this.len) break;
        const esc = this.peekChar();
        this.advance(1);
        switch (esc) {
          case 'n': value += '\n'; break;
          case 't': value += '\t'; break;
          case 'r': value += '\r'; break;
          case '"': value += '"'; break;
          case '\\': value += '\\'; break;
          default: value += esc; break;
        }
        continue;
      }
      if (ch === '"') {
        this.advance(1);
        closed = true;
        break;
      }
      value += ch;
      this.advance(1);
    }

    if (!closed) {
      this.diagnostics.push({
        code: 'MTRX_LEX_003',
        severity: 'error',
        message: 'Unterminated string literal',
        location: startLoc,
      });
    }

    return { type: TokenType.STRING, value, loc: startLoc };
  }

  private readEmbeddedString(startLoc: SourceLocation, quote: "'" | '`'): Token {
    this.advance(1);
    let value = '';
    while (this.pos < this.len) {
      const ch = this.peekChar();
      if (ch === '\\') {
        this.advance(1);
        if (this.pos < this.len) {
          value += this.peekChar();
          this.advance(1);
        }
        continue;
      }
      if (ch === quote) {
        this.advance(1);
        break;
      }
      value += ch;
      this.advance(1);
    }
    return { type: TokenType.RAW_EXPR, value, loc: startLoc };
  }

  private readNumber(startLoc: SourceLocation): Token {
    let raw = '';
    while (this.pos < this.len && this.isDigit(this.peekChar())) {
      raw += this.peekChar();
      this.advance(1);
    }
    // Decimal part (only if followed by digit, NOT `..` range operator)
    if (
      this.peekChar() === '.' &&
      this.peekAt(1) !== '.' &&
      this.isDigit(this.peekAt(1))
    ) {
      raw += '.';
      this.advance(1);
      while (this.pos < this.len && this.isDigit(this.peekChar())) {
        raw += this.peekChar();
        this.advance(1);
      }
    }
    return { type: TokenType.NUMBER, value: raw, loc: startLoc };
  }

  private readIdent(startLoc: SourceLocation): Token {
    let raw = '';
    while (this.pos < this.len && this.isIdentPart(this.peekChar())) {
      // Stop before `->` arrow operator
      if (this.peekChar() === '-' && this.peekAt(1) === '>') break;
      raw += this.peekChar();
      this.advance(1);
    }
    return { type: TokenType.IDENT, value: raw, loc: startLoc };
  }

  private isDigit(ch: string): boolean {
    return ch >= '0' && ch <= '9';
  }

  private isIdentStart(ch: string): boolean {
    return (
      (ch >= 'a' && ch <= 'z') ||
      (ch >= 'A' && ch <= 'Z') ||
      ch === '_'
    );
  }

  private isIdentPart(ch: string): boolean {
    return this.isIdentStart(ch) || this.isDigit(ch) || ch === '-';
  }
}

export function lexMtrx(source: string, file?: string): LexResult {
  return new MtrxLexer(source, file).tokenize();
}
