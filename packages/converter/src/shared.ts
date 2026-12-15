import type { SignalNames } from './js.js';

/**
 * Shared utilities for Vue 3 (TS) and React (TSX) → MTRX v2.0 converters.
 */

export interface SignalMapping {
  name: string;
  setterName?: string;
  mtrxSig: string; // e.g. "$0", "~1"
  kind: 'val' | 'bool';
  tsType?: string;
  initializer: string;
  isComputed?: boolean;
  /** localStorage key, when the source saves the value there */
  persist?: string;
}

export interface ConversionResult {
  framework: 'vue3' | 'react';
  mtrx: string;
  signalMap: SignalMapping[];
  warnings: string[];
  templatesCount: number;
}

const RESERVED = new Set(['vw', 'vh', 'bp', 'ev']);

/** Signals found in the source. They keep their name (`count` → `$count`): same cost as `$0`, far easier to follow. */
export class SignalRegistry implements SignalNames {
  public readonly entries: SignalMapping[] = [];
  private readonly byName = new Map<string, SignalMapping>();
  private readonly bySetter = new Map<string, SignalMapping>();

  public register(opts: Omit<SignalMapping, 'mtrxSig'>): SignalMapping {
    const existing = this.byName.get(opts.name);
    if (existing) return existing;
    const id = opts.name.replace(/\$/g, '') || 'x';
    const entry: SignalMapping = { ...opts, mtrxSig: `${opts.kind === 'bool' ? '~' : '$'}${id}${RESERVED.has(id) ? '_' : ''}` };
    this.entries.push(entry);
    this.byName.set(opts.name, entry);
    if (opts.setterName) this.bySetter.set(opts.setterName, entry);
    return entry;
  }

  public getByName(name: string): SignalMapping | undefined {
    return this.byName.get(name);
  }
  public get(name: string): string | undefined {
    return this.byName.get(name)?.mtrxSig;
  }
  public setter(name: string): string | undefined {
    return this.bySetter.get(name)?.mtrxSig;
  }
}

/**
 * Compresses verbose TypeScript primitives (`string` -> `str`, `number` -> `num`, `boolean` -> `bool`)
 * for maximum MTRX BPE token efficiency.
 */
export function shortenTsType(raw: string): string {
  const map: Record<string, string> = {
    string: 'str',
    number: 'num',
    boolean: 'bool',
    undefined: 'undef',
  };
  let out = '';
  let i = 0;
  let inStr: '"' | "'" | '`' | null = null;
  while (i < raw.length) {
    const ch = raw[i];
    if (inStr) {
      out += ch;
      if (ch === '\\' && i + 1 < raw.length) out += raw[++i];
      else if (ch === inStr) inStr = null;
      i++;
      continue;
    }
    const literal = /^'([^'"\\]*)'/.exec(raw.slice(i));
    if (literal) { out += `"${literal[1]}"`; i += literal[0].length; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; out += ch; i++; continue; }
    if (/[a-zA-Z_$]/.test(ch)) {
      const start = i;
      while (i < raw.length && /[a-zA-Z0-9_$]/.test(raw[i])) i++;
      const w = raw.slice(start, i);
      let look = i;
      while (look < raw.length && raw[look] === ' ') look++;
      const isProp = raw[look] === ':' || (raw[look] === '?' && raw[look + 1] === ':');
      out += !isProp && map[w] ? map[w] : w;
      continue;
    }
    out += ch;
    i++;
  }
  return out
    .split(/("(?:[^"\\]|\\.)*")/)
    .map((part, k) => (k % 2 ? part : part.replace(/\s+/g, ' ').replace(/ ?([:,;|&={}<>()?[\]]) ?/g, '$1').replace(/;/g, ',').replace(/,}/g, '}')))
    .join('')
    .replace(/^\|/, '')
    .replace(/\b(?:React\.)?(?:Form|Change|Mouse|Keyboard|Focus|Synthetic)Event<[^>]*>+|\bReact\.\w*Event\b/g, 'any')
    .replace(/=>/g, '=>')
    .trim();
}

