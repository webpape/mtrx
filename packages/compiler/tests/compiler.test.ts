import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
// @ts-expect-error jsdom types are optional in devDependencies
import { JSDOM } from 'jsdom';
import { compileMtrx, lexMtrx, parseMtrx, TokenType } from '@mtrx/compiler';
import { buildProject } from '../../cli/src/builder.js';
import { DEFAULT_CONFIG } from '../../cli/src/config.js';
import { mtrxPlugin } from '../../vite-plugin/src/index.js';

const ROOT_DIR = path.resolve(__dirname, '../../..');
const PULSE_PATH = path.join(ROOT_DIR, 'examples/pulse.mtrx');

/**
 * Helper to execute a compiled MTRX module inside a fresh JSDOM window.
 */
function mountInDom(compiledJs: string, mockFetch?: ReturnType<typeof vi.fn>) {
  const dom = new JSDOM('<!DOCTYPE html><html><head><meta name="color-scheme" content="light dark"></head><body><div id="app"></div></body></html>', {
    url: 'http://localhost:4173/',
  });

  // Polyfill dialog showModal/close for JSDOM
  const proto = dom.window.HTMLElement.prototype as unknown as Record<string, unknown>;
  if (!proto.showModal) {
    proto.showModal = function (this: HTMLElement) {
      this.setAttribute('open', '');
    };
  }
  if (!proto.close) {
    proto.close = function (this: HTMLElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new dom.window.Event('close'));
    };
  }

  const executable = compiledJs
    .replace(/^export const styles = /m, 'const styles = ')
    .replace(/^export function mount/m, 'function mount')
    .replace(/^export default mount;\s*$/m, '') + '\nreturn { mount, styles };';

  const fn = new Function(
    'window',
    'document',
    'location',
    'localStorage',
    'fetch',
    'AbortController',
    'HTMLElement',
    'HTMLDialogElement',
    'CSS',
    'setTimeout',
    'clearTimeout',
    executable
  );

  const mod = fn(
    dom.window,
    dom.window.document,
    dom.window.location,
    dom.window.localStorage,
    mockFetch ?? vi.fn(),
    dom.window.AbortController ?? globalThis.AbortController,
    dom.window.HTMLElement,
    (dom.window as unknown as { HTMLDialogElement?: unknown }).HTMLDialogElement,
    undefined,
    globalThis.setTimeout,
    globalThis.clearTimeout
  ) as { mount: (sel: string) => { signals: Record<string, { get(): unknown; set(v: unknown): void }>; unmount(): void }; styles: string };

  const app = mod.mount('#app');
  return { dom, app, styles: mod.styles };
}

describe('MTRX Lexer', () => {
  it('tokenizes all v1.0 multi-byte Unicode glyphs with accurate line/column tracking', () => {
    const src = fs.readFileSync(PULSE_PATH, 'utf-8');
    const { tokens, diagnostics } = lexMtrx(src);
    expect(diagnostics).toHaveLength(0);

    const types = tokens.map((t) => t.type);
    expect(types).toContain(TokenType.KEYBOARD);
    expect(types).toContain(TokenType.BOLT);
    expect(types).toContain(TokenType.THEME_ARROW);
    expect(types).toContain(TokenType.CLOCK);
    expect(types).toContain(TokenType.FETCH);
    expect(types).toContain(TokenType.HOURGLASS);
    expect(types).toContain(TokenType.SKELETON);
    expect(types).toContain(TokenType.WARN);
    expect(types).toContain(TokenType.RETRY);
    expect(types).toContain(TokenType.CHECK);
    expect(types).toContain(TokenType.SECTION);

    // Verify line tracking on the footer line [F "v2.0"] (line 4)
    const footerStr = tokens.find((t) => t.type === TokenType.STRING && t.value === 'v2.0');
    expect(footerStr?.loc.line).toBe(4);
  });

  it('supports variation selectors (U+FE0F) after emoji/glyphs and ASCII aliases', () => {
    const src = '[H I$0:"Search" !~1->:root"T"][M $0|^3>>0|?L2E*#]0:"/api?q=$0"#:{div.c>h3:.title}';
    const { diagnostics } = lexMtrx(src);
    expect(diagnostics).toHaveLength(0);
    const compiled = compileMtrx(src);
    expect(compiled.ok).toBe(true);
  });
});

