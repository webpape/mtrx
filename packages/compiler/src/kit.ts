/**
 * Opt-in building blocks: each rule or helper reaches the output only when the source uses it, so an app
 * spends one word (`.pill`, `.av`, `hue(x)`) where it used to carry its own CSS and functions.
 */
const CLASSES: Record<string, string> = {
  nowrap: '.mtrx-g.nowrap{flex-direction:row;align-items:center;gap:14px}',
  grow: '.grow{flex:1 1 0;min-width:0}',
  push: '.push{margin-left:auto}',
  // `!.pill"…"` is the rounded button, not a tag
  pill: `.pill:where(:not(.mtrx-btn)){--k:var(--muted);display:inline-flex;align-items:center;gap:6px;padding:4px 11px;border-radius:999px;font-size:.76rem;font-weight:700;white-space:nowrap;background:color-mix(in srgb,var(--k) 16%,transparent);color:color-mix(in srgb,var(--k) 78%,var(--fg))}
.pill.ok{--k:var(--ok)}.pill.warn{--k:var(--warn)}.pill.err{--k:var(--err)}.pill.acc{--k:var(--acc)}
:is(.pill.ok,.pill.warn,.pill.err):where(:not(.mtrx-btn))::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--k)}`,
  av: '.av{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;flex-shrink:0;font-size:.82rem;font-weight:800;background:color-mix(in srgb,oklch(.65 .16 var(--h,260)) 24%,var(--c));color:color-mix(in srgb,oklch(.65 .16 var(--h,260)) 55%,var(--fg))}',
  kv: '.kv{display:flex;flex-direction:row;justify-content:space-between;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--border);font-size:.92rem}.kv:last-child{border-bottom:0}.kv>:first-child{color:var(--muted)}',
  two: '.two{display:flex;flex-direction:column;gap:2px;min-width:0}.two>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.two>:first-child{font-weight:600}.two>:last-child:not(:first-child){font-size:.82rem;color:var(--muted)}',
  num: '.num{font-variant-numeric:tabular-nums;font-weight:700;white-space:nowrap}',
};

const TABLE_CSS = `
.mtrx-tbl{overflow-x:auto;border:1px solid var(--border);border-radius:var(--radius);background:var(--c)}
.mtrx-tbl table{width:100%;border-collapse:collapse;font-size:.92rem}
.mtrx-tbl :is(th,td){padding:13px 16px;text-align:left;border-bottom:1px solid var(--border)}
.mtrx-tbl tbody tr:last-child td{border-bottom:0}
.mtrx-tbl th{font-size:.76rem;font-weight:700;color:var(--muted);white-space:nowrap;background:color-mix(in srgb,var(--fg) 4%,transparent)}
.mtrx-tbl th button{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:6px}
.mtrx-tbl th button:hover{color:var(--fg)}
.mtrx-tbl th button:focus-visible{outline:2px solid var(--acc);outline-offset:4px;border-radius:4px}
.mtrx-tbl th button::after{content:"";width:0;height:0;border:4px solid transparent;border-bottom-color:currentColor;translate:0 -2px;opacity:0}
.mtrx-tbl th button:hover::after{opacity:.4}
.mtrx-tbl th[aria-sort] button::after{opacity:1}
.mtrx-tbl th[aria-sort=descending] button::after{rotate:180deg;translate:0 2px}
.mtrx-tbl tr.go{cursor:pointer}
.mtrx-tbl tr.go:hover,.mtrx-tbl tr.on{background:color-mix(in srgb,var(--acc) 8%,transparent)}
.mtrx-tbl .nowrap{display:flex;align-items:center;gap:11px}
.mtrx-tbl .mtrx-empty{border:0}
@media (max-width:640px){
  .mtrx-tbl thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  .mtrx-tbl :is(table,tbody,tr,td){display:block}
  .mtrx-tbl tr{padding:8px 0;border-bottom:1px solid var(--border)}
  .mtrx-tbl tbody tr:last-child{border-bottom:0}
  .mtrx-tbl td{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:6px 16px;border:0}
  .mtrx-tbl td[data-l]:not([data-l=""])::before{content:attr(data-l);flex-shrink:0;font-size:.82rem;color:var(--muted)}
  .mtrx-tbl td[colspan]{display:block}
}`;

const PAGER_CSS = `
.mtrx-pager{display:flex;align-items:center;justify-content:flex-end;gap:8px;font-size:.88rem;color:var(--muted);font-variant-numeric:tabular-nums}
.mtrx-pager span{margin-right:auto}
.mtrx-pager button{width:40px;height:40px;border:1px solid var(--border);border-radius:12px;background:var(--c);color:var(--fg);font:inherit;font-size:1.2rem;line-height:1;cursor:pointer}
.mtrx-pager button:disabled{opacity:.4;cursor:default}`;

/** `source`: every class list, template and expression of the program, as text. */
export function kitCss(source: string): string {
  const used = Object.entries(CLASSES)
    .filter(([name]) => new RegExp(`(?<![\\w-])${name}(?![\\w-])`).test(source))
    .map(([, css]) => css);
  if (source.includes('"columns"')) used.push(TABLE_CSS);
  if (source.includes('"PageOp"')) used.push(PAGER_CSS);
  return used.join('\n');
}

interface Helper {
  js: string;
  ts: string;
}

export const HELPERS: Record<string, Helper> = {
  ini: {
    js: 'const ini = (s) => { const p = String(s || "?").trim().split(/\\s+/); return (p[1] ? p[0][0] + p[p.length - 1][0] : p[0].slice(0, 2)).toUpperCase(); };',
    ts: 'declare function ini(name: string): string;',
  },
  hue: {
    js: 'const hue = (s) => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return "--h:" + h; };',
    ts: 'declare function hue(text: string): string;',
  },
  up: {
    js: 'const up = (a, id, p) => { const ids = [].concat(id); return a.map((x) => ids.includes(x.id) ? { ...x, ...(typeof p === "function" ? p(x) : p) } : x); };',
    ts: 'declare function up<T extends { id: unknown }>(arr: readonly T[], id: unknown, patch: Partial<T> | ((x: T) => Partial<T>)): T[];',
  },
  tog: {
    js: 'const tog = (a, x) => a.includes(x) ? a.filter((y) => y !== x) : [...a, x];',
    ts: 'declare function tog<T>(arr: readonly T[], x: T): T[];',
  },
  wait: {
    js: 'const wait = (ms) => new Promise((r) => setTimeout(r, ms));',
    ts: 'declare function wait(ms: number): Promise<void>;',
  },
  csv: {
    js: `const csv = (name, rows) => { if (!rows.length || !URL.createObjectURL) return; const k = Object.keys(rows[0]), q = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"', a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\\ufeff" + [k, ...rows.map((r) => k.map((c) => r[c]))].map((l) => l.map(q).join(",")).join("\\n")], { type: "text/csv" })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 500); };`,
    ts: 'declare function csv(file: string, rows: readonly object[]): void;',
  },
};

/** Helpers called by the program and not redefined by it. */
export function usedHelpers(source: string, defined: Iterable<string>): Helper[] {
  const own = new Set(defined);
  return Object.entries(HELPERS)
    .filter(([name]) => !own.has(name) && new RegExp(`(?<![\\w$.])${name}\\(`).test(source))
    .map(([, h]) => h);
}
