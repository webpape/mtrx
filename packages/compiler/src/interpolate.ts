import { MtrxLexer } from './lexer.js';

/**
 * Splits `"Total {m$($bal)} restant"` into literal and expression parts. `{.prop}` is short for `{it.prop}`
 * inside templates. Returns null when the text holds no `{expr}`, so plain labels keep their fast path.
 */
export function splitInterpolation(text: string): Array<{ isExpr: boolean; value: string }> | null {
  if (!text.includes('{')) return null;
  const parts: Array<{ isExpr: boolean; value: string }> = [];
  let from = 0;
  let i = text.indexOf('{');
  while (i !== -1) {
    const { content, endOffset, closed } = MtrxLexer.extractBalanced(text, i, '{', '}');
    if (!closed) break;
    const expr = content.trim();
    if (expr) {
      if (i > from) parts.push({ isExpr: false, value: text.slice(from, i) });
      parts.push({ isExpr: true, value: expr.replace(/^\.(?=[a-zA-Z_])/, 'it.') });
      from = endOffset;
    }
    i = text.indexOf('{', endOffset);
  }
  if (!parts.length) return null;
  if (from < text.length) parts.push({ isExpr: false, value: text.slice(from) });
  return parts;
}

/** MTRX expression equivalent to an interpolated text, or null for a plain one. */
export function interpolationExpr(text: string): string | null {
  const parts = splitInterpolation(text);
  return parts && parts.map((p) => (p.isExpr ? `_str(${p.value})` : JSON.stringify(p.value))).join('+');
}

/** Text known before any script runs (server rendering). */
export function staticText(text: string): string {
  const parts = splitInterpolation(text);
  return parts ? parts.filter((p) => !p.isExpr).map((p) => p.value).join('') : text;
}