describe('MTRX Parser & Diagnostics', () => {
  it('parses the reference 5-line examples/pulse.mtrx verbatim', () => {
    const src = fs.readFileSync(PULSE_PATH, 'utf-8');
    const { program, diagnostics } = parseMtrx(src);
    expect(diagnostics).toHaveLength(0);
    expect(program.themes).toHaveLength(2);
    expect(program.zones.map((z) => z.tag)).toEqual(['H', 'M', 'F']);
    expect(program.endpoints.get(0)?.url).toBe('https://api.example.com/items?q=$0');
    expect(program.templates.get(0)?.root.tag).toBe('article');
    expect(program.templates.get(0)?.root.classes).toEqual(['card']);
    expect(program.templates.get(0)?.root.children[0]?.bindProp).toBe('title');
  });

  it('emits explicit diagnostic when referenced endpoint is missing', () => {
    const src = '[M $0|⏱3⇢9|?⏳◌3⚠↻✓*§] §:{div>h3:.title}';
    const res = compileMtrx(src);
    expect(res.ok).toBe(false);
    expect(res.diagnostics.some((d) => d.code === 'MTRX_PARSE_E_ENDPOINT')).toBe(true);
  });

  it('emits explicit diagnostic when referenced template is missing', () => {
    const src = '[M $0|⏱3⇢0|?⏳◌3⚠↻✓*§2] 0:"/api?q=$0"';
    const res = compileMtrx(src);
    expect(res.ok).toBe(false);
    expect(res.diagnostics.some((d) => d.code === 'MTRX_PARSE_E_TEMPLATE')).toBe(true);
  });
});

describe('MTRX TypeScript Type System (v2.0)', () => {
  it('passes strict TypeScript checking for valid typed signals, generics, unions, functions & templates', () => {
    const src = `
T Cat = "food" | "tech"
T Item { id: num, title: str, cat: Cat, price: num }
$0: Item[] = [{ id: 1, title: "Café", cat: "food", price: 4.5 }]
=$1: num = ($0.reduce((a, b) => a + b.price, 0))
fn fmt(n: num): str => n.toFixed(2) + " $"
[M =(fmt($1)) $0|ƒ(it.price > 0)|*§]
§:{article.card>h3:.title+span:.(fmt(it.price))}
`;
    const res = compileMtrx(src, { strictTypeCheck: true });
    expect(res.diagnostics).toEqual([]);
    expect(res.ok).toBe(true);
    expect(res.output?.dts).toContain('export interface Item');
    expect(res.output?.dts).toContain('export type Cat');
  });

  it('catches TypeScript type mismatches on signal initializers and template property bindings', () => {
    const badSrc = `
T User { id: num, name: str }
$0: User[] = [{ id: 1, name: "Alice" }]
[M $0|*§]
§:{article>h3:.nonExistentField}
`;
    const res = compileMtrx(badSrc, { strictTypeCheck: true });
    expect(res.ok).toBe(false);
    expect(res.diagnostics.some((d) => d.code.startsWith('MTRX_TS_') && d.message.includes('nonExistentField'))).toBe(true);
  });

  it('catches invalid signal type assignment', () => {
    const badSrc = `
$0: num = "not-a-number"
[M =$0]
`;
    const res = compileMtrx(badSrc, { strictTypeCheck: true });
    expect(res.ok).toBe(false);
    expect(res.diagnostics.some((d) => d.code.startsWith('MTRX_TS_'))).toBe(true);
  });
});

