import ts from 'typescript';
import {
  collectIconNames,
  M3_SHAPES,
  generateM3ExpressiveCss,
  getM3ExpressiveRuntimeJs,
  parseIconLabel,
  pickIcons,
} from '@mtrx/m3-expressive';
import {
  ActionBtnNode,
  ChipsNode,
  ComponentCallNode,
  ConditionalNode,
  EmmetElement,
  HtmlBlockNode,
  InputNode,
  LayoutZone,
  LogoNode,
  M3Node,
  NavLinkNode,
  NodeExpr,
  PipelineNode,
  Program,
  ProgressNode,
  ReactiveTextNode,
  SliderNode,
  SwitchNode,
  TextNode,
  ToggleThemeNode,
} from './tokens.js';
import { kitCss } from './kit.js';
import { parseSimpleHtml, SimpleHtmlNode, splitReactiveCurly } from './html.js';
import { interpolationExpr } from './interpolate.js';
import {
  SignalInfo,
  TypeCheckResult,
  expandTabularData,
  rewriteSignalExpr,
  signalKey,
  signalVarName,
  signalVarNameFromParts,
} from './typechecker.js';

export interface CodegenOptions {
  title?: string;
  mode?: 'spa' | 'pwa' | 'ssg' | 'ssr';
  devHmr?: boolean;
  hmrEndpoint?: string;
  themeColor?: string;
  minify?: boolean;
  embedStyles?: boolean;
  manifestPath?: string;
  swPath?: string;
  prerenderHtml?: string;
}

export interface CodegenOutput {
  js: string;
  css: string;
  html: string;
  dts: string;
  serverApiJs: string | null;
  usedM3Tags: string[];
}

const M3_SHORT_TAG_MAP: Record<string, string> = {
  btn: 'm3-button',
  ibtn: 'm3-icon-button',
  group: 'm3-button-group',
  split: 'm3-split-button',
  fab: 'm3-fab',
  fabm: 'm3-fab-menu',
  load: 'm3-loading-indicator',
  prog: 'm3-progress',
  card: 'm3-card',
  toolbar: 'm3-floating-toolbar',
  topbar: 'm3-top-app-bar',
  navbar: 'm3-nav-bar',
  rail: 'm3-nav-rail',
  drawer: 'm3-nav-drawer',
  tabs: 'm3-tabs',
  tf: 'm3-text-field',
  search: 'm3-search-bar',
  sw: 'm3-switch',
  cb: 'm3-checkbox',
  radio: 'm3-radio',
  slider: 'm3-slider',
  chip: 'm3-chip',
  sel: 'm3-select',
  date: 'm3-date-picker',
  time: 'm3-time-picker',
  carousel: 'm3-carousel',
  list: 'm3-list',
  li: 'm3-list-item',
  div: 'm3-divider',
  badge: 'm3-badge',
  banner: 'm3-banner',
  tip: 'm3-tooltip',
  snack: 'm3-snackbar',
  menu: 'm3-menu',
  dlg: 'm3-dialog',
  sheet: 'm3-bottom-sheet',
  side: 'm3-side-sheet',
};

export class MtrxCodegen {
  private readonly program: Program;
  private readonly tc: TypeCheckResult;
  private readonly opts: CodegenOptions;
  private uid = 0;
  /** Parameters of the component being emitted: passed as functions, so that a call stays reactive. */
  private params = new Set<string>();
  private readonly usedIcons: Set<string>;
  private readonly usesSort: boolean;
  private readonly kitCss: string;

  constructor(program: Program, tc: TypeCheckResult, opts: CodegenOptions = {}) {
    this.program = program;
    this.tc = tc;
    this.opts = opts;
    // Icons can be referenced from labels, templates, or plain data strings: scan the whole program
    const json = JSON.stringify(program, (_k, val) => (val instanceof Map ? Array.from(val.values()) : val));
    this.usedIcons = collectIconNames(json);
    this.usesSort = json.includes('"SortOp"') || json.includes('"columns"');
    this.kitCss = kitCss(json);
  }

  private rw(expr: string): string {
    const js = stripTypeSyntax(
      rewriteSignalExpr(expandTabularData(expr, this.program.types), this.tc.knownSignalKeys)
    );
    return this.params.size ? callParams(js, this.params) : js;
  }

  public generate(): CodegenOutput {
    const usedM3Tags = this.collectUsedM3Tags();
    const css = this.generateCss(usedM3Tags);
    const js = this.generateModuleJs(css, usedM3Tags);
    const html = this.generateStandaloneHtml(css, js);
    const serverApiJs = this.generateServerApiModule();
    return {
      js,
      css,
      html,
      dts: this.tc.dtsOutput,
      serverApiJs,
      usedM3Tags: Array.from(usedM3Tags),
    };
  }

  private collectUsedM3Tags(): Set<string> {
    const m3eUse = this.program.uses.find((u) => u.lib === 'm3e' || u.lib === 'm3');
    if (!m3eUse || m3eUse.options.all === 'true') return new Set();
    const used = new Set<string>();
    const scanText = (txt: string) => {
      const matches = txt.matchAll(/<(m3-[a-z-]+)\b/gi);
      for (const m of matches) used.add(m[1].toLowerCase());
    };
    const walkNodes = (nodes: NodeExpr[]) => {
      for (const n of nodes) {
        if (n.type === 'HtmlBlockNode') scanText(n.html);
        else if (n.type === 'M3Node') {
          const tag = M3_SHORT_TAG_MAP[n.comp];
          if (tag) used.add(tag);
          walkNodes(n.children);
        } else if (n.type === 'LayoutZone') walkNodes(n.children);
        else if (n.type === 'ConditionalNode') {
          walkNodes(n.children);
          if (n.otherwise) walkNodes(n.otherwise);
        } else if (n.type === 'PipelineNode' && n.branch.inline) walkEmmet(n.branch.inline);
      }
    };
    const walkEmmet = (el: EmmetElement) => {
      if (el.tag.startsWith('m3-')) used.add(el.tag);
      for (const c of el.children) walkEmmet(c);
    };
    walkNodes(this.program.zones);
    for (const cmp of this.program.components.values()) walkNodes(cmp.body);
    for (const tpl of this.program.templates.values()) walkEmmet(tpl.root);
    return used;
  }