export function inferKindFromTypeOrInit(tsType: string | undefined, init: string): 'val' | 'bool' {
  const t = (tsType ?? '').trim();
  if (t === 'boolean' || t === 'bool') return 'bool';
  const v = init.trim();
  if (v === 'true' || v === 'false') return 'bool';
  return 'val';
}

export function normalizeInitForKind(init: string, kind: 'val' | 'bool'): string {
  const v = init.trim();
  if (kind === 'bool') {
    if (v === 'true') return '1';
    if (v === 'false') return '0';
  }
  return v;
}

/**
 * Converts standard CSS (including `:root[data-theme="..."]` and `@media (min/max-width|height)`)
 * into MTRX `@0/@1` themes, `@w`/`@h` responsive blocks, and compact `css{ ... }`.
 */
export function convertCssToMtrx(rawCss: string): {
  themes: string[];
  responsiveBlocks: string[];
  cssBlock: string | null;
} {
  const themes: string[] = [];
  const responsiveBlocks: string[] = [];
  let remaining = rawCss.replace(/\/\*[\s\S]*?\*\//g, '').trim();

  // Extract :root[data-theme="0|1"] { --k: v; ... } -> @0{k:v,...}
  remaining = remaining.replace(
    /:root\[data-theme=["'](\d+)["']\]\s*\{([^}]*)\}/g,
    (_, id: string, body: string) => {
      const pairs = body
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((decl) => {
          const idx = decl.indexOf(':');
          if (idx === -1) return null;
          const k = decl.slice(0, idx).trim().replace(/^--/, '');
          const v = decl.slice(idx + 1).trim().replace(/^#([0-9a-f])\1([0-9a-f])\2([0-9a-f])\3$/i, '#$1$2$3');
          return k && v ? `${k}:${v}` : null;
        })
        .filter(Boolean);
      if (pairs.length > 0) {
        themes.push(`@${id}{${pairs.join(',')}}`);
        return '';
      }
      return _;
    }
  );

  // Extract @media (min/max-width|height: Npx) { ... } -> @w>=N{...} / @h<=N{...}
  let outCss = '';
  let i = 0;
  while (i < remaining.length) {
    if (remaining.slice(i, i + 6) === '@media') {
      const openBrace = remaining.indexOf('{', i);
      if (openBrace !== -1) {
        const condRaw = remaining.slice(i + 6, openBrace).trim();
        const block = extractBalancedBrace(remaining, openBrace);
        const shorthand = mediaCondToMtrx(condRaw);
        if (shorthand) {
          const compactBody = compactCss(block.content);
          if (compactBody) responsiveBlocks.push(`@${shorthand}{${compactBody}}`);
          i = block.endIndex;
          continue;
        }
      }
    }
    outCss += remaining[i++];
  }

  const compact = compactCss(outCss);
  return {
    themes,
    responsiveBlocks,
    cssBlock: compact ? `css{${compact}}` : null,
  };
}

function extractBalancedBrace(src: string, openIdx: number): { content: string; endIndex: number } {
  let depth = 0;
  let i = openIdx;
  while (i < src.length) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return { content: src.slice(openIdx + 1, i), endIndex: i + 1 };
    }
    i++;
  }
  return { content: src.slice(openIdx + 1), endIndex: src.length };
}

function mediaCondToMtrx(condRaw: string): string | null {
  const parts = condRaw.split(/\band\b/i).map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  const out: string[] = [];
  for (const part of parts) {
    const m = /^\(\s*(min|max)-(width|height)\s*:\s*(\d+(?:\.\d+)?)px\s*\)$/i.exec(part);
    if (!m) return null;
    const bound = m[1].toLowerCase();
    const axis = m[2].toLowerCase() === 'height' ? 'h' : 'w';
    const num = m[3];
    out.push(`${axis}${bound === 'min' ? '>=' : '<='}${num}`);
  }
  return out.join('&');
}

function compactCss(css: string): string {
  return css
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}:;,>+])\s*/g, '$1')
    .replace(/;}/g, '}')
    .replace(/var\(--([a-zA-Z][\w-]*)\)/g, '$$$1')
    .trim();
}