describe('MTRX Runtime DOM Integration (Pulse Reference App)', () => {
  beforeEach(() => {
    vi.useRealTimers();
  });

  it('compiles and mounts pulse.mtrx with XSS-safe DOM, theme toggle, debounce, AbortController, error retry & template rendering', async () => {
    const src = fs.readFileSync(PULSE_PATH, 'utf-8');
    const res = compileMtrx(src);
    expect(res.ok).toBe(true);
    expect(res.output).not.toBeNull();
    // Verify zero innerHTML in generated code (native XSS protection)
    expect(res.output!.js).not.toContain('innerHTML');
    // Verify fast compilation (< 50ms)
    expect(res.compileTimeMs).toBeLessThan(50);

    let callCount = 0;
    const mockFetch = vi.fn(async (url: string) => {
      callCount++;
      if (callCount === 1) {
        return { ok: false, status: 500, json: async () => ({}) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => [
          { title: '<script>alert("xss")</script> Safe Item' },
          { title: `Query: ${url}` },
        ],
      };
    });

    const { dom, app } = mountInDom(res.output!.js, mockFetch);
    const doc = dom.window.document;

    // 1. Structure check: header, main, footer, logo, input, theme button
    expect(doc.querySelector('header .mtrx-logo')?.textContent).toBe('PULSE');
    expect(doc.querySelector('footer span')?.textContent).toBe('v2.0');
    const input = doc.querySelector('input') as HTMLInputElement;
    expect(input.placeholder).toBe('Rechercher...');

    // 2. Theme toggle ⚡~1↗:root"◑"
    const themeBtn = doc.querySelector('header button') as HTMLButtonElement;
    expect(themeBtn.textContent).toBe('◑');
    themeBtn.click();
    expect(doc.documentElement.dataset.theme).toBe('1');
    themeBtn.click();
    expect(doc.documentElement.dataset.theme).toBe('0');

    // 3. Initial loading skeletons (⏳◌3 -> 3 skeletons)
    expect(doc.querySelectorAll('.mtrx-skel')).toHaveLength(3);

    // Wait for debounce (300ms) + first failing fetch
    await new Promise((r) => setTimeout(r, 380));
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(doc.querySelector('.mtrx-err')).not.toBeNull();

    // 4. Click retry button ↻ -> succeeds and renders XSS-escaped cards
    const retryBtn = doc.querySelector('.mtrx-err button') as HTMLButtonElement;
    expect(retryBtn.textContent).toContain('↻');
    retryBtn.click();

    await new Promise((r) => setTimeout(r, 50));
    const cards = doc.querySelectorAll('article.card h3');
    expect(cards).toHaveLength(2);
    // XSS check: script tag is literal textContent, never executed or parsed as DOM element
    expect(cards[0].textContent).toBe('<script>alert("xss")</script> Safe Item');
    expect(doc.querySelectorAll('script')).toHaveLength(0);

    app.unmount();
  });

  it('handles Mobile Drawer, Bottom Sheet, Modal, SPA Routes & local reactive pipelines', () => {
    const mobileSrc = `
$0: str = ""
~1: bool = 0
~2: bool = 0
~3: bool = 0
$4: {id:num,title:str}[] = [{id:1,title:"Alpha"},{id:2,title:"Beta"}]
[H ⚡~2(1)"☰" L"DEMO" ⚡~3(1)"+"]
[V/home $4|*§]
[V/about "À propos"]
[N >/home"Accueil" >/about"Infos"]
[D~2"Menu" >/about"Aller Infos"]
[B~3"Ajouter" ⌨$0:"Titre" ⚡($4=[...$4,{id:3,title:$0}];~3=0)"Valider"]
§:{article.card>h3:.title}
`;
    const res = compileMtrx(mobileSrc, { strictTypeCheck: true });
    expect(res.diagnostics).toEqual([]);
    expect(res.ok).toBe(true);

    const { dom, app } = mountInDom(res.output!.js);
    const doc = dom.window.document;

    // Initial route is /home with 2 cards
    expect(doc.querySelectorAll('article.card')).toHaveLength(2);
    expect(doc.querySelector('section[data-route="/home"]')?.getAttribute('data-active')).toBe('true');

    // Open Drawer via ~2
    const drawer = doc.querySelector('dialog.mtrx-drawer')!;
    expect(drawer.hasAttribute('open')).toBe(false);
    app.signals['~2'].set(true);
    expect(drawer.hasAttribute('open')).toBe(true);

    // Click nav link inside drawer -> switches route to /about AND auto-closes drawer
    const drawerNavBtn = drawer.querySelector('.mtrx-nav-btn') as HTMLButtonElement;
    drawerNavBtn.click();
    expect(doc.querySelector('section[data-route="/about"]')?.getAttribute('data-active')).toBe('true');
    expect(app.signals['~2'].get()).toBe(false);

    // Open Bottom Sheet, fill input, submit -> adds item reactively & closes sheet
    const sheet = doc.querySelector('dialog.mtrx-sheet')!;
    app.signals['~3'].set(true);
    expect(sheet.hasAttribute('open')).toBe(true);
    app.signals['$0'].set('Gamma');
    const submitBtn = Array.from(sheet.querySelectorAll('button') as NodeListOf<HTMLButtonElement>).find((b) => b.textContent === 'Valider')!;
    submitBtn.click();
    expect(doc.querySelectorAll('article.card')).toHaveLength(3);
    expect(app.signals['~3'].get()).toBe(false);

    app.unmount();
  });

  it('compiles and runs the complete showcase examples/mobile-app/app.mtrx end-to-end', () => {
    const mobileAppPath = path.join(ROOT_DIR, 'examples/mobile-app/app.mtrx');
    const src = fs.readFileSync(mobileAppPath, 'utf-8');
    const res = compileMtrx(src, { strictTypeCheck: true, mode: 'pwa' });
    expect(res.diagnostics).toEqual([]);
    expect(res.ok).toBe(true);
    expect(res.output!.js).not.toContain('innerHTML');

    const { dom, app } = mountInDom(res.output!.js);
    const doc = dom.window.document;

    // 4 SPA views, 1 Drawer, 3 Bottom Sheets, 1 Modal, 1 Bottom Nav, 1 Toast
    expect(doc.querySelectorAll('section.mtrx-view')).toHaveLength(4);
    expect(doc.querySelectorAll('dialog.mtrx-drawer')).toHaveLength(1);
    expect(doc.querySelectorAll('dialog.mtrx-sheet')).toHaveLength(3);
    expect(doc.querySelectorAll('dialog.mtrx-modal')).toHaveLength(1);
    expect(doc.querySelectorAll('nav.mtrx-bottom-nav button')).toHaveLength(4);
    expect(doc.querySelectorAll('.mtrx-toast')).toHaveLength(1);

    // Initial 6 transactions rendered
    expect(doc.querySelectorAll('article.tx')).toHaveLength(6);

    // Open Add Bottom Sheet, enter new expense & submit -> 7 transactions + toast shown
    app.signals['~add'].set(true);
    app.signals['$nt'].set('Sushi Test');
    app.signals['$na'].set(42);
    const addSheet = doc.querySelectorAll('dialog.mtrx-sheet')[0]!;
    const addBtn = Array.from(addSheet.querySelectorAll('button') as NodeListOf<HTMLButtonElement>).find(
      (b) => b.textContent === 'Ajouter dépense'
    )!;
    addBtn.click();

    expect(doc.querySelectorAll('article.tx')).toHaveLength(7);
    expect(app.signals['~add'].get()).toBe(false);
    expect(doc.querySelector('.mtrx-toast')?.textContent).toContain('Sushi Test');

    // Navigate to /budget view and verify 5 progress bars + slider + reactive SVG ring
    const budgetNav = Array.from(
      doc.querySelectorAll('nav.mtrx-bottom-nav button') as NodeListOf<HTMLButtonElement>
    ).find((b) => b.textContent?.includes('Budget'))!;
    budgetNav.click();
    expect(doc.querySelector('section[data-route="/budget"]')?.getAttribute('data-active')).toBe('true');
    expect(doc.querySelectorAll('.mtrx-progress')).toHaveLength(5);
    // Ring: one coloured arc per category, driven by a CSS variable
    expect(doc.querySelector('.ring')?.getAttribute('style')).toMatch(/--g:\s*var\(--Courses\) 0% [\d.]+%,var\(--Voyage\)/);
    expect(Number((doc.querySelector('.split-bar i') as HTMLElement).style.flexGrow)).toBeGreaterThan(0);

    app.unmount();
  });
});

describe('MTRX Responsive Width/Height, Complex Functions (fn/afn/batch), and Native CSS/HTML/JS', () => {
  it('compiles responsive width (@w), height (@h), combined (@w&h), container (@c), and css{} blocks', () => {
    const src = `
css{ .box { display: grid; } }
@w<768{ .box { grid-template-columns: 1fr; } }
@h<580{ .box { gap: 4px; } }
@w>=768&h>=600{ .box { grid-template-columns: 1fr 1fr; } }
@c>=500{ .box { padding: 20px; } }
[M "Responsive"]
`;
    const res = compileMtrx(src, { strictTypeCheck: true });
    expect(res.diagnostics).toEqual([]);
    expect(res.ok).toBe(true);
    const css = res.output!.css;
    expect(css).toContain('.box { display: grid; }');
    expect(css).toContain('@media (max-width: 767.98px)');
    expect(css).toContain('@media (max-height: 579.98px)');
    expect(css).toContain('@media (min-width: 768px) and (min-height: 600px)');
    expect(css).toContain('@container (min-width: 500px)');
  });

  it('reactively tracks viewport width ($vw), height ($vh), and breakpoint ($bp) on resize', () => {
    const src = `
[M
  =.vp($vw + "x" + $vh + ":" + $bp)
  ?($vh < 600){ .short"Compact Height" }
]
`;
    const res = compileMtrx(src);
    expect(res.ok).toBe(true);
    const { dom, app } = mountInDom(res.output!.js);
    const doc = dom.window.document;

    // Simulate resize to short landscape phone (667x375)
    Object.defineProperty(dom.window, 'innerWidth', { value: 667, configurable: true });
    Object.defineProperty(dom.window, 'innerHeight', { value: 375, configurable: true });
    dom.window.dispatchEvent(new dom.window.Event('resize'));

    expect(app.signals['$vw'].get()).toBe(667);
    expect(app.signals['$vh'].get()).toBe(375);
    expect(app.signals['$bp'].get()).toBe('sm');
    expect(doc.querySelector('.vp')?.textContent).toBe('667x375:sm');

    // Simulate resize to large desktop (1440x900)
    Object.defineProperty(dom.window, 'innerWidth', { value: 1440, configurable: true });
    Object.defineProperty(dom.window, 'innerHeight', { value: 900, configurable: true });
    dom.window.dispatchEvent(new dom.window.Event('resize'));

    expect(app.signals['$bp'].get()).toBe('xl');
    expect(doc.querySelector('.vp')?.textContent).toBe('1440x900:xl');
    app.unmount();
  });

  it('supports native XSS-safe html{} with reactive interpolations, SVG, attributes, and @click events', () => {
    const src = `
$0: num = 2
$1: str = "<b>safe</b>"
[M
  html{
    <section class="panel" data-count="{$0}">
      <h2 class="heading">Total: {$0 * 10} — {$1}</h2>
      <svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="{$0}" /></svg>
      <button id="inc" @click="$0 = $0 + 1">+1</button>
    </section>
  }
]
`;
    const res = compileMtrx(src, { strictTypeCheck: true });
    expect(res.diagnostics).toEqual([]);
    expect(res.ok).toBe(true);
    expect(res.output!.js).not.toContain('innerHTML');

    const { dom, app } = mountInDom(res.output!.js);
    const doc = dom.window.document;

    const section = doc.querySelector('section.panel')!;
    expect(section.getAttribute('data-count')).toBe('2');
    expect(doc.querySelector('h2.heading')?.textContent).toBe('Total: 20 — <b>safe</b>');
    // XSS check: <b> is literal text, never parsed as a DOM element
    expect(doc.querySelector('h2.heading b')).toBeNull();
    // SVG namespace check
    const circle = doc.querySelector('svg circle')!;
    expect(circle.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(circle.getAttribute('r')).toBe('2');

    // Click @click handler -> updates signal, text, attribute, and SVG attribute reactively
    (doc.getElementById('inc') as HTMLButtonElement).click();
    expect(section.getAttribute('data-count')).toBe('3');
    expect(doc.querySelector('h2.heading')?.textContent).toBe('Total: 30 — <b>safe</b>');
    expect(circle.getAttribute('r')).toBe('3');
    app.unmount();
  });

  it('supports complex generic fn, async afn, js{} blocks, and auto-batched multi-signal updates', async () => {
    const src = `
$0: num = 1
$1: num = 2
$2: str = ""
$3: num = 0
js{
  function triple(n) { return n * 3; }
}
fn sumBy<A>(list: A[], pick: (x: A) => num): num => list.reduce((acc, x) => acc + pick(x), 0)
fn updateAll(): void {
  $0 = 10;
  $1 = 20;
  $2 = "done:" + triple(sumBy([{ v: 2 }, { v: 3 }], x => x.v));
}
afn loadAsync(): Promise<void> {
  await Promise.resolve();
  $3 = $0 + $1;
}
[M
  =.out($0 + "+" + $1 + "=" + $2 + "|" + $3)
  ⚡.go(updateAll())"Run"
  ⚡.goa(loadAsync())"Async"
]
`;
    const res = compileMtrx(src, { strictTypeCheck: true });
    expect(res.diagnostics).toEqual([]);
    expect(res.ok).toBe(true);
    // Verify multi-signal fn was auto-wrapped in batch()
    expect(res.output!.js).toContain('batch(() =>');

    const { dom, app } = mountInDom(res.output!.js);
    const doc = dom.window.document;

    (doc.querySelector('button.go') as HTMLButtonElement).click();
    expect(doc.querySelector('.out')?.textContent).toBe('10+20=done:15|0');

    (doc.querySelector('button.goa') as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 20));
    expect(doc.querySelector('.out')?.textContent).toBe('10+20=done:15|30');
    app.unmount();
  });
});

describe('MTRX SPA / PWA Builder & Vite Plugin', () => {
  it('builds SPA and PWA bundles from config cleanly', () => {
    const tmpSpa = path.join(ROOT_DIR, 'dist-test-spa');
    const tmpPwa = path.join(ROOT_DIR, 'dist-test-pwa');
    try {
      const spaReport = buildProject(ROOT_DIR, {
        ...DEFAULT_CONFIG,
        entry: 'examples/pulse.mtrx',
        outDir: tmpSpa,
        mode: 'spa',
      });
      expect(spaReport.mode).toBe('spa');
      expect(fs.existsSync(path.join(tmpSpa, 'index.html'))).toBe(true);
      expect(fs.existsSync(path.join(tmpSpa, 'sw.js'))).toBe(false);

      const pwaReport = buildProject(ROOT_DIR, {
        ...DEFAULT_CONFIG,
        entry: 'examples/pulse.mtrx',
        outDir: tmpPwa,
        mode: 'pwa',
      });
      expect(pwaReport.mode).toBe('pwa');
      expect(fs.existsSync(path.join(tmpPwa, 'manifest.webmanifest'))).toBe(true);
      expect(fs.existsSync(path.join(tmpPwa, 'sw.js'))).toBe(true);
      expect(fs.existsSync(path.join(tmpPwa, 'icon-192.svg'))).toBe(true);
    } finally {
      fs.rmSync(tmpSpa, { recursive: true, force: true });
      fs.rmSync(tmpPwa, { recursive: true, force: true });
    }
  });

  it('transforms .mtrx files through vite-plugin-mtrx', () => {
    const plugin = mtrxPlugin();
    const src = fs.readFileSync(PULSE_PATH, 'utf-8');
    const transform = plugin.transform as (code: string, id: string) => { code: string } | null;
    const result = transform.call({ error: (m: string) => { throw new Error(m); } }, src, 'pulse.mtrx');
    expect(result).not.toBeNull();
    expect(result!.code).toContain('export function mount');
    expect(result!.code).toContain('import.meta.hot');
  });
});
