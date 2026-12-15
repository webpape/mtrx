// ============================================================================
// Minimal Compile-Time HTML Parser for `html{ ... }` Blocks (Zero innerHTML!)
// ============================================================================

export type SimpleHtmlNode =
  | { kind: 'text'; text: string }
  | { kind: 'el'; tag: string; attrs: Array<{ name: string; value: string }>; children: SimpleHtmlNode[] };

const VOID_HTML_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta',
  'param', 'source', 'track', 'wbr', 'path', 'circle', 'rect', 'line', 'ellipse', 'polygon', 'polyline',
]);

export function parseSimpleHtml(input: string): SimpleHtmlNode[] {
  let i = 0;
  const len = input.length;

  const parseChildren = (closingTag?: string): SimpleHtmlNode[] => {
    const out: SimpleHtmlNode[] = [];
    while (i < len) {
      // HTML comment <!-- ... -->
      if (input.startsWith('<!--', i)) {
        const end = input.indexOf('-->', i + 4);
        i = end === -1 ? len : end + 3;
        continue;
      }

      // Closing tag </tag>
      if (input.startsWith('</', i)) {
        const gt = input.indexOf('>', i + 2);
        const tag = input.slice(i + 2, gt === -1 ? len : gt).trim().toLowerCase();
        i = gt === -1 ? len : gt + 1;
        if (!closingTag || tag === closingTag) break;
        continue;
      }

      // Opening tag <tag ...>
      if (input[i] === '<' && i + 1 < len && /[a-zA-Z]/.test(input[i + 1])) {
        i++; // '<'
        const tagStart = i;
        while (i < len && /[a-zA-Z0-9:_-]/.test(input[i])) i++;
        const tag = input.slice(tagStart, i);

        const attrs: Array<{ name: string; value: string }> = [];
        let selfClosing = false;

        while (i < len) {
          while (i < len && /\s/.test(input[i])) i++;
          if (input[i] === '/' && input[i + 1] === '>') {
            selfClosing = true;
            i += 2;
            break;
          }
          if (input[i] === '>') {
            i++;
            break;
          }
          const aStart = i;
          while (i < len && !/[\s=/>]/.test(input[i])) i++;
          const name = input.slice(aStart, i);
          if (!name) { i++; continue; }

          while (i < len && /\s/.test(input[i])) i++;
          let value = '';
          if (input[i] === '=') {
            i++;
            while (i < len && /\s/.test(input[i])) i++;
            if (input[i] === '"' || input[i] === "'") {
              const q = input[i++];
              const vStart = i;
              while (i < len && input[i] !== q) i++;
              value = input.slice(vStart, i);
              if (input[i] === q) i++;
            } else {
              const vStart = i;
              while (i < len && !/[\s>]/.test(input[i])) i++;
              value = input.slice(vStart, i);
            }
          }
          attrs.push({ name, value });
        }

        const isVoid = selfClosing || VOID_HTML_TAGS.has(tag.toLowerCase());
        const children = isVoid ? [] : parseChildren(tag.toLowerCase());
        out.push({ kind: 'el', tag, attrs, children });
        continue;
      }

      // Text node until next valid HTML tag `<tag`, `</`, or `<!--` (skipping `{...}` expressions!)
      const tStart = i;
      while (i < len) {
        if (input[i] === '{') {
          let depth = 1;
          i++;
          while (i < len && depth > 0) {
            if (input[i] === '{') depth++;
            else if (input[i] === '}') depth--;
            i++;
          }
          continue;
        }
        if (
          input[i] === '<' &&
          (input.startsWith('<!--', i) ||
            input.startsWith('</', i) ||
            (i + 1 < len && /[a-zA-Z]/.test(input[i + 1])))
        ) {
          break;
        }
        i++;
      }
      const rawText = input.slice(tStart, i);
      if (rawText.trim().length > 0) {
        out.push({ kind: 'text', text: rawText.replace(/\s+/g, ' ') });
      }
    }
    return out;
  };

  return parseChildren();
}

export function splitReactiveCurly(raw: string): Array<{ isExpr: boolean; value: string }> {
  const segs: Array<{ isExpr: boolean; value: string }> = [];
  let i = 0;
  let buf = '';

  while (i < raw.length) {
    if (raw[i] === '{') {
      if (buf) { segs.push({ isExpr: false, value: buf }); buf = ''; }
      let depth = 1;
      let j = i + 1;
      let inStr: '"' | "'" | '`' | null = null;
      while (j < raw.length && depth > 0) {
        const ch = raw[j];
        if (inStr) {
          if (ch === '\\') { j += 2; continue; }
          if (ch === inStr) inStr = null;
          j++;
          continue;
        }
        if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; j++; continue; }
        if (ch === '{') depth++;
        else if (ch === '}') depth--;
        j++;
      }
      segs.push({ isExpr: true, value: raw.slice(i + 1, j - 1).trim() });
      i = j;
      continue;
    }
    buf += raw[i++];
  }

  if (buf) segs.push({ isExpr: false, value: buf });
  return segs;
}