  private generateServerApiModule(): string | null {
    if (this.tc.transpiledApiRoutes.length === 0) return null;
    const lines: string[] = [
      '// Auto-generated MTRX v3.0 Full-Stack Server API Module (Never bundled into client JS)',
    ];
    // Include only server-safe TS/JS top-level data/helpers for API handlers
    // (exclude client-only reactive blocks referencing eff(), signals, toast, nav, setM3Seed)
    const isClientOnlyBlock = (code: string) =>
      /\b(eff|batch|toast|nav|setM3Seed|valid|validAll|err)\s*\(|\b_(?:s|b|route|vw|vh|bp)\w*\.(?:get|set)\s*\(/.test(code);
    for (const blk of this.tc.transpiledTsBlocks) {
      if (!isClientOnlyBlock(blk)) lines.push(blk);
    }
    lines.push('export const routes = [');
    for (const r of this.tc.transpiledApiRoutes) {
      lines.push(`  { method: ${JSON.stringify(r.method)}, path: ${JSON.stringify(r.path)}, handler: (() => { ${r.handlerJs}\nreturn handler; })() },`);
    }
    lines.push('];');
    lines.push(`
export async function handleApiRequest(req) {
  for (const r of routes) {
    if (r.method !== req.method) continue;
    const params = matchRoutePath(r.path, req.path);
    if (params) {
      const data = await r.handler({ ...req, params });
      return { matched: true, status: 200, data };
    }
  }
  return { matched: false, status: 404, data: null };
}
function matchRoutePath(pattern, actual) {
  const pSegs = pattern.split("/").filter(Boolean);
  const aSegs = actual.split("/").filter(Boolean);
  if (pSegs.length !== aSegs.length) return null;
  const params = {};
  for (let i = 0; i < pSegs.length; i++) {
    if (pSegs[i].startsWith(":")) params[pSegs[i].slice(1)] = decodeURIComponent(aSegs[i]);
    else if (pSegs[i] !== aSegs[i]) return null;
  }
  return params;
}
`);
    return lines.join('\n');
  }

  private nextId(prefix = '_e'): string {
    return `${prefix}${this.uid++}`;
  }

  // ==========================================================================
  // CSS Generation (Themes, Grid Layout, Mobile Shell, Drawer, Bottom Sheet)
  // ==========================================================================

  private generateCss(usedM3Tags: Set<string>): string {
    const hasAside = this.program.zones.some((z) => z.tag === 'A');
    const hasBottomNav = this.program.zones.some((z) => z.tag === 'N');
    const hasViews = this.program.zones.some((z) => z.tag === 'V');

    const themeBlocks: string[] = [];
    for (const theme of this.program.themes) {
      const vars = Object.entries(theme.props)
        .map(([k, v]) => `--${k}:${v}`)
        .join(';');
      const scheme = theme.id === 1 ? 'color-scheme:dark;' : theme.id === 0 ? 'color-scheme:light;' : '';
      themeBlocks.push(`:root[data-theme="${theme.id}"]{${scheme}${vars}}`);
    }

    // Default fallback variables if a theme omitted some tokens
    const defaultVars = `
:root{
  color-scheme:light dark;
  --bg:#f8fafc;--fg:#0f172a;--c:#ffffff;--muted:#64748b;--border:rgba(148,163,184,0.22);
  --acc:#6366f1;--acc-fg:#ffffff;--ok:#10b981;--err:#ef4444;--warn:#f59e0b;
  --radius:16px;--shadow:0 8px 28px rgba(2,6,23,0.10);--ease:cubic-bezier(.22,1,.36,1);
  --font:"Inter",-apple-system,BlinkMacSystemFont,"SF Pro Text",system-ui,sans-serif;--font-brand:"Plus Jakarta Sans",var(--font);
  --safe-b:env(safe-area-inset-bottom,0px);--safe-t:env(safe-area-inset-top,0px);
}
:root:has(>head>meta[name="color-scheme"][content="dark"]){color-scheme:dark}
:root:has(>head>meta[name="color-scheme"][content="light"]){color-scheme:light}
${themeBlocks.join('\n')}
*,*::before,*::after{box-sizing:border-box}
html,body{margin:0;padding:0;min-height:100dvh;font-family:var(--font);background:var(--bg);color:var(--fg);-webkit-font-smoothing:antialiased;overscroll-behavior-y:none}
button,input,select,textarea{font-family:inherit}
:where(button,a,input,select,textarea,[tabindex]):focus-visible{outline:2px solid var(--acc);outline-offset:2px}
::selection{background:color-mix(in srgb,var(--acc) 30%,transparent)}
.mtrx-ico,.mtrx-nav-ico{display:inline-grid;place-items:center;flex-shrink:0;line-height:1}
.mtrx-ico svg,.mtrx-nav-ico svg{display:block}
.mtrx-app{
  min-height:100dvh;display:grid;
  grid-template-areas:${hasAside ? '"h h" "a m" "f f"' : '"h" "m" "f"'};
  grid-template-columns:${hasAside ? '260px minmax(0,1fr)' : 'minmax(0,1fr)'};
  grid-template-rows:auto 1fr auto;
  ${hasBottomNav ? 'padding-bottom:calc(74px + var(--safe-b));' : ''}
  ${hasViews ? 'max-width:520px;margin:0 auto;position:relative;box-shadow:var(--shadow);background:var(--bg);' : ''}
}
header.mtrx-h{
  grid-area:h;position:sticky;top:0;z-index:20;
  display:flex;align-items:center;gap:10px;padding:calc(12px + var(--safe-t)) 16px 12px;
  background:color-mix(in srgb,var(--c) 84%,transparent);
  backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);
  border-bottom:1px solid var(--border);
}
main.mtrx-m,.mtrx-views{grid-area:m;padding:16px;display:flex;flex-direction:column;gap:14px;min-width:0}
${hasViews || hasAside ? '' : `main.mtrx-m{width:100%;max-width:960px;margin-inline:auto}
header.mtrx-h{padding-inline:max(16px,calc((100% - 928px) / 2))}`}
aside.mtrx-a{grid-area:a;padding:16px;border-right:1px solid var(--border);background:var(--c)}
footer.mtrx-f{grid-area:f;padding:12px 16px;font-size:12px;color:var(--muted);text-align:center;border-top:1px solid var(--border)}
.mtrx-logo{font-family:var(--font-brand);font-weight:800;letter-spacing:-0.02em;font-size:1.12rem;margin-right:auto;display:inline-flex;align-items:center;gap:8px;white-space:nowrap}
.mtrx-logo .mtrx-ico{color:var(--acc)}
.mtrx-view{display:none;flex-direction:column;gap:14px;animation:mtrxFade .18s ease}
.mtrx-view[data-active="true"]{display:flex}
@keyframes mtrxFade{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}

/* Inputs, Buttons, Switches, Chips, Sliders, Progress */
.mtrx-input{
  width:100%;min-width:0;flex:none;min-height:46px;padding:11px 14px;border-radius:14px;
  border:1px solid var(--border);background-color:var(--c);color:var(--fg);font:inherit;font-size:1rem;
  outline:none;transition:border-color .15s,box-shadow .15s;
}
.mtrx-input::placeholder{color:var(--muted);opacity:1}
.mtrx-input[type="search"]{padding-left:42px;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='18' height='18' viewBox='0 0 24 24' fill='none' stroke='%238a94a6' stroke-width='2.2' stroke-linecap='round'%3E%3Ccircle cx='11' cy='11' r='7'/%3E%3Cpath d='m20 20-4-4'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:14px center}
.mtrx-g.row>.mtrx-input,.mtrx-g.row>.mtrx-field,.mtrx-g.between>.mtrx-input{flex:1 1 170px;width:auto}
header.mtrx-h>.mtrx-input{flex:1 1 0;width:auto;min-height:40px;padding-block:8px}
.mtrx-input:focus{border-color:var(--acc);box-shadow:0 0 0 3px color-mix(in srgb,var(--acc) 22%,transparent)}
.mtrx-input[aria-invalid="true"]{border-color:var(--err);box-shadow:0 0 0 2px color-mix(in srgb,var(--err) 20%,transparent)}
.mtrx-field{display:flex;flex-direction:column;gap:5px;flex:none;min-width:0}
.mtrx-field-err:empty{display:none}
.mtrx-field-err{font-size:0.78rem;color:var(--err);font-weight:600;min-height:0}
.mtrx-btn{
  appearance:none;border:1px solid var(--border);background:var(--c);color:var(--fg);
  padding:10px 16px;border-radius:14px;font:inherit;font-weight:600;font-size:0.92rem;white-space:nowrap;
  cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:8px;
  transition:transform .16s var(--ease),background-color .15s,border-color .15s,filter .15s;touch-action:manipulation;min-height:44px;
}
@media(hover:hover){
  .mtrx-btn:hover{background:color-mix(in srgb,var(--fg) 7%,var(--c))}
  .mtrx-btn.primary:hover,.mtrx-btn.fab:hover{background:var(--acc);filter:brightness(1.07)}
  .mtrx-btn.danger:hover{background:color-mix(in srgb,var(--err) 22%,transparent)}
  .tx:hover,.item-card:hover{border-color:color-mix(in srgb,var(--acc) 45%,var(--border))}
}
.mtrx-btn:active{transform:scale(0.96)}
.mtrx-btn.primary{background:var(--acc);color:var(--acc-fg);border-color:transparent}
.mtrx-btn.danger{background:color-mix(in srgb,var(--err) 14%,transparent);color:var(--err);border-color:color-mix(in srgb,var(--err) 35%,transparent)}
.mtrx-btn.ghost{background:transparent;border-color:transparent;padding:8px 10px}
.mtrx-btn.icon{width:44px;height:44px;padding:0;border-radius:14px;font-size:1.1rem;flex-shrink:0}
.mtrx-btn.icon .mtrx-lbl,.mtrx-btn.fab .mtrx-lbl{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.mtrx-btn.icon .mtrx-ico svg{width:20px;height:20px}
.mtrx-btn.fab .mtrx-ico svg{width:26px;height:26px}
.mtrx-btn.mtrx-theme{font-size:0!important}
.mtrx-theme::before{content:"";width:19px;height:19px;border-radius:50%;border:2px solid currentColor;background:linear-gradient(90deg,transparent 50%,currentColor 50%);transition:transform .4s var(--ease)}
:root[data-theme="0"] .mtrx-theme::before{transform:rotate(180deg)}
.mtrx-btn.pill{border-radius:999px;padding:8px 16px;font-size:0.88rem}
.mtrx-btn.block{width:100%}
.mtrx-btn.fab{
  position:fixed;right:max(18px,calc(50% - 242px));bottom:calc(86px + var(--safe-b));z-index:35;
  width:56px;height:56px;border-radius:18px;font-size:1.55rem;padding:0;
  background:var(--acc);color:var(--acc-fg);border:none;box-shadow:0 6px 18px rgba(2,6,23,0.28);
}

/* Groups & Utility Cards */
.mtrx-g{display:flex;flex-direction:column;gap:10px}
.mtrx-g.mtrx-contents{display:contents}
.mtrx-g.row{flex-direction:row;align-items:center;flex-wrap:wrap}
.mtrx-g.between{flex-direction:row;align-items:center;justify-content:space-between}
.mtrx-g.grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
:is(.mtrx-g.row,.mtrx-g.between,.mtrx-g.grid2)>.mtrx-list{display:contents}
.mtrx-app:has(.mtrx-btn.fab) .mtrx-views{padding-bottom:88px}
.mtrx-g.card,.card{
  background:var(--c);border:1px solid var(--border);border-radius:var(--radius);
  padding:14px 16px;box-shadow:0 2px 10px rgba(2,6,23,0.04);
}
.mtrx-g.hero{
  background:var(--hero,var(--acc));color:var(--hero-fg,var(--acc-fg));border-radius:24px;padding:22px;border:none;
}
.mtrx-g.hero .muted{color:color-mix(in srgb,currentColor 78%,transparent)}
.mtrx-g.hero .badge{background:color-mix(in srgb,currentColor 14%,transparent);color:inherit}
.mtrx-g.kpi{background:var(--c);border:1px solid var(--border);border-radius:var(--radius);padding:14px 16px;gap:4px}
/* Layout helpers: [G.split] two columns on desktop, [G.tiles] fluid card grid, [G.inset] one card with divided rows */
.mtrx-g.split{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;align-items:start}
.mtrx-g.split>.mtrx-g{gap:14px;min-width:0}
.mtrx-g.tiles>.mtrx-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(290px,100%),1fr));gap:12px}
.mtrx-g.inset{gap:0;background:var(--c);border:1px solid var(--border);border-radius:var(--radius);overflow:hidden}
.mtrx-g.inset>.mtrx-list{gap:0}
.mtrx-g.inset>:where(.mtrx-switch,.mtrx-progress,.mtrx-slider),.mtrx-g.inset>.mtrx-list>:where(.tx,.item-card){border:0;border-radius:0;background:none}
.mtrx-g.inset>:not(:last-child),.mtrx-g.inset>.mtrx-list>:not(:last-child){border-bottom:1px solid var(--border)}
.title{font-family:var(--font-brand);font-weight:700;font-size:1.15rem;letter-spacing:-0.015em}
.section-title{font-family:var(--font-brand);font-weight:700;font-size:1rem;letter-spacing:-0.01em;margin-top:8px}
.hero-val{font-family:var(--font-brand);font-size:clamp(2rem,9vw,2.6rem);font-weight:800;letter-spacing:-0.035em;line-height:1.1;font-variant-numeric:tabular-nums}
.kpi-val{font-family:var(--font-brand);font-size:1.3rem;font-weight:800;letter-spacing:-0.02em;font-variant-numeric:tabular-nums}
.muted{color:var(--muted);font-size:0.85rem}
.pos{color:var(--ok);font-weight:700}
.neg{color:var(--fg);font-weight:700}
.badge{display:inline-flex;align-items:center;gap:5px;white-space:nowrap;padding:4px 10px;border-radius:999px;font-size:0.75rem;font-weight:700;background:color-mix(in srgb,var(--acc) 15%,transparent);color:var(--acc)}

/* Switch */
.mtrx-switch{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px;background:var(--c);border:1px solid var(--border);border-radius:var(--radius);cursor:pointer;user-select:none}
.mtrx-switch input{appearance:none;width:46px;height:26px;border-radius:999px;background:var(--border);position:relative;cursor:pointer;transition:background .18s;flex-shrink:0;margin:0}
.mtrx-switch input::after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 2px 5px rgba(0,0,0,0.2);transition:transform .18s}
.mtrx-switch input:checked{background:var(--acc)}
.mtrx-switch input:checked::after{transform:translateX(20px)}

/* Chips / Segmented Control */
.mtrx-chips{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;padding:2px 0}
.mtrx-chips::-webkit-scrollbar{display:none}
.mtrx-chip{
  flex-shrink:0;border:1px solid var(--border);background:var(--c);color:var(--muted);
  min-height:38px;padding:7px 15px;border-radius:999px;font:inherit;font-size:0.88rem;font-weight:600;cursor:pointer;transition:background-color .15s,color .15s,border-color .15s;
}
.mtrx-chip[aria-pressed="true"]{background:var(--acc);color:var(--acc-fg);border-color:transparent}

/* Slider */
.mtrx-slider{display:flex;flex-direction:column;gap:8px;padding:14px 16px;background:var(--c);border:1px solid var(--border);border-radius:var(--radius)}
.mtrx-slider-head{display:flex;justify-content:space-between;align-items:center;font-size:0.9rem;font-weight:600}
.mtrx-slider input[type=range]{appearance:none;width:100%;height:28px;margin:0;background:none;cursor:pointer}
.mtrx-slider input[type=range]::-webkit-slider-runnable-track{height:8px;border-radius:999px;background:linear-gradient(90deg,var(--acc) var(--fill,0%),var(--border) var(--fill,0%))}
.mtrx-slider input[type=range]::-moz-range-track{height:8px;border-radius:999px;background:linear-gradient(90deg,var(--acc) var(--fill,0%),var(--border) var(--fill,0%))}
.mtrx-slider input[type=range]::-webkit-slider-thumb{appearance:none;width:22px;height:22px;margin-top:-7px;border-radius:50%;background:var(--c);border:6px solid var(--acc);box-shadow:0 2px 6px rgba(2,6,23,.25)}
.mtrx-slider input[type=range]::-moz-range-thumb{box-sizing:border-box;width:22px;height:22px;border-radius:50%;background:var(--c);border:6px solid var(--acc);box-shadow:0 2px 6px rgba(2,6,23,.25)}

/* Progress Bar */
.mtrx-progress{display:flex;flex-direction:column;gap:6px;padding:14px 16px;background:var(--c);border:1px solid var(--border);border-radius:var(--radius)}
.mtrx-progress-head{display:flex;justify-content:space-between;font-size:0.86rem;font-weight:600}
.mtrx-progress-track{height:8px;border-radius:999px;background:var(--border);overflow:hidden}
.mtrx-progress-fill{height:100%;border-radius:999px;background:var(--acc);transition:width .5s var(--ease)}
.mtrx-progress-fill.over{background:var(--err)}

/* Pipelines, Cards, Skeletons, Error */
.mtrx-list{display:flex;flex-direction:column;gap:10px}
.mtrx-skel{height:64px;border-radius:var(--radius);background:linear-gradient(90deg,var(--c) 25%,color-mix(in srgb,var(--fg) 8%,var(--c)) 50%,var(--c) 75%);background-size:200% 100%;animation:mtrxShimmer 1.2s infinite}
@keyframes mtrxShimmer{from{background-position:200% 0}to{background-position:-200% 0}}
.mtrx-empty{padding:32px 16px;text-align:center;color:var(--muted);font-size:0.95rem;border:1px dashed var(--border);border-radius:var(--radius)}
.mtrx-err{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px;border-radius:12px;border:1px solid color-mix(in srgb,var(--err) 40%,transparent);background:color-mix(in srgb,var(--err) 10%,transparent);color:var(--err);font-size:0.9rem}
.tx,.item-card{
  display:flex;align-items:center;justify-content:space-between;gap:12px;
  background:var(--c);border:1px solid var(--border);border-radius:var(--radius);padding:13px 15px;
  cursor:pointer;transition:transform .12s,border-color .15s;
}
.tx:active,.item-card:active{transform:scale(0.985)}
.tx h4,.item-card h3,.card h3{margin:0;font-size:1rem;font-weight:600;letter-spacing:-0.005em;line-height:1.35}
.tx small,.item-card p,.card p{display:block;margin:3px 0 0;font-size:0.85rem;line-height:1.4;color:var(--muted)}
.tx .mtrx-btn.danger{min-height:36px;width:36px;padding:0;border-radius:11px;background:transparent;border-color:transparent;color:var(--muted);flex-shrink:0}
.tx .mtrx-btn.danger:hover{background:color-mix(in srgb,var(--err) 14%,transparent);color:var(--err)}
.tx-left{display:flex;align-items:center;gap:11px;min-width:0}
.tx-ico{width:42px;height:42px;border-radius:13px;display:grid;place-items:center;background:color-mix(in srgb,var(--acc) 14%,transparent);font-size:1.1rem;flex-shrink:0}
.tx-amt{font-weight:700;font-size:1rem;white-space:nowrap;font-variant-numeric:tabular-nums}

/* Mobile Bottom Navigation Bar */
nav.mtrx-bottom-nav{
  position:fixed;bottom:0;left:50%;transform:translateX(-50%);width:100%;max-width:520px;z-index:30;
  display:flex;justify-content:space-around;align-items:center;
  padding:8px 8px calc(8px + var(--safe-b));
  background:color-mix(in srgb,var(--c) 88%,transparent);
  backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);
  border-top:1px solid var(--border);
}
.mtrx-nav-btn{
  flex:1;appearance:none;background:none;border:none;color:var(--muted);
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding:4px;border-radius:14px;
  font:inherit;font-size:0.76rem;font-weight:600;cursor:pointer;transition:color .15s;min-height:48px;
}
.mtrx-nav-ico{width:56px;height:30px;border-radius:999px;font-size:1.15rem;transition:background-color .2s var(--ease)}
.mtrx-nav-btn:hover{color:var(--fg)}
.mtrx-nav-btn[aria-current="page"]{color:var(--nav-fg,var(--acc))}
.mtrx-nav-btn[aria-current="page"] .mtrx-nav-ico,.mtrx-nav-btn[aria-current="page"]:not(:has(.mtrx-nav-ico)){background:color-mix(in srgb,var(--acc) 18%,transparent)}

/* Navigation Drawer (Native <dialog> + Scroll-Snap Swipe-to-Dismiss) */
dialog.mtrx-drawer{
  --drawer-width:min(20em,82dvw,100dvw - 32px);
  --drawer-backdrop:0;
  inset:0;width:auto;height:auto;max-width:none;max-height:none;
  margin:0;padding:0;background:transparent;border:0;overflow:visible;
}
dialog.mtrx-drawer::backdrop{background:#020617;opacity:calc(var(--drawer-backdrop) * 0.56);overflow:hidden;overscroll-behavior:contain}
.mtrx-drawer-scroller{
  position:relative;display:grid;grid-template-columns:var(--drawer-width) 100%;
  overflow-x:scroll;overscroll-behavior:none;scrollbar-width:none;scroll-snap-type:x mandatory;
}
.mtrx-drawer-scroller::-webkit-scrollbar{display:none}
@media(prefers-reduced-motion:no-preference){.mtrx-drawer-scroller{scroll-behavior:smooth}}
.mtrx-drawer-scroller::after{content:"";scroll-snap-align:end;scroll-initial-target:nearest}
.mtrx-drawer-sheet{
  display:flex;flex-direction:column;gap:12px;height:100svh;padding:calc(18px + var(--safe-t)) 16px calc(20px + var(--safe-b));
  background:var(--c);color:var(--fg);overflow-y:auto;scroll-snap-align:start;scrollbar-width:none;
  border-right:1px solid var(--border);box-shadow:8px 0 32px rgba(2,6,23,0.22);
}
.mtrx-drawer-head,.mtrx-sheet-head,.mtrx-modal-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:4px}
.mtrx-drawer-head h2,.mtrx-sheet-head h2,.mtrx-modal-head h2{margin:0;font-family:var(--font-brand);font-size:1.25rem;font-weight:800;letter-spacing:-0.02em}
.mtrx-drawer-sheet .mtrx-nav-btn{flex:none;flex-direction:row;justify-content:flex-start;padding:11px 14px;font-size:1rem;gap:12px}
.mtrx-drawer-sheet .mtrx-nav-ico{width:26px;background:none!important}
.mtrx-drawer-sheet .mtrx-nav-btn[aria-current="page"]{background:color-mix(in srgb,var(--acc) 16%,transparent)}
@supports(animation-timeline:scroll()){
  dialog.mtrx-drawer{timeline-scope:--mtrx-dfade;animation:mtrxDrawerFade linear both;animation-timeline:--mtrx-dfade}
  .mtrx-drawer-scroller{scroll-timeline:--mtrx-dfade x}
  @property --drawer-backdrop{syntax:"<number>";inherits:true;initial-value:0}
  @keyframes mtrxDrawerFade{0%{--drawer-backdrop:1}100%{--drawer-backdrop:0}}
}

/* Bottom Sheet (Native <dialog> anchored bottom + drag handle + swipe-to-dismiss) */
dialog.mtrx-sheet{
  inset:0;width:100%;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;
  background:transparent;border:0;overflow:hidden;
}
dialog.mtrx-sheet[open]{display:flex;flex-direction:column;justify-content:flex-end;align-items:center}
dialog.mtrx-sheet::backdrop{background:rgba(2,6,23,0.55);backdrop-filter:blur(3px);overflow:hidden;overscroll-behavior:contain}
.mtrx-sheet-panel{
  width:100%;max-width:520px;max-height:86dvh;overflow-y:auto;overscroll-behavior:contain;
  background:var(--c);color:var(--fg);border-radius:24px 24px 0 0;border-top:1px solid var(--border);
  padding:10px 18px calc(22px + var(--safe-b));display:flex;flex-direction:column;gap:12px;
  box-shadow:0 -12px 40px rgba(2,6,23,0.28);
  transition:transform .24s cubic-bezier(.22,1,.36,1);
  animation:mtrxSheetUp .24s cubic-bezier(.22,1,.36,1);
}
@keyframes mtrxSheetUp{from{transform:translateY(100%)}to{transform:translateY(0)}}
.mtrx-sheet-handle{width:42px;height:5px;border-radius:999px;background:var(--border);margin:2px auto 6px;cursor:grab;touch-action:none}

/* Modal Dialog (Native <dialog>) */
dialog.mtrx-modal{
  width:min(92vw,400px);border:1px solid var(--border);border-radius:20px;
  background:var(--c);color:var(--fg);padding:18px;box-shadow:0 24px 60px rgba(2,6,23,0.35);
  overscroll-behavior:contain;
}
dialog.mtrx-modal[open]{display:flex;flex-direction:column;gap:14px;animation:mtrxFade .16s ease}
dialog.mtrx-modal::backdrop{background:rgba(2,6,23,0.58);backdrop-filter:blur(4px);overflow:hidden;overscroll-behavior:contain}

/* Toast / Snackbar */
.mtrx-toast{
  position:fixed;left:50%;bottom:calc(88px + var(--safe-b));transform:translateX(-50%) translateY(16px);
  z-index:60;padding:11px 18px;border-radius:999px;background:var(--fg);color:var(--bg);
  font-size:0.9rem;font-weight:600;box-shadow:0 12px 30px rgba(2,6,23,0.3);
  opacity:0;pointer-events:none;transition:opacity .2s,transform .2s;max-width:90vw;text-align:center;
}
.mtrx-toast[data-show="true"]{opacity:1;transform:translateX(-50%) translateY(0);pointer-events:auto}

/* Responsive Width & Height Adaptations (Mobile Portrait, Short Landscape, Tablet & Desktop) */
.mtrx-g.auto-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:12px}
@media (min-width: 768px){
  ${hasViews ? '.mtrx-app{max-width:min(920px,94vw)}' : ''}
  .mtrx-views,main.mtrx-m{padding:20px 24px;gap:16px}
  nav.mtrx-bottom-nav{max-width:560px;bottom:14px;border-radius:24px;border:1px solid var(--border);box-shadow:var(--shadow);padding:6px 10px}
  dialog.mtrx-sheet[open]{justify-content:center}
  .mtrx-sheet-panel{border-radius:24px;border:1px solid var(--border);padding-bottom:22px}
  .mtrx-toast{bottom:calc(104px + var(--safe-b))}
  .mtrx-btn.fab{right:max(24px,calc(50% - 430px));bottom:24px}
}
@media (min-width: 1100px){
  ${hasViews ? '.mtrx-app{max-width:min(1240px,94vw)}' : ''}
  .mtrx-g.grid2{gap:14px}
  .mtrx-g.split{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:24px}
}
${hasViews && hasBottomNav && !hasAside ? `/* Desktop: the bottom bar becomes a side navigation rail (apps declaring their own [A] zone keep control) */
@media (min-width: 1024px){
  .mtrx-app{max-width:1280px;grid-template-areas:"n h" "n m" "n f";grid-template-columns:108px minmax(0,1fr);padding-bottom:0;box-shadow:none}
  nav.mtrx-bottom-nav{
    grid-area:n;position:sticky;top:0;bottom:auto;left:auto;transform:none;width:auto;max-width:none;height:100dvh;
    flex-direction:column;justify-content:flex-start;align-items:stretch;gap:10px;padding:84px 12px 20px;
    border:0;border-right:1px solid var(--border);border-radius:0;background:none;box-shadow:none;backdrop-filter:none;-webkit-backdrop-filter:none;
  }
  .mtrx-bottom-nav .mtrx-nav-btn{flex:none;font-size:0.8rem;min-height:56px}
  header.mtrx-h{padding-inline:28px;background:color-mix(in srgb,var(--bg) 84%,transparent);border-bottom-color:transparent}
  .mtrx-views{padding:8px 28px 40px}
  .mtrx-btn.fab{right:max(28px,calc(50% - 612px));bottom:28px}
  .mtrx-toast{bottom:32px}
}` : ''}
@media (prefers-reduced-motion: reduce){
  *,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}
}
@media (max-height: 580px){
  header.mtrx-h{padding:6px 14px;min-height:44px}
  .mtrx-views,main.mtrx-m{padding:10px 14px;gap:10px}
  .mtrx-g.hero{padding:12px 16px}
  .hero-val{font-size:1.5rem}
  ${hasViews && hasBottomNav && !hasAside ? '@media (max-width: 1023.98px){nav.mtrx-bottom-nav{padding:4px 8px calc(4px + var(--safe-b))}.mtrx-app{padding-bottom:calc(54px + var(--safe-b))}}' : 'nav.mtrx-bottom-nav{padding:4px 8px calc(4px + var(--safe-b))}'}
  .mtrx-nav-btn{padding:2px 4px;font-size:0.72rem;min-height:42px}
  .mtrx-nav-ico{height:24px}
  ${hasBottomNav && hasAside ? '.mtrx-app{padding-bottom:calc(54px + var(--safe-b))}' : ''}
  .mtrx-sheet-panel{max-height:92dvh;padding:8px 16px calc(14px + var(--safe-b))}
  .mtrx-btn.fab{width:46px;height:46px;bottom:calc(62px + var(--safe-b))}
}
`;

    // Append Material 3 Expressive tokens & components CSS when `use m3e` is declared (auto tree-shaken!)
    const m3eUse = this.program.uses.find((u) => u.lib === 'm3e' || u.lib === 'm3');
    const m3eCss = m3eUse
      ? generateM3ExpressiveCss(
          m3eUse.options.seed ?? '#6750a4',
          m3eUse.options.all === 'true' ? undefined : usedM3Tags
        )
      : '';

    // Append user-defined css{} blocks and responsive @w / @h / @c blocks
    const userCssParts: string[] = [];
    if (this.kitCss) userCssParts.push(this.kitCss);
    if (m3eCss) userCssParts.push(m3eCss);
    for (const blk of this.program.cssBlocks) {
      if (blk.mediaQuery) {
        userCssParts.push(`${blk.mediaQuery}{\n${expandCssVars(blk.css)}\n}`);
      } else {
        userCssParts.push(expandCssVars(blk.css));
      }
    }

    const fullCss = userCssParts.length > 0 ? `${defaultVars}\n${userCssParts.join('\n')}` : defaultVars;
    return this.opts.minify ? minifyCss(fullCss) : fullCss.trim();
  }

  // ==========================================================================
  // JavaScript Module Codegen (Zero Virtual DOM, ~350-byte Reactive Kernel)
  // ==========================================================================

  private generateModuleJs(css: string, usedM3Tags: Set<string>): string {
    const lines: string[] = [];

    lines.push('// Compiled by MTRX v3.0 — Zero Virtual DOM Fine-Grained Reactive Runtime');
    lines.push(`export const styles = ${this.opts.embedStyles === false ? '""' : JSON.stringify(css)};`);
    const m3eUse = this.program.uses.find((u) => u.lib === 'm3e' || u.lib === 'm3');
    if (m3eUse) {
      lines.push(getM3ExpressiveRuntimeJs(m3eUse.options.all === 'true' ? undefined : usedM3Tags, this.usedIcons));
      lines.push('registerM3Expressive();');
    }
    lines.push('');

    // Fine-grained reactive micro-kernel (PDF Section 5) + HMR state preservation
    lines.push('export function mount(target) {');
    lines.push('  const root = typeof target === "string" ? document.querySelector(target) : target;');
    lines.push('  if (!root) throw new Error("MTRX: mount target not found");');
    lines.push('  root.textContent = "";');
    lines.push('  const _cleanups = [];');
    lines.push('  const _hmrStore = (typeof window !== "undefined" && window.__MTRX_STATE__) ? window.__MTRX_STATE__ : null;');
    lines.push('');
    lines.push('  let active = null, _bDepth = 0;');
    lines.push('  const _pending = new Set();');
    lines.push('  const batch = (fn) => { _bDepth++; try { return fn(); } finally { if (--_bDepth === 0 && _pending.size) { const q = Array.from(_pending); _pending.clear(); q.forEach(f => f()); } } };');
    lines.push('  const sig = (v, key) => {');
    lines.push('    if (_hmrStore && key && Object.prototype.hasOwnProperty.call(_hmrStore, key)) v = _hmrStore[key];');
    lines.push('    const subs = new Set();');
    lines.push('    return {');
    lines.push('      get: () => (active && subs.add(active), v),');
    lines.push('      set: (nv) => { if (Object.is(v, nv)) return; v = nv; if (_hmrStore && key) _hmrStore[key] = nv; if (_bDepth > 0) subs.forEach(fn => _pending.add(fn)); else [...subs].forEach(fn => fn()); }');
    lines.push('    };');
    lines.push('  };');
    // Re-runs track again, so a signal first read in a later branch is subscribed to as well
    lines.push('  let _gate = null;');
    lines.push('  const eff = (fn) => { const g = _gate; const run = () => { if (g && !g(run)) return; const p = active, pg = _gate; active = run; _gate = g; try { fn(); } finally { active = p; _gate = pg; } }; run(); };');
    // A branch is built the first time its condition holds. While it is hidden its effects wait, so `?($user){"{$user.name}"}` is safe.
    lines.push('  const _when = (cond, wrap, build) => {');
    lines.push('    const outer = _gate, late = new Set(); let built = false, on = false;');
    lines.push('    const gate = (run) => { if (outer && !outer(run)) return false; const p = active; active = null; try { if (cond()) return true; } finally { active = p; } late.add(run); return false; };');
    lines.push('    eff(() => {');
    lines.push('      const v = Boolean(cond()), was = on; on = v; wrap.style.display = v ? "" : "none";');
    lines.push('      if (!v || was) return;');
    lines.push('      const p = active, pg = _gate; active = null; _gate = gate;');
    lines.push('      try { if (!built) { built = true; build(); } else { const q = [...late]; late.clear(); q.forEach((f) => f()); } } finally { active = p; _gate = pg; }');
    lines.push('    });');
    lines.push('  };');
    lines.push('  const _el = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };');
    lines.push('  const _elNs = (ns, tag) => document.createElementNS(ns, tag);');
    lines.push('  const _str = (v) => v == null ? "" : String(v);');
    if (this.usesSort) {
      lines.push('  const _by = (k, d) => (a, b) => { const x = k(a), y = k(b), r = typeof x === "string" ? x.localeCompare(String(y)) : x < y ? -1 : x > y ? 1 : 0; return d ? -r : r; };');
    }
    if (this.usedIcons.size > 0) {
      lines.push(`  const _IC = ${JSON.stringify(pickIcons(this.usedIcons))};`);
      lines.push('  const _ic = (e, name, txt, size = 18, pre = "mtrx-") => {');
      lines.push('    const w = _el("span", pre + "ico"), s = _elNs("http://www.w3.org/2000/svg", "svg");');
      lines.push('    for (const [k, v] of Object.entries({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) s.setAttribute(k, String(v));');
      lines.push('    for (const d of _IC[name]) { const p = _elNs("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", d); s.appendChild(p); }');
      lines.push('    w.appendChild(s); e.textContent = ""; e.appendChild(w);');
      lines.push('    if (txt) { const l = _el("span", pre + "lbl"); l.textContent = txt; e.appendChild(l); }');
      lines.push('  };');
      lines.push('  const _txt = (e, v) => {');
      lines.push('    const s = v == null ? "" : String(v), m = /^ic:([a-z]+)(?:\\s+|$)/.exec(s);');
      lines.push('    if (m && Object.hasOwn(_IC, m[1])) _ic(e, m[1], s.slice(m[0].length)); else e.textContent = s;');
      lines.push('  };');
    }
    lines.push('  const sum = (a, f) => a.reduce((s, x) => s + (f ? f(x) : Number(x)), 0);');
    lines.push('  const cnt = (a, f) => f ? a.filter(f).length : a.length;');
    lines.push('  const grp = (a, k, v) => a.reduce((m, x) => ((m[k(x)] = (m[k(x)] || 0) + v(x)), m), {});');
    lines.push('  const pct = (v, m) => Math.min(100, Math.round((v / Math.max(1, m)) * 100));');
    lines.push('  const rm = (a, id) => a.filter((x) => Array.isArray(id) ? !id.includes(x.id) : x.id !== id);');
    for (const h of this.tc.helpers) lines.push(`  ${h.js}`);
    lines.push('  const m$ = (n, cur = "$") => Number(n).toLocaleString((typeof document !== "undefined" && document.documentElement.lang) || undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "\\u00a0" + cur;');
    lines.push('  const f$ = (n) => (n > 0 ? "+" : "") + m$(n);');
    lines.push('  const has = (s, q) => !String(q || "").trim() || String(s || "").toLowerCase().includes(String(q).trim().toLowerCase());');
    lines.push('  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));');
    lines.push('');
    lines.push('  // Reactive viewport width ($vw), height ($vh) & breakpoint ($bp)');
    lines.push('  const _readVw = () => (typeof window !== "undefined" ? (window.visualViewport?.width || window.innerWidth || 390) : 390);');
    lines.push('  const _readVh = () => (typeof window !== "undefined" ? (window.visualViewport?.height || window.innerHeight || 844) : 844);');
    lines.push('  const _calcBp = (w) => w < 480 ? "xs" : w < 768 ? "sm" : w < 1024 ? "md" : w < 1280 ? "lg" : "xl";');
    lines.push('  const _vw = sig(Math.round(_readVw()));');
    lines.push('  const _vh = sig(Math.round(_readVh()));');
    lines.push('  const _bp = sig(_calcBp(_vw.get()));');
    lines.push('  if (typeof window !== "undefined") {');
    lines.push('    const _onResize = () => batch(() => { const w = Math.round(_readVw()), h = Math.round(_readVh()); _vw.set(w); _vh.set(h); _bp.set(_calcBp(w)); });');
    lines.push('    window.addEventListener("resize", _onResize);');
    lines.push('    window.visualViewport?.addEventListener("resize", _onResize);');
    lines.push('    _cleanups.push(() => { window.removeEventListener("resize", _onResize); window.visualViewport?.removeEventListener("resize", _onResize); });');
    lines.push('  }');
    lines.push('');

    // Inject styles if not already in document
    lines.push('  if (typeof document !== "undefined" && !document.getElementById("mtrx-styles")) {');
    lines.push('    const st = document.createElement("style");');
    lines.push('    st.id = "mtrx-styles";');
    lines.push('    st.textContent = styles;');
    lines.push('    document.head.appendChild(st);');
    lines.push('  }');
    lines.push('');

    // Deduplicated signals
    const nonComputed: SignalInfo[] = [];
    const computed: SignalInfo[] = [];
    for (const info of this.tc.signals.values()) {
      if (info.isComputed) computed.push(info);
      else nonComputed.push(info);
    }

    for (const info of nonComputed) {
      const initJs = this.rw(info.initializerJs);
      lines.push(`  const ${info.varName} = sig(${initJs}, ${JSON.stringify(info.key)});`);
    }
    for (const info of computed) {
      lines.push(`  const ${info.varName} = sig(undefined, ${JSON.stringify(info.key)});`);
    }

    // 1-Operator Reactive Persistence (@local, @idb, @url)
    for (const info of nonComputed) {
      if (!info.persist) continue;
      const storeKey = info.persist.key ?? `mtrx:${info.key}`;
      if (info.persist.target === 'local') {
        lines.push(`  try { const _saved = localStorage.getItem(${JSON.stringify(storeKey)}); if (_saved !== null) ${info.varName}.set(JSON.parse(_saved)); } catch {}`);
        lines.push(`  eff(() => { try { localStorage.setItem(${JSON.stringify(storeKey)}, JSON.stringify(${info.varName}.get())); } catch {} });`);
      } else if (info.persist.target === 'url') {
        const param = info.persist.key ?? info.key.replace(/^[$~]/, 's');
        lines.push(`  if (typeof location !== "undefined") {`);
        lines.push(`    const _usp = new URLSearchParams(location.search); const _uv = _usp.get(${JSON.stringify(param)});`);
        if (info.kind === 'bool') {
          lines.push(`    if (_uv !== null) ${info.varName}.set(_uv === "1" || _uv === "true");`);
        } else if (info.tsType === 'number') {
          lines.push(`    if (_uv !== null && !Number.isNaN(Number(_uv))) ${info.varName}.set(Number(_uv));`);
        } else {
          lines.push(`    if (_uv !== null) ${info.varName}.set(_uv);`);
        }
        lines.push(`    eff(() => { const _cur = ${info.varName}.get(); const _p = new URLSearchParams(location.search); if (_cur === "" || _cur === false || _cur == null) _p.delete(${JSON.stringify(param)}); else _p.set(${JSON.stringify(param)}, typeof _cur === "boolean" ? "1" : String(_cur)); const _qs = _p.toString(); const _next = location.pathname + (_qs ? "?" + _qs : "") + location.hash; if (typeof history !== "undefined" && history.replaceState) history.replaceState(null, "", _next); });`);
        lines.push(`  }`);
      } else if (info.persist.target === 'idb') {
        lines.push(`  if (typeof indexedDB !== "undefined") {`);
        lines.push(`    const _openIdb = () => new Promise((res, rej) => { const r = indexedDB.open("mtrx_idb", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });`);
        lines.push(`    _openIdb().then((db) => { const tx = db.transaction("kv", "readonly"); const g = tx.objectStore("kv").get(${JSON.stringify(storeKey)}); g.onsuccess = () => { if (g.result !== undefined) ${info.varName}.set(g.result); }; }).catch(() => {});`);
        lines.push(`    eff(() => { const _val = ${info.varName}.get(); _openIdb().then((db) => { const tx = db.transaction("kv", "readwrite"); tx.objectStore("kv").put(_val, ${JSON.stringify(storeKey)}); }).catch(() => {}); });`);
        lines.push(`  }`);
      }
    }

    // Built-in Reactive Schema Validation (`err("$8")`, `valid("$8")`, `validAll()`)
    const validatedSignals = nonComputed.filter((s) => Boolean(s.validator));
    lines.push('  const _validators = {');
    for (const info of validatedSignals) {
      const v = info.validator!;
      lines.push(`    ${JSON.stringify(info.key)}: () => {`);
      lines.push(`      const _v = ${info.varName}.get();`);
      if (v.required) {
        lines.push(`      if (_v === "" || _v == null || (typeof _v === "string" && !_v.trim())) return "Champ requis";`);
      }
      if (v.min !== undefined) {
        lines.push(`      if (typeof _v === "number" && _v < ${v.min}) return "Minimum ${v.min}";`);
        lines.push(`      if (typeof _v === "string" && _v.trim().length > 0 && _v.trim().length < ${v.min}) return "Minimum ${v.min} caractères";`);
      }
      if (v.max !== undefined) {
        lines.push(`      if (typeof _v === "number" && _v > ${v.max}) return "Maximum ${v.max}";`);
        lines.push(`      if (typeof _v === "string" && _v.length > ${v.max}) return "Maximum ${v.max} caractères";`);
      }
      if (v.email) {
        lines.push(`      if (typeof _v === "string" && _v.trim() && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(_v.trim())) return "Adresse email invalide";`);
      }
      if (v.url) {
        lines.push(`      if (typeof _v === "string" && _v.trim() && !/^https?:\\/\\//.test(_v.trim())) return "URL invalide (https://...)";`);
      }
      if (v.pattern) {
        lines.push(`      if (typeof _v === "string" && _v && !new RegExp(${JSON.stringify(v.pattern)}).test(_v)) return "Format invalide";`);
      }
      lines.push('      return "";');
      lines.push('    },');
    }
    lines.push('  };');
    lines.push('  const err = (k) => (_validators[k] ? _validators[k]() : "");');
    lines.push('  const valid = (k) => !err(k);');
    lines.push('  const validAll = () => { let _ok = true; for (const k of Object.keys(_validators)) { if (err(k)) _ok = false; } return _ok; };');

    // SPA Router signal
    const viewZones = this.program.zones.filter((z) => z.tag === 'V');
    const defaultRoute = viewZones[0]?.route ?? '/';
    lines.push(`  const _getHashRoute = () => (typeof location !== "undefined" && location.hash.startsWith("#/")) ? location.hash.slice(1) : ${JSON.stringify(defaultRoute)};`);
    lines.push(`  const _route = sig(_getHashRoute(), "$route");`);
    lines.push(`  const nav = (r) => { _route.set(r); if (typeof location !== "undefined" && location.hash !== "#" + r) location.hash = "#" + r; };`);
    lines.push(`  if (typeof window !== "undefined") { const _onHash = () => _route.set(_getHashRoute()); window.addEventListener("hashchange", _onHash); _cleanups.push(() => window.removeEventListener("hashchange", _onHash)); }`);

    // Toast helper bound to first [K$n] zone if present
    const toastZone = this.program.zones.find((z) => z.tag === 'K' && z.signal);
    if (toastZone?.signal) {
      const tv = signalVarName(toastZone.signal);
      lines.push(`  let _toastTimer = null;`);
      lines.push(`  const toast = (msg) => { ${tv}.set(String(msg)); clearTimeout(_toastTimer); _toastTimer = setTimeout(() => ${tv}.set(""), 3000); };`);
    } else {
      lines.push(`  const toast = (msg) => { console.info("[MTRX]", msg); };`);
    }

    // User functions & TypeScript blocks (transpiled to ES2022 JS)
    for (const fnJs of this.tc.transpiledFunctions) {
      lines.push(`  ${fnJs}`);
    }
    for (const blkJs of this.tc.transpiledTsBlocks) {
      lines.push(`  ${blkJs}`);
    }
    lines.push('');

    // Wire computed signals (after user functions/ts blocks so any helper or constant is initialized)
    for (const info of computed) {
      const exprJs = info.transpiledComputedExpr ?? this.rw(info.computedExpr ?? 'undefined');
      lines.push(`  eff(() => ${info.varName}.set(${exprJs}));`);
    }
    lines.push('');

    // Endpoints registry (safe encodeURIComponent for all $n / $name interpolations)
    if (this.program.endpoints.size > 0) {
      lines.push('  const _ep = {');
      for (const [id, ep] of this.program.endpoints.entries()) {
        const urlExpr = compileEndpointUrl(ep.url, this.tc.knownSignalKeys);
        lines.push(`    ${id}: () => ${urlExpr},`);
      }
      lines.push('  };');
      lines.push('');
    }

    // Imperative XSS-safe micro-template renderers (createElement + textContent only!)
    for (const [id, tpl] of this.program.templates.entries()) {
      lines.push(`  const _tpl_${id} = (it) => {`);
      const rootVar = this.emitEmmetCode(tpl.root, lines, '    ');
      lines.push(`    return ${rootVar};`);
      lines.push('  };');
    }
    if (this.program.templates.size > 0) lines.push('');

    // Reusable Typed Components (`C Name(a:str, b:num){ ... }`)
    for (const cmp of this.program.components.values()) {
      const pNames = cmp.params.map((p) => p.name).join(', ');
      lines.push(`  const _cmp_${cmp.name} = (${pNames}) => {`);
      lines.push('    const _cf = document.createDocumentFragment();');
      this.params = new Set(cmp.params.map((p) => p.name));
      for (const child of cmp.body) {
        this.emitNode(child, '_cf', lines, '    ', null);
      }
      this.params = new Set();
      lines.push('    return _cf;');
      lines.push('  };');
    }
    if (this.program.components.size > 0) lines.push('');

    // Root App Container
    lines.push('  const _app = _el("div", "mtrx-app");');
    lines.push('  root.appendChild(_app);');

    // Separate SPA views into a shared <main class="mtrx-views"> container
    const hasViews = viewZones.length > 0;
    if (hasViews) {
      lines.push('  const _viewsHost = _el("main", "mtrx-views");');
      lines.push('  _app.appendChild(_viewsHost);');
    }

    // Track drawers/modals so nav links inside drawers auto-close them
    for (const zone of this.program.zones) {
      const parentVar = zone.tag === 'V' ? '_viewsHost' : '_app';
      this.emitZone(zone, parentVar, lines, '  ', null);
    }

    // Apply initial theme if @0 or @1 declared
    if (this.program.themes.length > 0) {
      const defaultThemeId = this.program.themes[0].id;
      lines.push(`  if (typeof document !== "undefined" && !document.documentElement.dataset.theme) {`);
      lines.push(`    document.documentElement.dataset.theme = ${JSON.stringify(String(defaultThemeId))};`);
      lines.push(`  }`);
    }

    // Return mounted handle with signals map + unmount cleanup
    const sigEntries = Array.from(this.tc.signals.values())
      .map((s) => `${JSON.stringify(s.key)}: ${s.varName}`)
      .join(', ');
    lines.push(`  const signals = { ${sigEntries ? sigEntries + ', ' : ''}"$route": _route, "$vw": _vw, "$vh": _vh, "$bp": _bp };`);
    lines.push('  return {');
    lines.push('    signals,');
    lines.push('    unmount() { _cleanups.forEach(fn => fn()); root.textContent = ""; }');
    lines.push('  };');
    lines.push('}');
    lines.push('export default mount;');

    return lines.join('\n');
  }

  private emitZone(
    zone: LayoutZone,
    parentVar: string,
    lines: string[],
    indent: string,
    enclosingDrawerSig: string | null
  ): void {
    const clsExtra = zone.classes?.length ? ' ' + zone.classes.join(' ') : '';

    switch (zone.tag) {
      case 'H': {
        const v = this.nextId('_h');
        lines.push(`${indent}const ${v} = _el("header", "mtrx-h${clsExtra}");`);
        lines.push(`${indent}${v}.style.gridArea = "h";`);
        lines.push(`${indent}${parentVar}.appendChild(${v});`);
        for (const c of zone.children) this.emitNode(c, v, lines, indent, enclosingDrawerSig);
        return;
      }
      case 'M': {
        const v = this.nextId('_m');
        lines.push(`${indent}const ${v} = _el("main", "mtrx-m${clsExtra}");`);
        lines.push(`${indent}${v}.style.gridArea = "m";`);
        lines.push(`${indent}${parentVar}.appendChild(${v});`);
        for (const c of zone.children) this.emitNode(c, v, lines, indent, enclosingDrawerSig);
        return;
      }
      case 'A': {
        const v = this.nextId('_a');
        lines.push(`${indent}const ${v} = _el("aside", "mtrx-a${clsExtra}");`);
        lines.push(`${indent}${v}.style.gridArea = "a";`);
        lines.push(`${indent}${parentVar}.appendChild(${v});`);
        for (const c of zone.children) this.emitNode(c, v, lines, indent, enclosingDrawerSig);
        return;
      }
      case 'F': {
        const v = this.nextId('_f');
        lines.push(`${indent}const ${v} = _el("footer", "mtrx-f${clsExtra}");`);
        lines.push(`${indent}${v}.style.gridArea = "f";`);
        lines.push(`${indent}${parentVar}.appendChild(${v});`);
        for (const c of zone.children) this.emitNode(c, v, lines, indent, enclosingDrawerSig);
        return;
      }
      case 'G': {
        const v = this.nextId('_g');
        lines.push(`${indent}const ${v} = _el("div", "mtrx-g${clsExtra}");`);
        lines.push(`${indent}${parentVar}.appendChild(${v});`);
        if (zone.onClick) {
          // Controls inside the block keep their own action
          lines.push(`${indent}const ${v}_go = ($ev) => { const _c = $ev.target.closest("button,a,input,select,textarea,label,[role=button]"); if (_c && _c !== ${v}) return; ${this.rw(zone.onClick)}; };`);
          lines.push(`${indent}${v}.setAttribute("role", "button"); ${v}.tabIndex = 0;`);
          lines.push(`${indent}${v}.addEventListener("click", ${v}_go);`);
          lines.push(`${indent}${v}.addEventListener("keydown", ($ev) => { if ($ev.target === ${v} && ($ev.key === "Enter" || $ev.key === " ")) { $ev.preventDefault(); ${v}_go($ev); } });`);
        }
        for (const c of zone.children) this.emitNode(c, v, lines, indent, enclosingDrawerSig);
        return;
      }
      case 'V': {
        const v = this.nextId('_v');
        const route = zone.route ?? '/';
        lines.push(`${indent}const ${v} = _el("section", "mtrx-view${clsExtra}");`);
        lines.push(`${indent}${v}.dataset.route = ${JSON.stringify(route)};`);
        lines.push(`${indent}${parentVar}.appendChild(${v});`);
        lines.push(`${indent}eff(() => { ${v}.dataset.active = String(_route.get() === ${JSON.stringify(route)}); });`);
        for (const c of zone.children) this.emitNode(c, v, lines, indent, enclosingDrawerSig);
        return;
      }
      case 'N': {
        const v = this.nextId('_n');
        lines.push(`${indent}const ${v} = _el("nav", "mtrx-bottom-nav${clsExtra}");`);
        lines.push(`${indent}${v}.setAttribute("aria-label", "Navigation principale");`);
        lines.push(`${indent}${parentVar}.appendChild(${v});`);
        for (const c of zone.children) this.emitNode(c, v, lines, indent, enclosingDrawerSig);
        return;
      }
      case 'D': {
        // Native <dialog> Navigation Drawer with scroll-snap swipe-to-dismiss (Modern Web Guidance)
        const dlg = this.nextId('_drw');
        const scr = this.nextId('_dscr');
        const sht = this.nextId('_dsht');
        const sigVar = zone.signal ? signalVarName(zone.signal) : null;
        const title = zone.title ?? 'Menu';

        lines.push(`${indent}const ${dlg} = _el("dialog", "mtrx-drawer${clsExtra}");`);
        lines.push(`${indent}${dlg}.setAttribute("aria-label", ${JSON.stringify(title)});`);
        lines.push(`${indent}const ${scr} = _el("div", "mtrx-drawer-scroller");`);
        lines.push(`${indent}const ${sht} = _el("nav", "mtrx-drawer-sheet");`);
        lines.push(`${indent}const ${dlg}_hd = _el("div", "mtrx-drawer-head");`);
        lines.push(`${indent}const ${dlg}_t = _el("h2"); ${dlg}_t.textContent = ${JSON.stringify(title)};`);
        lines.push(`${indent}const ${dlg}_x = _el("button", "mtrx-btn ghost icon"); ${dlg}_x.type = "button"; ${dlg}_x.setAttribute("aria-label", "Fermer"); ${dlg}_x.textContent = "✕";`);
        lines.push(`${indent}${dlg}_hd.append(${dlg}_t, ${dlg}_x); ${sht}.appendChild(${dlg}_hd);`);
        lines.push(`${indent}${scr}.appendChild(${sht}); ${dlg}.appendChild(${scr}); ${parentVar}.appendChild(${dlg});`);

        for (const c of zone.children) this.emitNode(c, sht, lines, indent, sigVar);

        if (sigVar) {
          lines.push(`${indent}const ${dlg}_open = async () => {`);
          lines.push(`${indent}  if (!${dlg}.open && ${dlg}.showModal) ${dlg}.showModal();`);
          lines.push(`${indent}  else if (!${dlg}.open) ${dlg}.setAttribute("open", "");`);
          lines.push(`${indent}  if (typeof CSS !== "undefined" && CSS.supports && !CSS.supports("scroll-initial-target", "nearest")) {`);
          lines.push(`${indent}    if (${scr}.scrollTo) ${scr}.scrollTo({ left: ${scr}.offsetWidth || 300, behavior: "instant" });`);
          lines.push(`${indent}    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));`);
          lines.push(`${indent}  }`);
          lines.push(`${indent}  if (${scr}.scrollTo) ${scr}.scrollTo({ left: 0, behavior: "auto" });`);
          lines.push(`${indent}  ${dlg}.style.setProperty("--drawer-backdrop", "1");`);
          lines.push(`${indent}};`);
          lines.push(`${indent}const ${dlg}_close = () => {`);
          lines.push(`${indent}  if (!${dlg}.open) return;`);
          lines.push(`${indent}  if (typeof IntersectionObserver !== "undefined" && ${scr}.offsetWidth > 0 && ${scr}.scrollTo) {`);
          lines.push(`${indent}    ${scr}.scrollTo({ left: ${scr}.offsetWidth, behavior: "auto" });`);
          lines.push(`${indent}    setTimeout(() => { if (${dlg}.open && !${sigVar}.get()) { ${dlg}.close ? ${dlg}.close() : ${dlg}.removeAttribute("open"); } }, 340);`);
          lines.push(`${indent}  } else {`);
          lines.push(`${indent}    ${dlg}.close ? ${dlg}.close() : ${dlg}.removeAttribute("open");`);
          lines.push(`${indent}  }`);
          lines.push(`${indent}};`);
          lines.push(`${indent}${dlg}_x.addEventListener("click", () => ${sigVar}.set(false));`);
          lines.push(`${indent}${dlg}.addEventListener("click", (ev) => { if (!${sht}.contains(ev.target)) ${sigVar}.set(false); });`);
          lines.push(`${indent}${dlg}.addEventListener("cancel", (ev) => { if (ev.cancelable) { ev.preventDefault(); ${sigVar}.set(false); } });`);
          lines.push(`${indent}if (typeof CSS !== "undefined" && CSS.supports && !CSS.supports("animation-timeline: scroll()")) {`);
          lines.push(`${indent}  ${scr}.addEventListener("scroll", () => { const w = ${sht}.offsetWidth || 1; ${dlg}.style.setProperty("--drawer-backdrop", String(Math.max(0, Math.min(1, 1 - ${scr}.scrollLeft / w)))); });`);
          lines.push(`${indent}}`);
          lines.push(`${indent}if (typeof IntersectionObserver !== "undefined") {`);
          lines.push(`${indent}  const _vt = 1 / Math.max(window.innerWidth || 360, 1);`);
          lines.push(`${indent}  const _io = new IntersectionObserver((entries) => { const e = entries.at(-1); if (e && e.intersectionRatio < _vt && ${dlg}.open) { ${dlg}.close ? ${dlg}.close() : ${dlg}.removeAttribute("open"); ${sigVar}.set(false); } }, { root: ${dlg}, threshold: [_vt, 1] });`);
          lines.push(`${indent}  _io.observe(${sht}); _cleanups.push(() => _io.disconnect());`);
          lines.push(`${indent}}`);
          lines.push(`${indent}eff(() => { if (${sigVar}.get()) ${dlg}_open(); else ${dlg}_close(); });`);
        }
        return;
      }
      case 'B': {
        // Native <dialog> Bottom Sheet with touch drag-to-dismiss handle + light-dismiss
        const dlg = this.nextId('_bs');
        const pnl = this.nextId('_bsp');
        const sigVar = zone.signal ? signalVarName(zone.signal) : null;
        const title = zone.title ?? '';

        lines.push(`${indent}const ${dlg} = _el("dialog", "mtrx-sheet${clsExtra}");`);
        lines.push(`${indent}${dlg}.setAttribute("aria-label", ${JSON.stringify(title || 'Bottom Sheet')});`);
        lines.push(`${indent}const ${pnl} = _el("div", "mtrx-sheet-panel");`);
        lines.push(`${indent}const ${dlg}_hdl = _el("div", "mtrx-sheet-handle"); ${dlg}_hdl.setAttribute("aria-hidden", "true");`);
        lines.push(`${indent}${pnl}.appendChild(${dlg}_hdl);`);
        lines.push(`${indent}const ${dlg}_hd = _el("div", "mtrx-sheet-head");`);
        lines.push(`${indent}const ${dlg}_t = _el("h2"); ${dlg}_t.textContent = ${JSON.stringify(title)};`);
        lines.push(`${indent}const ${dlg}_x = _el("button", "mtrx-btn ghost icon"); ${dlg}_x.type = "button"; ${dlg}_x.setAttribute("aria-label", "Fermer"); ${dlg}_x.textContent = "✕";`);
        lines.push(`${indent}${dlg}_hd.append(${dlg}_t, ${dlg}_x); ${pnl}.appendChild(${dlg}_hd);`);
        lines.push(`${indent}${dlg}.appendChild(${pnl}); ${parentVar}.appendChild(${dlg});`);

        for (const c of zone.children) this.emitNode(c, pnl, lines, indent, sigVar);

        if (sigVar) {
          lines.push(`${indent}${dlg}_x.addEventListener("click", () => ${sigVar}.set(false));`);
          lines.push(`${indent}${dlg}.addEventListener("click", (ev) => { if (!${pnl}.contains(ev.target)) ${sigVar}.set(false); });`);
          lines.push(`${indent}${dlg}.addEventListener("cancel", (ev) => { if (ev.cancelable) ev.preventDefault(); ${sigVar}.set(false); });`);
          // Interactive touch/pointer drag-down to dismiss on the handle
          lines.push(`${indent}let ${dlg}_sy = 0, ${dlg}_dy = 0;`);
          lines.push(`${indent}${dlg}_hdl.addEventListener("pointerdown", (ev) => { ${dlg}_sy = ev.clientY; ${dlg}_dy = 0; ${dlg}_hdl.setPointerCapture && ${dlg}_hdl.setPointerCapture(ev.pointerId); ${pnl}.style.transition = "none"; });`);
          lines.push(`${indent}${dlg}_hdl.addEventListener("pointermove", (ev) => { if (!${dlg}_sy) return; ${dlg}_dy = Math.max(0, ev.clientY - ${dlg}_sy); ${pnl}.style.transform = "translateY(" + ${dlg}_dy + "px)"; });`);
          lines.push(`${indent}const ${dlg}_endDrag = () => { if (!${dlg}_sy) return; ${pnl}.style.transition = ""; ${pnl}.style.transform = ""; if (${dlg}_dy > 80) ${sigVar}.set(false); ${dlg}_sy = 0; ${dlg}_dy = 0; };`);
          lines.push(`${indent}${dlg}_hdl.addEventListener("pointerup", ${dlg}_endDrag); ${dlg}_hdl.addEventListener("pointercancel", ${dlg}_endDrag);`);
          lines.push(`${indent}eff(() => {`);
          lines.push(`${indent}  if (${sigVar}.get()) { if (!${dlg}.open) { ${dlg}.showModal ? ${dlg}.showModal() : ${dlg}.setAttribute("open", ""); } }`);
          lines.push(`${indent}  else { if (${dlg}.open) { ${dlg}.close ? ${dlg}.close() : ${dlg}.removeAttribute("open"); } }`);
          lines.push(`${indent}});`);
        }
        return;
      }
      case 'O': {
        // Native <dialog closedby="any"> Modal Dialog (Modern Web Guidance + pointer fallback)
        const dlg = this.nextId('_mod');
        const sigVar = zone.signal ? signalVarName(zone.signal) : null;
        const title = zone.title ?? 'Dialog';

        lines.push(`${indent}const ${dlg} = _el("dialog", "mtrx-modal${clsExtra}");`);
        lines.push(`${indent}${dlg}.setAttribute("closedby", "any");`);
        lines.push(`${indent}${dlg}.setAttribute("aria-label", ${JSON.stringify(title)});`);
        lines.push(`${indent}const ${dlg}_hd = _el("div", "mtrx-modal-head");`);
        lines.push(`${indent}const ${dlg}_t = _el("h2"); ${dlg}_t.textContent = ${JSON.stringify(title)};`);
        lines.push(`${indent}const ${dlg}_x = _el("button", "mtrx-btn ghost icon"); ${dlg}_x.type = "button"; ${dlg}_x.setAttribute("aria-label", "Fermer"); ${dlg}_x.textContent = "✕";`);
        lines.push(`${indent}${dlg}_hd.append(${dlg}_t, ${dlg}_x); ${dlg}.appendChild(${dlg}_hd);`);
        lines.push(`${indent}${parentVar}.appendChild(${dlg});`);

        for (const c of zone.children) this.emitNode(c, dlg, lines, indent, sigVar);

        if (sigVar) {
          lines.push(`${indent}${dlg}_x.addEventListener("click", () => ${sigVar}.set(false));`);
          lines.push(`${indent}${dlg}.addEventListener("close", () => ${sigVar}.set(false));`);
          lines.push(`${indent}if (typeof HTMLDialogElement !== "undefined" && !("closedBy" in HTMLDialogElement.prototype)) {`);
          lines.push(`${indent}  const _out = (e) => { const r = ${dlg}.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };`);
          lines.push(`${indent}  let _po = false; ${dlg}.addEventListener("pointerdown", (e) => { _po = _out(e); }); ${dlg}.addEventListener("pointerup", (e) => { if (_po && _out(e)) ${sigVar}.set(false); });`);
          lines.push(`${indent}}`);
          lines.push(`${indent}eff(() => {`);
          lines.push(`${indent}  if (${sigVar}.get()) { if (!${dlg}.open) { ${dlg}.showModal ? ${dlg}.showModal() : ${dlg}.setAttribute("open", ""); } }`);
          lines.push(`${indent}  else { if (${dlg}.open) { ${dlg}.close ? ${dlg}.close() : ${dlg}.removeAttribute("open"); } }`);
          lines.push(`${indent}});`);
        }
        return;
      }
      case 'K': {
        const v = this.nextId('_tst');
        const sigVar = zone.signal ? signalVarName(zone.signal) : null;
        lines.push(`${indent}const ${v} = _el("div", "mtrx-toast${clsExtra}");`);
        lines.push(`${indent}${v}.setAttribute("role", "status"); ${v}.setAttribute("aria-live", "polite");`);
        lines.push(`${indent}${parentVar}.appendChild(${v});`);
        if (sigVar) {
          lines.push(`${indent}eff(() => { const m = ${sigVar}.get(); if (m) ${v}.textContent = m; else setTimeout(() => { if (${v}.dataset.show !== "true") ${v}.textContent = ""; }, 400); ${v}.dataset.show = String(Boolean(m)); });`);
        }
        return;
      }
    }
  }

  private emitNode(
    node: NodeExpr,
    parentVar: string,
    lines: string[],
    indent: string,
    enclosingDrawerSig: string | null
  ): void {
    switch (node.type) {
      case 'LayoutZone':
        this.emitZone(node, parentVar, lines, indent, enclosingDrawerSig);
        return;
      case 'LogoNode':
        this.emitLogo(node, parentVar, lines, indent);
        return;
      case 'TextNode':
        this.emitText(node, parentVar, lines, indent);
        return;
      case 'ReactiveTextNode':
        this.emitReactiveText(node, parentVar, lines, indent);
        return;
      case 'InputNode':
        this.emitInput(node, parentVar, lines, indent);
        return;
      case 'ToggleThemeNode':
        this.emitToggleTheme(node, parentVar, lines, indent);
        return;
      case 'ActionBtnNode':
        this.emitActionBtn(node, parentVar, lines, indent);
        return;
      case 'NavLinkNode':
        this.emitNavLink(node, parentVar, lines, indent, enclosingDrawerSig);
        return;
      case 'NavReuseNode': {
        const navLinks = this.program.zones
          .filter((z) => z.tag === 'N')
          .flatMap((z) => z.children.filter((c): c is NavLinkNode => c.type === 'NavLinkNode'));
        for (const nl of navLinks) {
          this.emitNavLink(nl, parentVar, lines, indent, enclosingDrawerSig);
        }
        return;
      }
      case 'M3Node':
        this.emitM3Node(node, parentVar, lines, indent, enclosingDrawerSig);
        return;
      case 'SwitchNode':
        this.emitSwitch(node, parentVar, lines, indent);
        return;
      case 'ChipsNode':
        this.emitChips(node, parentVar, lines, indent);
        return;
      case 'SliderNode':
        this.emitSlider(node, parentVar, lines, indent);
        return;
      case 'ProgressNode':
        this.emitProgress(node, parentVar, lines, indent);
        return;
      case 'ConditionalNode':
        this.emitConditional(node, parentVar, lines, indent, enclosingDrawerSig);
        return;
      case 'HtmlBlockNode':
        this.emitHtmlBlock(node, parentVar, lines, indent);
        return;
      case 'ComponentCallNode':
        this.emitComponentCall(node, parentVar, lines, indent);
        return;
      case 'PipelineNode':
        this.emitPipeline(node, parentVar, lines, indent);
        return;
    }
  }

  private emitLogo(node: LogoNode, parentVar: string, lines: string[], indent: string): void {
    const v = this.nextId('_l');
    lines.push(`${indent}const ${v} = _el("strong", "mtrx-logo");`);
    this.emitLabel(v, node.text, lines, indent);
    lines.push(`${indent}${parentVar}.appendChild(${v});`);
  }

  private emitText(node: TextNode, parentVar: string, lines: string[], indent: string): void {
    const v = this.nextId('_t');
    const cls = node.classes?.length ? node.classes.join(' ') : '';
    lines.push(`${indent}const ${v} = _el("span", ${JSON.stringify(cls)});`);
    this.emitLabel(v, node.text, lines, indent);
    lines.push(`${indent}${parentVar}.appendChild(${v});`);
  }

  /** Static label: `"ic:<name> Texte"` becomes an inline SVG icon + text, anything else stays plain text. */
  private emitLabel(v: string, label: string, lines: string[], indent: string, tracked = true): void {
    const expr = interpolationExpr(label);
    if (expr) {
      const set = `const _v = ${this.rw(expr)}; ${this.setText(v, '_v')}`;
      lines.push(tracked ? `${indent}eff(() => { ${set} });` : `${indent}{ ${set} }`);
      return;
    }
    const ic = parseIconLabel(label);
    lines.push(
      ic
        ? `${indent}_ic(${v}, ${JSON.stringify(ic.icon)}, ${JSON.stringify(ic.text)});`
        : `${indent}${v}.textContent = ${JSON.stringify(label)};`
    );
  }

  private setAttr(v: string, name: string, text: string, lines: string[], indent: string): void {
    const expr = interpolationExpr(text);
    const set = `${v}.setAttribute(${JSON.stringify(name)}, ${expr ? this.rw(expr) : JSON.stringify(text)});`;
    lines.push(expr ? `${indent}eff(() => { ${set} });` : indent + set);
  }

  /** Dynamic text assignment; goes through `_txt` (icon-aware) only when the app references icons. */
  private setText(v: string, valueJs: string): string {
    return this.usedIcons.size > 0
      ? `_txt(${v}, ${valueJs});`
      : `${v}.textContent = ${valueJs} == null ? "" : String(${valueJs});`;
  }

  private emitReactiveText(
    node: ReactiveTextNode,
    parentVar: string,
    lines: string[],
    indent: string
  ): void {
    const v = this.nextId('_rt');
    const cls = node.classes?.length ? node.classes.join(' ') : '';
    const exprJs = this.rw(node.expr);
    lines.push(`${indent}const ${v} = _el("span", ${JSON.stringify(cls)});`);
    lines.push(`${indent}${parentVar}.appendChild(${v});`);
    lines.push(`${indent}eff(() => { const _v = (${exprJs}); ${this.setText(v, '_v')} });`);
  }

  private emitComponentCall(
    node: ComponentCallNode,
    parentVar: string,
    lines: string[],
    indent: string
  ): void {
    const argsJs = node.args.map((a) => `() => (${this.rw(a)})`).join(', ');
    lines.push(`${indent}${parentVar}.appendChild(_cmp_${node.name}(${argsJs}));`);
  }

  /**
   * Emits native zero-closing-tag Google Material 3 Expressive components (`M3.*` and `[M3.* ...]`)
   * with direct reactive signal binding and zero innerHTML.
   */
  private emitM3Node(
    node: M3Node,
    parentVar: string,
    lines: string[],
    indent: string,
    enclosingDrawerSig: string | null
  ): void {
    const v = this.nextId('_m3');
    const push = (line: string) => lines.push(indent + line);
    if (node.comp === 'shape') {
      const [name = 'cookie', ...classes] = node.modifiers;
      push(`const ${v} = _elNs("http://www.w3.org/2000/svg", "svg"), ${v}p = _elNs("http://www.w3.org/2000/svg", "path");`);
      push(`${v}.setAttribute("viewBox", "0 0 100 100"); ${v}.setAttribute("aria-hidden", "true"); ${v}.setAttribute("class", ${JSON.stringify(classes.join(' '))});`);
      push(`${v}p.setAttribute("d", ${JSON.stringify(M3_SHAPES[name] ?? M3_SHAPES.cookie)}); ${v}.appendChild(${v}p); ${parentVar}.appendChild(${v});`);
      return;
    }
    const tag = M3_SHORT_TAG_MAP[node.comp] ?? `m3-${node.comp}`;
    const sv = node.signal ? signalVarName(node.signal) : null;
    lines.push(`${indent}const ${v} = _el(${JSON.stringify(tag)});`);

    const variants = new Set(['filled', 'tonal', 'elevated', 'outlined', 'text', 'standard', 'primary', 'tertiary', 'vibrant']);
    const sizes = new Set(['xs', 'sm', 'md', 'lg', 'xl']);
    const extraClasses: string[] = [];

    for (const mod of node.modifiers) {
      if (variants.has(mod)) lines.push(`${indent}${v}.setAttribute("variant", ${JSON.stringify(mod)});`);
      else if (sizes.has(mod)) lines.push(`${indent}${v}.setAttribute("size", ${JSON.stringify(mod)});`);
      else if (mod === 'wavy' || mod === 'toggle' || mod === 'selected' || mod === 'checked' || mod === 'indeterminate' || mod === 'inset' || mod === 'dot' || mod === 'interactive' || mod === 'disabled') {
        lines.push(`${indent}${v}.setAttribute(${JSON.stringify(mod)}, "");`);
      } else if (mod === 'on') {
        lines.push(`${indent}${v}.setAttribute(node_bool_attr_${node.comp === 'sw' || node.comp === 'cb' || node.comp === 'radio' ? 'checked' : 'selected'}, "");`.replace('node_bool_attr_checked', '"checked"').replace('node_bool_attr_selected', '"selected"'));
      } else if (mod === 'ind') {
        lines.push(`${indent}${v}.setAttribute("indeterminate", "");`);
      } else if (mod === 'square') {
        lines.push(`${indent}${v}.setAttribute("shape", "square");`);
      } else if (mod === 'hero') {
        extraClasses.push('m3-hero-card');
      } else {
        extraClasses.push(mod);
      }
    }
    if (extraClasses.length > 0) {
      lines.push(`${indent}${v}.className = ${JSON.stringify(extraClasses.join(' '))};`);
    }

    switch (node.comp) {
      case 'btn': {
        if (node.strings.length >= 2) {
          this.setAttr(v, "icon", node.strings[0], lines, indent);
          this.setAttr(v, "label", node.strings[1], lines, indent);
        } else if (node.strings[0]) {
          this.setAttr(v, "label", node.strings[0], lines, indent);
        }
        if (node.args[0]) {
          lines.push(`${indent}${v}.addEventListener("click", ($ev) => { ${this.rw(node.args[0])}; });`);
        }
        break;
      }
      case 'ibtn': {
        if (node.strings[0]) this.setAttr(v, "icon", node.strings[0], lines, indent);
        if (node.strings[1]) this.setAttr(v, "label", node.strings[1], lines, indent);
        if (node.args[0]) {
          const ev = node.modifiers.includes('toggle') ? 'm3-toggle' : 'click';
          lines.push(`${indent}${v}.addEventListener(${JSON.stringify(ev)}, ($ev) => { ${this.rw(node.args[0])}; });`);
        }
        break;
      }
      case 'fab': {
        if (node.strings.length >= 2) {
          this.setAttr(v, "icon", node.strings[0], lines, indent);
          this.setAttr(v, "label", node.strings[1], lines, indent);
        } else if (node.strings[0]) {
          lines.push(`${indent}${v}.setAttribute("icon", "+");`);
          this.setAttr(v, "label", node.strings[0], lines, indent);
        }
        if (node.args[0]) {
          lines.push(`${indent}${v}.addEventListener("click", ($ev) => { ${this.rw(node.args[0])}; });`);
        }
        break;
      }
      case 'fabm': {
        if (node.strings[0]) this.setAttr(v, "icon", node.strings[0], lines, indent);
        if (node.options?.length) lines.push(`${indent}${v}.setAttribute("items", ${JSON.stringify(node.options.join('|'))});`);
        if (node.args[0]) lines.push(`${indent}${v}.addEventListener("m3-select", ($ev) => { ${this.rw(node.args[0])}; });`);
        break;
      }
      case 'split': {
        if (node.strings.length >= 2) {
          this.setAttr(v, "icon", node.strings[0], lines, indent);
          this.setAttr(v, "label", node.strings[1], lines, indent);
        } else if (node.strings[0]) {
          this.setAttr(v, "label", node.strings[0], lines, indent);
        }
        if (node.options?.length) lines.push(`${indent}${v}.setAttribute("items", ${JSON.stringify(node.options.join('|'))});`);
        if (node.args[0]) lines.push(`${indent}${v}.addEventListener("m3-action", ($ev) => { ${this.rw(node.args[0])}; });`);
        if (node.args[1]) lines.push(`${indent}${v}.addEventListener("m3-select", ($ev) => { ${this.rw(node.args[1])}; });`);
        break;
      }
      case 'prog': {
        const valExpr = node.args[0] ? this.rw(node.args[0]) : sv ? `${sv}.get()` : '0';
        const maxExpr = node.args[1] ? this.rw(node.args[1]) : '100';
        lines.push(`${indent}eff(() => { ${v}.setAttribute("value", String(${valExpr} ?? 0)); ${v}.setAttribute("max", String(${maxExpr} ?? 100)); });`);
        break;
      }
      case 'slider': {
        if (node.strings[0]) this.setAttr(v, "label", node.strings[0], lines, indent);
        if (node.range) {
          lines.push(`${indent}${v}.setAttribute("min", ${JSON.stringify(String(node.range.min))});`);
          lines.push(`${indent}${v}.setAttribute("max", ${JSON.stringify(String(node.range.max))});`);
          if (node.range.step !== undefined) lines.push(`${indent}${v}.setAttribute("step", ${JSON.stringify(String(node.range.step))});`);
        }
        if (sv) {
          lines.push(`${indent}eff(() => { ${v}.setAttribute("value", String(${sv}.get() ?? 0)); });`);
          lines.push(`${indent}${v}.addEventListener("input", ($ev) => { ${sv}.set(Number($ev.target.value)); });`);
        }
        break;
      }
      case 'tf': {
        if (node.strings[0]) this.setAttr(v, "label", node.strings[0], lines, indent);
        if (node.strings[1]) this.setAttr(v, "supporting", node.strings[1], lines, indent);
        if (sv) {
          lines.push(`${indent}eff(() => { ${v}.setAttribute("value", String(${sv}.get() ?? "")); });`);
          lines.push(`${indent}${v}.addEventListener("input", ($ev) => { ${sv}.set($ev.target.value); });`);
        }
        break;
      }
      case 'search': {
        if (node.strings[0]) this.setAttr(v, "placeholder", node.strings[0], lines, indent);
        if (sv) {
          lines.push(`${indent}eff(() => { ${v}.setAttribute("value", String(${sv}.get() ?? "")); });`);
          lines.push(`${indent}${v}.addEventListener("input", ($ev) => { ${sv}.set($ev.target.value); });`);
        }
        break;
      }
      case 'sw':
      case 'cb': {
        if (node.strings[0]) this.setAttr(v, "label", node.strings[0], lines, indent);
        if (sv) {
          lines.push(`${indent}eff(() => { if (${sv}.get()) ${v}.setAttribute("checked", ""); else ${v}.removeAttribute("checked"); });`);
          lines.push(`${indent}${v}.addEventListener("m3-change", ($ev) => { ${sv}.set(Boolean($ev.detail.checked)); });`);
        }
        if (node.args[0]) lines.push(`${indent}${v}.addEventListener("m3-change", ($ev) => { ${this.rw(node.args[0])}; });`);
        break;
      }
      case 'radio': {
        const val = node.args[1] ? node.args[1].replace(/^["']|["']$/g, '') : (node.strings[0] ?? '');
        if (node.args[0]) lines.push(`${indent}${v}.setAttribute("name", ${JSON.stringify(node.args[0].replace(/^["']|["']$/g, ''))});`);
        if (node.args[1]) lines.push(`${indent}${v}.setAttribute("value", ${JSON.stringify(val)});`);
        if (node.strings[0]) this.setAttr(v, "label", node.strings[0], lines, indent);
        if (sv) {
          lines.push(`${indent}eff(() => { if (String(${sv}.get()) === ${JSON.stringify(val)}) ${v}.setAttribute("checked", ""); else ${v}.removeAttribute("checked"); });`);
          lines.push(`${indent}${v}.addEventListener("m3-change", ($ev) => { ${sv}.set($ev.detail.value); });`);
        }
        break;
      }
      case 'chip': {
        if (node.strings[0]) this.setAttr(v, "label", node.strings[0], lines, indent);
        if (sv) {
          lines.push(`${indent}eff(() => { if (${sv}.get()) ${v}.setAttribute("selected", ""); else ${v}.removeAttribute("selected"); });`);
          lines.push(`${indent}${v}.addEventListener("m3-toggle", ($ev) => { ${sv}.set(Boolean($ev.detail.selected)); });`);
        }
        if (node.args[0]) lines.push(`${indent}${v}.addEventListener("m3-toggle", ($ev) => { ${this.rw(node.args[0])}; });`);
        break;
      }
      case 'sel': {
        if (node.options?.length) lines.push(`${indent}${v}.setAttribute("options", ${JSON.stringify(node.options.join('|'))});`);
        if (node.strings[0]) this.setAttr(v, "label", node.strings[0], lines, indent);
        if (sv) {
          lines.push(`${indent}eff(() => { ${v}.setAttribute("value", String(${sv}.get() ?? "")); });`);
          lines.push(`${indent}${v}.addEventListener("change", ($ev) => { ${sv}.set($ev.target.value); });`);
        }
        if (node.args[0]) lines.push(`${indent}${v}.addEventListener("change", ($ev) => { ${this.rw(node.args[0])}; });`);
        break;
      }
      case 'date':
      case 'time': {
        if (node.strings[0]) this.setAttr(v, "label", node.strings[0], lines, indent);
        if (sv) {
          lines.push(`${indent}eff(() => { ${v}.setAttribute("value", String(${sv}.get() ?? "")); });`);
          lines.push(`${indent}${v}.addEventListener("change", ($ev) => { ${sv}.set($ev.target.value); });`);
        }
        break;
      }
      case 'tabs': {
        if (node.options?.length) lines.push(`${indent}${v}.setAttribute("items", ${JSON.stringify(node.options.join('|'))});`);
        if (sv) {
          lines.push(`${indent}eff(() => { ${v}.setAttribute("active", String(${sv}.get() ?? "0")); });`);
          lines.push(`${indent}${v}.addEventListener("m3-tab", ($ev) => { ${sv}.set(String($ev.detail.index)); });`);
        }
        break;
      }
      case 'li': {
        const vals = node.args.map((a) => a.replace(/^["']|["']$/g, ''));
        const allStrs = [...vals, ...node.strings];
        if (allStrs.length >= 4) {
          lines.push(`${indent}${v}.setAttribute("leading", ${JSON.stringify(allStrs[0])});`);
          lines.push(`${indent}${v}.setAttribute("headline", ${JSON.stringify(allStrs[1])});`);
          lines.push(`${indent}${v}.setAttribute("supporting", ${JSON.stringify(allStrs[2])});`);
          lines.push(`${indent}${v}.setAttribute("trailing", ${JSON.stringify(allStrs[3])});`);
        } else if (allStrs.length >= 2) {
          lines.push(`${indent}${v}.setAttribute("headline", ${JSON.stringify(allStrs[0])});`);
          lines.push(`${indent}${v}.setAttribute("supporting", ${JSON.stringify(allStrs[1])});`);
        } else if (allStrs[0]) {
          lines.push(`${indent}${v}.setAttribute("headline", ${JSON.stringify(allStrs[0])});`);
        }
        break;
      }
      case 'badge': {
        if (node.strings[0]) this.setAttr(v, "value", node.strings[0], lines, indent);
        break;
      }
      case 'banner': {
        if (node.strings.length >= 2) {
          this.setAttr(v, "text", node.strings[0], lines, indent);
          this.setAttr(v, "action", node.strings[1], lines, indent);
          if (node.args[0]) {
            lines.push(`${indent}${v}.addEventListener("m3-action", ($ev) => { ${this.rw(node.args[0])}; });`);
          }
        } else if (node.args.length >= 2 && node.strings.length === 1) {
          // M3.banner(reactiveTextExpr, onAction)"ActionLabel"
          lines.push(`${indent}eff(() => { ${v}.setAttribute("text", String(${this.rw(node.args[0])})); });`);
          this.setAttr(v, "action", node.strings[0], lines, indent);
          lines.push(`${indent}${v}.addEventListener("m3-action", ($ev) => { ${this.rw(node.args[1])}; });`);
        } else if (node.strings[0]) {
          this.setAttr(v, "text", node.strings[0], lines, indent);
        } else if (node.args[0]) {
          lines.push(`${indent}eff(() => { ${v}.setAttribute("text", String(${this.rw(node.args[0])})); });`);
        }
        break;
      }
      case 'menu': {
        if (node.strings[0]) this.setAttr(v, "trigger", node.strings[0], lines, indent);
        if (node.options?.length) lines.push(`${indent}${v}.setAttribute("items", ${JSON.stringify(node.options.join('|'))});`);
        if (node.args[0]) lines.push(`${indent}${v}.addEventListener("m3-select", ($ev) => { ${this.rw(node.args[0])}; });`);
        break;
      }
      case 'group': {
        if (node.args[0]) lines.push(`${indent}${v}.addEventListener("m3-select", ($ev) => { ${this.rw(node.args[0])}; });`);
        break;
      }
      case 'card': {
        if (node.args[0]) {
          lines.push(`${indent}${v}.setAttribute("interactive", "");`);
          lines.push(`${indent}${v}.addEventListener("click", ($ev) => { ${this.rw(node.args[0])}; });`);
        }
        break;
      }
      case 'side': {
        if (node.strings[0]) this.setAttr(v, "title", node.strings[0], lines, indent);
        if (sv) {
          lines.push(`${indent}eff(() => { ${v}.setAttribute("open", String(Boolean(${sv}.get()))); });`);
          lines.push(`${indent}${v}.addEventListener("m3-close", () => { ${sv}.set(false); });`);
        }
        break;
      }
      case 'tip': {
        if (node.strings[0]) this.setAttr(v, "text", node.strings[0], lines, indent);
        break;
      }
    }

    for (const child of node.children) {
      this.emitNode(child, v, lines, indent, enclosingDrawerSig);
    }
    lines.push(`${indent}${parentVar}.appendChild(${v});`);
  }

  private emitInput(node: InputNode, parentVar: string, lines: string[], indent: string): void {
    const v = this.nextId('_in');
    const sv = signalVarName(node.signal);
    const sk = signalKey(node.signal);
    const info = this.tc.signals.get(sk);
    const isNum = node.inputType === 'number';
    lines.push(`${indent}const ${v} = _el("input", "mtrx-input");`);
    lines.push(`${indent}${v}.type = ${JSON.stringify(node.inputType)};`);
    lines.push(`${indent}${v}.placeholder = ${JSON.stringify(node.placeholder)};`);
    lines.push(`${indent}${v}.setAttribute("aria-label", ${JSON.stringify(node.placeholder)});`);
    // A numeric field maps "" to 0, so 0 is shown as an empty field and its placeholder stays readable
    lines.push(
      isNum
        ? `${indent}eff(() => { const _n = Number(${sv}.get()) || 0; if (Number(${v}.value) !== _n) ${v}.value = _n ? String(_n) : ""; });`
        : `${indent}eff(() => { const _val = ${sv}.get(); const _s = _val == null ? "" : String(_val); if (${v}.value !== _s) ${v}.value = _s; });`
    );
    if (isNum) {
      lines.push(`${indent}${v}.addEventListener("input", () => ${sv}.set(${v}.value === "" ? 0 : Number(${v}.value)));`);
    } else {
      lines.push(`${indent}${v}.addEventListener("input", () => ${sv}.set(${v}.value));`);
    }
    if (node.onEnter) lines.push(`${indent}${v}.addEventListener("keydown", ($ev) => { if ($ev.key === "Enter" && !$ev.isComposing) { ${this.rw(node.onEnter)}; } });`);
    if (info?.validator) {
      const fw = this.nextId('_fw');
      const fe = this.nextId('_fe');
      lines.push(`${indent}const ${fw} = _el("div", "mtrx-field");`);
      lines.push(`${indent}const ${fe} = _el("span", "mtrx-field-err"); ${fe}.setAttribute("role", "alert");`);
      lines.push(`${indent}eff(() => { const _em = err(${JSON.stringify(sk)}); ${fe}.textContent = _em; ${v}.setAttribute("aria-invalid", String(Boolean(_em))); });`);
      lines.push(`${indent}${fw}.append(${v}, ${fe}); ${parentVar}.appendChild(${fw});`);
    } else {
      lines.push(`${indent}${parentVar}.appendChild(${v});`);
    }
  }

  private emitToggleTheme(
    node: ToggleThemeNode,
    parentVar: string,
    lines: string[],
    indent: string
  ): void {
    const v = this.nextId('_th');
    const sv = signalVarName(node.signal);
    lines.push(`${indent}const ${v} = _el("button", "mtrx-btn icon ghost${node.label === '◑' ? ' mtrx-theme' : ''}");`);
    lines.push(`${indent}${v}.type = "button";`);
    lines.push(`${indent}${v}.setAttribute("aria-label", "Basculer le thème");`);
    this.emitLabel(v, node.label, lines, indent);
    lines.push(`${indent}eff(() => {`);
    lines.push(`${indent}  const _dark = Boolean(${sv}.get());`);
    lines.push(`${indent}  if (typeof document !== "undefined") {`);
    lines.push(`${indent}    document.documentElement.dataset.theme = _dark ? "1" : "0";`);
    lines.push(`${indent}    const _m = document.querySelector('meta[name="color-scheme"]');`);
    lines.push(`${indent}    if (_m) _m.setAttribute("content", _dark ? "dark" : "light");`);
    lines.push(`${indent}  }`);
    lines.push(`${indent}});`);
    lines.push(`${indent}${v}.addEventListener("click", () => { ${sv}.set(!${sv}.get()); try { localStorage.setItem("mtrx-theme", ${sv}.get() ? "1" : "0"); } catch {} });`);
    lines.push(`${indent}${parentVar}.appendChild(${v});`);
  }

  private emitActionBtn(
    node: ActionBtnNode,
    parentVar: string,
    lines: string[],
    indent: string
  ): void {
    const v = this.nextId('_btn');
    const cls = ['mtrx-btn', ...node.classes].join(' ');
    const exprJs = this.rw(node.expr);
    lines.push(`${indent}const ${v} = _el("button", ${JSON.stringify(cls)});`);
    lines.push(`${indent}${v}.type = "button";`);
    this.emitLabel(v, node.label, lines, indent);
    if (node.signal) {
      const sv = signalVarName(node.signal);
      const valExpr =
        node.signal.kind === 'bool'
          ? exprJs === '1'
            ? 'true'
            : exprJs === '0'
              ? 'false'
              : `Boolean(${exprJs})`
          : exprJs;
      lines.push(`${indent}${v}.addEventListener("click", () => { ${sv}.set(${valExpr}); });`);
    } else {
      lines.push(`${indent}${v}.addEventListener("click", () => { ${exprJs}; });`);
    }
    lines.push(`${indent}${parentVar}.appendChild(${v});`);
  }

  private emitNavLink(
    node: NavLinkNode,
    parentVar: string,
    lines: string[],
    indent: string,
    enclosingDrawerSig: string | null
  ): void {
    const v = this.nextId('_nl');
    lines.push(`${indent}const ${v} = _el("button", "mtrx-nav-btn");`);
    lines.push(`${indent}${v}.type = "button";`);
    const ic = parseIconLabel(node.label);
    // Legacy `"⌂ Accueil"` labels: a leading symbol is laid out like an icon, above its label
    const glyph = ic ? null : /^([^\p{L}\p{N}\s]{1,3})\s+(.+)$/u.exec(node.label);
    const dyn = interpolationExpr(ic ? ic.text : node.label);
    if (dyn) {
      lines.push(
        ic
          ? `${indent}eff(() => _ic(${v}, ${JSON.stringify(ic.icon)}, ${this.rw(dyn)}, 22, "mtrx-nav-"));`
          : `${indent}eff(() => { ${v}.textContent = ${this.rw(dyn)}; });`
      );
    } else if (ic) {
      lines.push(`${indent}_ic(${v}, ${JSON.stringify(ic.icon)}, ${JSON.stringify(ic.text)}, 22, "mtrx-nav-");`);
    } else if (glyph) {
      lines.push(`${indent}const ${v}_iw = _el("span", "mtrx-nav-ico"); ${v}_iw.textContent = ${JSON.stringify(glyph[1])}; ${v}_iw.setAttribute("aria-hidden", "true");`);
      lines.push(`${indent}const ${v}_lb = _el("span", "mtrx-nav-lbl"); ${v}_lb.textContent = ${JSON.stringify(glyph[2])};`);
      lines.push(`${indent}${v}.append(${v}_iw, " ", ${v}_lb);`);
    } else {
      lines.push(`${indent}${v}.textContent = ${JSON.stringify(node.label)};`);
    }
    lines.push(`${indent}eff(() => { if (_route.get() === ${JSON.stringify(node.route)}) ${v}.setAttribute("aria-current", "page"); else ${v}.removeAttribute("aria-current"); });`);
    const closeDrawerCode = enclosingDrawerSig ? ` ${enclosingDrawerSig}.set(false);` : '';
    lines.push(`${indent}${v}.addEventListener("click", () => { nav(${JSON.stringify(node.route)});${closeDrawerCode} });`);
    lines.push(`${indent}${parentVar}.appendChild(${v});`);
  }

  private emitSwitch(node: SwitchNode, parentVar: string, lines: string[], indent: string): void {
    const lbl = this.nextId('_sw');
    const inp = this.nextId('_swi');
    const txt = this.nextId('_swt');
    const sv = signalVarName(node.signal);
    lines.push(`${indent}const ${lbl} = _el("label", "mtrx-switch");`);
    lines.push(`${indent}const ${txt} = _el("span");`);
    this.emitLabel(txt, node.label, lines, indent);
    lines.push(`${indent}const ${inp} = _el("input"); ${inp}.type = "checkbox"; ${inp}.setAttribute("role", "switch");`);
    lines.push(`${indent}eff(() => { const c = Boolean(${sv}.get()); ${inp}.checked = c; ${inp}.setAttribute("aria-checked", String(c)); });`);
    lines.push(`${indent}${inp}.addEventListener("change", () => ${sv}.set(${inp}.checked));`);
    lines.push(`${indent}${lbl}.append(${txt}, ${inp}); ${parentVar}.appendChild(${lbl});`);
  }

  private emitChips(node: ChipsNode, parentVar: string, lines: string[], indent: string): void {
    const wrap = this.nextId('_ch');
    const sv = signalVarName(node.signal);
    lines.push(`${indent}const ${wrap} = _el("div", "mtrx-chips"); ${wrap}.setAttribute("role", "group");`);
    const pairs = node.options.map((o) => [o, node.labels?.[o] ?? o]);
    lines.push(`${indent}for (const ${node.labels ? '[_opt, _lb]' : '_opt'} of ${JSON.stringify(node.labels ? pairs : node.options)}) {`);
    lines.push(`${indent}  const _c = _el("button", "mtrx-chip"); _c.type = "button"; _c.textContent = ${node.labels ? '_lb' : '_opt'};`);
    lines.push(`${indent}  eff(() => _c.setAttribute("aria-pressed", String(${sv}.get() === _opt)));`);
    lines.push(`${indent}  _c.addEventListener("click", () => ${sv}.set(_opt));`);
    lines.push(`${indent}  ${wrap}.appendChild(_c);`);
    lines.push(`${indent}}`);
    lines.push(`${indent}${parentVar}.appendChild(${wrap});`);
  }

  private emitSlider(node: SliderNode, parentVar: string, lines: string[], indent: string): void {
    const wrap = this.nextId('_sl');
    const valSpan = this.nextId('_slv');
    const inp = this.nextId('_sli');
    const sv = signalVarName(node.signal);
    lines.push(`${indent}const ${wrap} = _el("div", "mtrx-slider");`);
    lines.push(`${indent}const ${wrap}_h = _el("div", "mtrx-slider-head");`);
    lines.push(`${indent}const ${wrap}_l = _el("span");`);
    this.emitLabel(`${wrap}_l`, node.label, lines, indent);
    lines.push(`${indent}const ${valSpan} = _el("strong");`);
    lines.push(`${indent}${wrap}_h.append(${wrap}_l, ${valSpan});`);
    lines.push(`${indent}const ${inp} = _el("input"); ${inp}.type = "range"; ${inp}.min = ${JSON.stringify(String(node.min))}; ${inp}.max = ${JSON.stringify(String(node.max))};${node.step ? ` ${inp}.step = ${JSON.stringify(String(node.step))};` : ''}`);
    lines.push(`${indent}eff(() => { const _n = Number(${sv}.get()) || 0; ${inp}.value = String(_n); ${valSpan}.textContent = String(_n); ${inp}.style.setProperty("--fill", ${node.max > node.min ? `((_n - ${node.min}) / ${node.max - node.min}) * 100` : '0'} + "%"); });`);
    this.setAttr(inp, 'aria-label', node.label, lines, indent);
    lines.push(`${indent}${inp}.addEventListener("input", () => ${sv}.set(Number(${inp}.value)));`);
    lines.push(`${indent}${wrap}.append(${wrap}_h, ${inp}); ${parentVar}.appendChild(${wrap});`);
  }

  private emitProgress(
    node: ProgressNode,
    parentVar: string,
    lines: string[],
    indent: string
  ): void {
    const wrap = this.nextId('_pr');
    const pct = this.nextId('_prp');
    const fill = this.nextId('_prf');
    const valJs = this.rw(node.expr);
    const maxJs = this.rw(node.maxExpr);
    lines.push(`${indent}const ${wrap} = _el("div", "mtrx-progress");`);
    lines.push(`${indent}const ${wrap}_h = _el("div", "mtrx-progress-head");`);
    lines.push(`${indent}const ${wrap}_l = _el("span");`);
    this.emitLabel(`${wrap}_l`, node.label, lines, indent);
    lines.push(`${indent}const ${pct} = _el("span");`);
    lines.push(`${indent}${wrap}_h.append(${wrap}_l, ${pct});`);
    lines.push(`${indent}const ${wrap}_tr = _el("div", "mtrx-progress-track");`);
    lines.push(`${indent}const ${fill} = _el("div", "mtrx-progress-fill");`);
    lines.push(`${indent}${wrap}_tr.appendChild(${fill}); ${wrap}.append(${wrap}_h, ${wrap}_tr); ${parentVar}.appendChild(${wrap});`);
    lines.push(`${indent}eff(() => { const _v = Number(${valJs}) || 0; const _m = Math.max(1, Number(${maxJs}) || 1); const _p = Math.round((_v / _m) * 100); ${pct}.textContent = _p + "%"; ${fill}.style.width = Math.min(100, Math.max(0, _p)) + "%"; ${fill}.classList.toggle("over", _p > 100); });`);
  }

  private emitConditional(
    node: ConditionalNode,
    parentVar: string,
    lines: string[],
    indent: string,
    enclosingDrawerSig: string | null
  ): void {
    const wrap = this.nextId('_if');
    const condJs = this.rw(node.condition);
    lines.push(`${indent}const ${wrap} = _el("div", "mtrx-g");`);
    lines.push(`${indent}${parentVar}.appendChild(${wrap});`);
    lines.push(`${indent}_when(() => (${condJs}), ${wrap}, () => {`);
    for (const c of node.children) this.emitNode(c, wrap, lines, `${indent}  `, enclosingDrawerSig);
    lines.push(`${indent}});`);
    if (!node.otherwise) return;
    const other = this.nextId('_if');
    lines.push(`${indent}const ${other} = _el("div", "mtrx-g");`);
    lines.push(`${indent}${parentVar}.appendChild(${other});`);
    lines.push(`${indent}_when(() => !(${condJs}), ${other}, () => {`);
    for (const c of node.otherwise) this.emitNode(c, other, lines, `${indent}  `, enclosingDrawerSig);
    lines.push(`${indent}});`);
  }

  /**
   * Compiles an embedded `html{ ... }` block into 100% XSS-safe imperative DOM calls
   * (zero innerHTML!), supporting SVG namespaces, reactive `{expr}` text interpolations,
   * reactive attributes (`class="..."`, `style="..."`, `width="{expr}"`), and `@event="..."` handlers.
   */
  private emitHtmlBlock(
    node: HtmlBlockNode,
    parentVar: string,
    lines: string[],
    indent: string
  ): void {
    const parsedNodes = parseSimpleHtml(node.html);
    const emitHtmlNode = (hn: SimpleHtmlNode, targetVar: string, inSvg: boolean) => {
      if (hn.kind === 'text') {
        const segs = splitReactiveCurly(hn.text);
        for (const seg of segs) {
          if (seg.isExpr) {
            const tv = this.nextId('_ht');
            const exprJs = this.rw(seg.value);
            lines.push(`${indent}const ${tv} = document.createTextNode("");`);
            lines.push(`${indent}${targetVar}.appendChild(${tv});`);
            lines.push(`${indent}eff(() => { const _v = (${exprJs}); ${tv}.nodeValue = _v == null ? "" : String(_v); });`);
          } else if (seg.value) {
            lines.push(`${indent}${targetVar}.appendChild(document.createTextNode(${JSON.stringify(seg.value)}));`);
          }
        }
        return;
      }

      const ev = this.nextId('_he');
      const isSvgTag = inSvg || hn.tag.toLowerCase() === 'svg';
      if (isSvgTag) {
        lines.push(`${indent}const ${ev} = _elNs("http://www.w3.org/2000/svg", ${JSON.stringify(hn.tag)});`);
      } else {
        lines.push(`${indent}const ${ev} = _el(${JSON.stringify(hn.tag)});`);
      }

      // The value of a <select> only applies once its options exist
      const isSelect = hn.tag.toLowerCase() === 'select';
      if (isSelect) for (const child of hn.children) emitHtmlNode(child, ev, isSvgTag);
      for (const attr of hn.attrs) {
        if (attr.name.startsWith('@')) {
          const eventName = attr.name.slice(1);
          const handlerJs = this.rw(attr.value);
          lines.push(`${indent}${ev}.addEventListener(${JSON.stringify(eventName)}, ($ev) => { ${handlerJs}; });`);
          continue;
        }
        const segs = splitReactiveCurly(attr.value);
        const hasReactive = segs.some((s) => s.isExpr);
        if (!hasReactive) {
          lines.push(`${indent}${ev}.setAttribute(${JSON.stringify(attr.name)}, ${JSON.stringify(attr.value)});`);
        } else if (segs.length === 1 && !/^(aria-|data-)/.test(attr.name)) {
          // `disabled="{expr}"`: false removes the attribute; value and checked also follow once the user has typed
          const live = /^(value|checked)$/.test(attr.name) ? ` ${ev}.${attr.name} = _a ?? "";` : '';
          const name = JSON.stringify(attr.name);
          lines.push(`${indent}eff(() => { const _a = (${this.rw(segs[0].value)}); if (_a === false || _a == null) ${ev}.removeAttribute(${name}); else ${ev}.setAttribute(${name}, _a === true ? "" : String(_a));${live} });`);
        } else {
          const exprParts = segs.map((s) =>
            s.isExpr ? `String((${this.rw(s.value)}) ?? "")` : JSON.stringify(s.value)
          );
          lines.push(`${indent}eff(() => { ${ev}.setAttribute(${JSON.stringify(attr.name)}, ${exprParts.join(' + ')}); });`);
        }
      }

      if (!isSelect) for (const child of hn.children) emitHtmlNode(child, ev, isSvgTag);
      lines.push(`${indent}${targetVar}.appendChild(${ev});`);
    };

    for (const rootNode of parsedNodes) {
      emitHtmlNode(rootNode, parentVar, false);
    }
  }

  private emitPipeline(
    node: PipelineNode,
    parentVar: string,
    lines: string[],
    indent: string
  ): void {
    const host = this.nextId('_pl');
    const srcJs = node.source ? `${signalVarName(node.source)}.get()` : `(${this.rw(node.sourceExpr ?? '[]')})`;
    const debounceOp = node.ops.find((o) => o.type === 'DebounceOp');
    const fetchOp = node.ops.find((o) => o.type === 'FetchOp');
    const pageOp = node.ops.find((o) => o.type === 'PageOp');
    const { columns, inline, templateId } = node.branch;
    const push = (line: string) => lines.push(indent + line);

    push(`const ${host} = _el("div", "${columns ? 'mtrx-tbl' : 'mtrx-list'}");`);
    push(`${parentVar}.appendChild(${host});`);

    let tplFn = `_tpl_${templateId}`;
    if (inline) {
      tplFn = this.nextId('_it');
      push(`const ${tplFn} = (it) => {`);
      const rootVar = this.emitEmmetCode(inline, lines, `${indent}  `);
      if (columns && inline.onClickExpr) {
        push(`  ${rootVar}.classList.add("go"); ${rootVar}.tabIndex = 0;`);
        push(`  ${rootVar}.addEventListener("keydown", (ev) => { if (ev.target === ${rootVar} && ev.key === "Enter") ${rootVar}.click(); });`);
      }
      push(`  return ${rootVar};`);
      push('};');
    }

    // Tables keep their header in place and only re-render the body: a sort button keeps its focus
    let body = host;
    const sortSig = this.nextId('_so');
    const place = (el: string) => {
      if (!columns) return `${host}.appendChild(${el});`;
      return `{ const _tr = _el("tr"), _td = _el("td"); _td.colSpan = ${columns.length}; _td.appendChild(${el}); _tr.appendChild(_td); ${body}.appendChild(_tr); }`;
    };
    if (columns) {
      body = `${host}_b`;
      const head = `${host}_h`;
      push(`const ${sortSig} = sig(null);`);
      push(`const ${host}_t = _el("table"), ${host}_th = _el("thead"), ${head} = _el("tr"), ${body} = _el("tbody");`);
      push(`${host}_th.appendChild(${head}); ${host}_t.append(${host}_th, ${body}); ${host}.appendChild(${host}_t);`);
      push(`const ${host}_k = [${columns.map((c) => (c.sortKey ? `(it) => (${this.rw(c.sortKey)})` : 'null')).join(', ')}];`);
      columns.forEach((c, i) => {
        const th = `${host}_c${i}`;
        push(`const ${th} = _el("th"); ${th}.scope = "col"; ${head}.appendChild(${th});`);
        if (!c.sortKey) {
          this.emitLabel(th, c.header, lines, indent);
          return;
        }
        push(`const ${th}_b = _el("button"); ${th}_b.type = "button"; ${th}.appendChild(${th}_b);`);
        this.emitLabel(`${th}_b`, c.header, lines, indent);
        push(`eff(() => { const _o = ${sortSig}.get(); if (_o && _o.i === ${i}) ${th}.setAttribute("aria-sort", _o.d ? "descending" : "ascending"); else ${th}.removeAttribute("aria-sort"); });`);
      });
    }

    const pager = `${host}_p`;
    if (pageOp) {
      push(`let ${pager}i = 0, ${pager}f; const ${pager}s = sig(0);`);
      push(`const ${pager} = _el("nav", "mtrx-pager"), ${pager}t = _el("span"), ${pager}a = _el("button"), ${pager}z = _el("button");`);
      push(`${pager}.setAttribute("aria-label", "Pagination"); ${pager}t.setAttribute("aria-live", "polite");`);
      push(`${pager}a.type = ${pager}z.type = "button"; ${pager}a.textContent = "‹"; ${pager}z.textContent = "›"; ${pager}a.setAttribute("aria-label", "Page précédente"); ${pager}z.setAttribute("aria-label", "Page suivante");`);
      push(`${pager}a.addEventListener("click", () => { ${pager}i--; ${pager}s.set(${pager}s.get() + 1); });`);
      push(`${pager}z.addEventListener("click", () => { ${pager}i++; ${pager}s.set(${pager}s.get() + 1); });`);
      push(`${pager}.append(${pager}t, ${pager}a, ${pager}z); ${parentVar}.appendChild(${pager});`);
    }

    const emitRows = (arrVar: string, empty: string | undefined) => {
      let cur = arrVar;
      for (const op of node.ops) {
        if (op.type === 'FilterOp') cur = `${cur}.filter((it) => (${this.rw(op.expr)}))`;
        else if (op.type === 'SortOp') {
          cur = `[...${cur}].sort(_by((it) => (${this.rw(op.expr)}), ${op.descExpr ? this.rw(op.descExpr) : 'false'}))`;
        }
      }
      push(`  let _items = ${cur};`);
      if (columns) push(`  const _o = ${sortSig}.get(); if (_o) _items = [..._items].sort(_by(${host}_k[_o.i], _o.d));`);
      if (pageOp) {
        // A new first row means another filter or order: start again from page 1
        push(`  void ${pager}s.get(); const _n = Math.max(1, Number(${this.rw(pageOp.expr)}) || 1), _len = _items.length;`);
        push(`  if (_items[0] !== ${pager}f) { ${pager}f = _items[0]; ${pager}i = 0; }`);
        push(`  ${pager}i = Math.max(0, Math.min(${pager}i, Math.ceil(_len / _n) - 1)); const _at = ${pager}i * _n;`);
        push(`  _items = _items.slice(_at, _at + _n); ${pager}.style.display = _len > _n ? "" : "none";`);
        push(`  ${pager}t.textContent = (_at + 1) + "–" + (_at + _items.length) + " sur " + _len; ${pager}a.disabled = !_at; ${pager}z.disabled = _at + _n >= _len;`);
      }
      push(`  ${body}.textContent = "";`);
      if (empty) {
        push('  if (!_items.length) {');
        push('    const _mt = _el("div", "mtrx-empty");');
        this.emitLabel('_mt', empty, lines, `${indent}    `, false);
        push(`    ${place('_mt')} return;`);
        push('  }');
      }
      push('  const _frag = document.createDocumentFragment();');
      push(`  for (const _it of _items) _frag.appendChild(${tplFn}(_it));`);
      push(`  ${body}.appendChild(_frag);`);
    };
    const wireSort = (rowsJs: string) => {
      columns?.forEach((c, i) => {
        // First click: largest first for numbers, A to Z for text
        if (c.sortKey) push(`${host}_c${i}_b.addEventListener("click", () => { const _o = ${sortSig}.get(), _r = ${rowsJs}; ${sortSig}.set({ i: ${i}, d: _o && _o.i === ${i} ? !_o.d : _r.length > 0 && typeof ${host}_k[${i}](_r[0]) === "number" }); });`);
      });
    };

    if (fetchOp) {
      // Isolated async fetch pipeline with AbortController + 3-state machine (loading, error, success) + retry ↻
      const ctrl = this.nextId('_ac');
      const timer = this.nextId('_tm');
      const state = this.nextId('_st');
      const data = this.nextId('_dt');
      const runFn = this.nextId('_run');
      const skelCount = node.branch.type === 'AsyncRenderBranch' ? node.branch.skeletonCount : 3;
      const hasRetry = node.branch.type === 'AsyncRenderBranch' ? node.branch.hasRetry : true;

      push(`let ${ctrl} = null, ${timer} = null;`);
      push(`const ${state} = sig("loading");`);
      push(`const ${data} = sig([]);`);
      push(`const ${runFn} = async () => {`);
      push(`  if (${ctrl}) ${ctrl}.abort();`);
      push(`  ${ctrl} = typeof AbortController !== "undefined" ? new AbortController() : null;`);
      push(`  ${state}.set("loading");`);
      push('  try {');
      push(`    const _res = await fetch(_ep[${fetchOp.endpointId}](), ${ctrl} ? { signal: ${ctrl}.signal } : undefined);`);
      push('    if (!_res.ok) throw new Error("HTTP " + _res.status);');
      push('    const _json = await _res.json();');
      push('    const _arr = Array.isArray(_json) ? _json : (Array.isArray(_json?.items) ? _json.items : [_json]);');
      push(`    ${data}.set(_arr);`);
      push(`    ${state}.set("success");`);
      push('  } catch (_err) {');
      push('    if (_err && _err.name === "AbortError") return;');
      push(`    ${state}.set("error");`);
      push('  }');
      push('};');

      // Trigger fetch reactively when source signal (or any signal in endpoint URL) changes
      const delayMs = debounceOp ? debounceOp.delayTenths * 100 : 0;
      push('eff(() => {');
      push(`  void ${srcJs}; void _ep[${fetchOp.endpointId}]();`);
      if (delayMs > 0) {
        push(`  clearTimeout(${timer});`);
        push(`  ${timer} = setTimeout(${runFn}, ${delayMs});`);
      } else {
        push(`  ${runFn}();`);
      }
      push('});');
      push(`_cleanups.push(() => { clearTimeout(${timer}); if (${ctrl}) ${ctrl}.abort(); });`);
      wireSort(`${data}.get()`);

      // Render 3-state machine
      push('eff(() => {');
      push(`  const _s = ${state}.get();`);
      push('  if (_s !== "success") {');
      push(`    ${body}.textContent = "";`);
      if (pageOp) push(`    ${pager}.style.display = "none";`);
      push('  }');
      push('  if (_s === "loading") {');
      push(`    for (let i = 0; i < ${skelCount}; i++) ${place('_el("div", "mtrx-skel")')}`);
      push('    return;');
      push('  }');
      push('  if (_s === "error") {');
      push('    const _er = _el("div", "mtrx-err");');
      push('    const _em = _el("span"); _em.textContent = "Erreur de chargement réseau"; _er.appendChild(_em);');
      if (hasRetry) {
        push(`    const _rb = _el("button", "mtrx-btn pill"); _rb.type = "button"; _rb.textContent = "↻ Réessayer"; _rb.addEventListener("click", ${runFn}); _er.appendChild(_rb);`);
      }
      push(`    ${place('_er')}`);
      push('    return;');
      push('  }');
      emitRows(`${data}.get()`, node.empty ?? 'Aucun résultat');
      push('});');
    } else {
      // Synchronous fine-grained reactive list pipeline (e.g. `$4|ƒ(it.cat===$6)|*§1`)
      push(`const ${host}_s = () => { const _raw = ${srcJs}; return Array.isArray(_raw) ? _raw : []; };`);
      wireSort(`${host}_s()`);
      push('eff(() => {');
      emitRows(`${host}_s()`, node.empty);
      push('});');
    }
  }

  private emitEmmetCode(el: EmmetElement, lines: string[], indent: string): string {
    const v = this.nextId('_n');
    const cls = el.classes.join(' ');
    lines.push(`${indent}const ${v} = _el(${JSON.stringify(el.tag)}, ${JSON.stringify(cls)});`);
    if (el.dynamicClassExpr) {
      // `[expr]` adds classes; `--name:value` tokens set CSS custom properties (data-driven sizes, colors...)
      const dcJs = this.rw(el.dynamicClassExpr);
      lines.push(`${indent}for (const _c of String((${dcJs}) || "").split(/\\s+/)) { const _i = _c.indexOf(":"), _p = _c.slice(0, _i); if (_i > 0 && (_p.startsWith("--") || _p in ${v}.style)) ${v}.style.setProperty(_p, _c.slice(_i + 1)); else if (_c) ${v}.classList.add(_c); }`);
    }
    if (el.bindProp) {
      lines.push(`${indent}${this.setText(v, `it?.${el.bindProp}`)}`);
    } else if (el.bindExpr) {
      const exprJs = this.rw(el.bindExpr);
      lines.push(`${indent}const ${v}_bx = (${exprJs}); ${this.setText(v, `${v}_bx`)}`);
    } else if (el.staticText !== undefined) {
      this.emitLabel(v, el.staticText, lines, indent, false);
    }
    for (const attr of el.attrs ?? []) {
      const guard = /^(href|src|action|formaction|xlink:href)$/i.test(attr.name) ? ' && !/^\\s*javascript:/i.test(String(_a))' : '';
      lines.push(`${indent}{ const _a = (${this.rw(attr.expr)}); if (_a != null${/^(aria-|data-)/.test(attr.name) ? '' : ' && _a !== false'}${guard}) ${v}.setAttribute(${JSON.stringify(attr.name)}, ${/^(aria-|data-)/.test(attr.name) ? 'String(_a)' : '_a === true ? "" : String(_a)'}); }`);
    }
    if (el.onClickExpr) {
      const clickJs = this.rw(el.onClickExpr);
      lines.push(`${indent}${v}.addEventListener("click", (ev) => { ev.stopPropagation(); ${clickJs}; });`);
    }
    for (const child of el.children) {
      const cv = this.emitEmmetCode(child, lines, indent);
      lines.push(`${indent}${v}.appendChild(${cv});`);
    }
    return v;
  }

  // ==========================================================================
  // Standalone HTML Bundle (SPA / PWA / Dev HMR)
  // ==========================================================================

  private generateStandaloneHtml(css: string, moduleJs: string): string {
    const title = this.opts.title ?? 'MTRX App';
    const isPwa = this.opts.mode === 'pwa';
    const themeColor = this.opts.themeColor ?? '#6366f1';
    const manifestPath = this.opts.manifestPath ?? './manifest.webmanifest';
    const swPath = this.opts.swPath ?? './sw.js';

    const pwaHead = isPwa
      ? [
          `  <link rel="manifest" href="${manifestPath}">`,
          `  <meta name="theme-color" content="${themeColor}">`,
          `  <meta name="apple-mobile-web-app-capable" content="yes">`,
          `  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">`,
          `  <link rel="apple-touch-icon" href="./icon-192.svg">`,
        ].join('\n')
      : `  <meta name="theme-color" content="${themeColor}">`;

    const swScript = isPwa
      ? `\n  if ("serviceWorker" in navigator) { window.addEventListener("load", () => navigator.serviceWorker.register(${JSON.stringify(swPath)}).catch(() => {})); }`
      : '';

    const inlineModule = moduleJs
      .replace(/^export const styles = .*;\n?/m, '')
      .replace(/^export function mount/m, 'function mount')
      .replace(/^export default mount;\s*$/m, '');

    return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <meta name="color-scheme" content="light dark">
  <script>try{const t=localStorage.getItem("mtrx-theme");if(t==="1"||t==="0"){document.documentElement.dataset.theme=t;document.querySelector('meta[name="color-scheme"]').content=t==="1"?"dark":"light";}}catch{}</script>
  <title>${escapeHtml(title)}</title>
${pwaHead}
  <style id="mtrx-styles">${css}</style>
</head>
<body>
  <div id="app">${this.opts.prerenderHtml ?? ''}</div>
  <script type="module">
${inlineModule}
  mount("#app");${swScript}
  </script>
</body>
</html>`;
  }
}

/** Reads component parameters as signals: `label` → `label()`, leaving property names and shadowed names alone. */
function callParams(js: string, params: Set<string>): string {
  if (![...params].some((p) => js.includes(p))) return js;
  const parse = (code: string) =>
    ts.createSourceFile('expr.js', code, ts.ScriptTarget.ES2022, true) as ts.SourceFile & { parseDiagnostics: unknown[] };
  let offset = 1;
  let file = parse(`(${js})`);
  if (file.parseDiagnostics.length) {
    offset = 0;
    file = parse(js);
  }
  const edits: Array<{ from: number; to: number; text: string }> = [];
  const visit = (node: ts.Node, hidden: Set<string>) => {
    let names = hidden;
    if (ts.isFunctionLike(node)) {
      names = new Set(hidden);
      node.parameters.forEach((p) => p.name.getText().match(/[\w$]+/g)?.forEach((n) => names.add(n)));
    }
    if (ts.isIdentifier(node) && params.has(node.text) && !hidden.has(node.text)) {
      const up = node.parent;
      const isName =
        (ts.isPropertyAccessExpression(up) && up.name === node) ||
        (ts.isPropertyAssignment(up) && up.name === node) ||
        ts.isParameter(up) ||
        ts.isBindingElement(up);
      if (!isName) {
        const prefix = ts.isShorthandPropertyAssignment(up) ? `${node.text}:` : '';
        edits.push({ from: node.getStart() - offset, to: node.end - offset, text: `${prefix}${node.text}()` });
      }
    }
    ts.forEachChild(node, (c) => visit(c, names));
  };
  visit(file, new Set());
  return edits.reverse().reduce((out, e) => out.slice(0, e.from) + e.text + out.slice(e.to), js);
}

/**
 * Inline expressions accept full TypeScript (`$xs.filter((x: Item) => ...)`, `v as Cat`), so annotations
 * must be erased before landing in the JS bundle. The cheap test keeps plain-JS expressions off the slow path.
 */
function stripTypeSyntax(js: string): string {
  if (!/[(,]\s*[\w$]+\??\s*:\s*[\w${[(]|\bas\s+[\w{[(]|\bsatisfies\s|\w!\s*[.[)]/.test(js)) return js;
  const isObject = js.trimStart().startsWith('{');
  const out = ts
    .transpileModule(isObject ? `(${js})` : js, {
      compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, verbatimModuleSyntax: true },
    })
    .outputText.trim();
  return out.replace(/;$/, '');
}

function compileEndpointUrl(url: string, knownSignalKeys?: Set<string>): string {
  // Replace every `$<n>` or `$<name>` inside the URL with encodeURIComponent(_s*.get())
  const parts: string[] = [];
  const regex = /\$(\d+|[a-zA-Z_][a-zA-Z0-9_]*)/g;
  let lastIndex = 0;
  let m: RegExpExecArray | null;

  while ((m = regex.exec(url)) !== null) {
    const id = m[1];
    const isNum = /^\d+$/.test(id);
    if (!isNum && knownSignalKeys && !knownSignalKeys.has(`$${id}`)) continue;
    if (m.index > lastIndex) {
      parts.push(JSON.stringify(url.slice(lastIndex, m.index)));
    }
    const vn = signalVarNameFromParts('val', id);
    parts.push(`encodeURIComponent(String(${vn}.get() ?? ""))`);
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < url.length) {
    parts.push(JSON.stringify(url.slice(lastIndex)));
  }

  return parts.length > 0 ? parts.join(' + ') : '""';
}

/**
 * Conservative CSS minifier. Quoted strings and url(...) are left untouched, and whitespace is kept
 * where it is significant: around `+`/`-` (required inside calc()) and before `:` (descendant pseudo-class).
 */
function minifyCss(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(/("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|url\([^)]*\))/)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : part
            .replace(/\s+/g, ' ')
            .replace(/\s*([{};,>~])\s*/g, '$1')
            .replace(/:\s+/g, ':')
            .replace(/;}/g, '}')
    )
    .join('')
    .trim();
}

/** `$acc` → `var(--acc)`, and `$gap:8px` in declaration position → `--gap:8px`. Strings are left alone. */
function expandCssVars(css: string): string {
  return css
    .split(/(\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : part
            .replace(/(^|[{;}])(\s*)\$([a-zA-Z][\w-]*)(?=\s*:)/g, '$1$2--$3')
            .replace(/\$([a-zA-Z][\w-]*)/g, 'var(--$1)')
    )
    .join('');
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function generateMtrxCode(
  program: Program,
  tc: TypeCheckResult,
  options?: CodegenOptions
): CodegenOutput {
  return new MtrxCodegen(program, tc, options).generate();
}
