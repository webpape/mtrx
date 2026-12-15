import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
// @ts-expect-error jsdom types are optional
import { JSDOM } from 'jsdom';
import { compileMtrx, renderMtrxToString } from '@mtrx/compiler';
import { buildProject } from '../../cli/src/builder.js';
import { DEFAULT_CONFIG } from '../../cli/src/config.js';
import { MtrxLanguageServer } from '../../vscode-mtrx/src/lsp.js';

const ROOT_DIR = path.resolve(__dirname, '../../..');

function mountInDom(compiledJs: string, initialUrl = 'http://localhost:4173/') {
  const dom = new JSDOM(
    '<!DOCTYPE html><html><head><meta name="color-scheme" content="light dark"></head><body><div id="app"></div></body></html>',
    { url: initialUrl }
  );
  const proto = dom.window.HTMLElement.prototype as unknown as Record<string, unknown>;
  if (!proto.showModal) proto.showModal = function (this: HTMLElement) { this.setAttribute('open', ''); };
  if (!proto.close) proto.close = function (this: HTMLElement) { this.removeAttribute('open'); };

  const exec =
    compiledJs
      .replace(/^export const styles = /m, 'const styles = ')
      .replace(/^export function mount/m, 'function mount')
      .replace(/^export default mount;\s*$/m, '') + '\nreturn { mount, styles };';

  const fn = new Function(
    'window',
    'document',
    'location',
    'history',
    'localStorage',
    'customElements',
    'HTMLElement',
    'HTMLDialogElement',
    'CustomEvent',
    'URLSearchParams',
    'fetch',
    'AbortController',
    'CSS',
    'setTimeout',
    'clearTimeout',
    exec
  );

  const mod = fn(
    dom.window,
    dom.window.document,
    dom.window.location,
    dom.window.history,
    dom.window.localStorage,
    dom.window.customElements,
    dom.window.HTMLElement,
    (dom.window as unknown as { HTMLDialogElement?: unknown }).HTMLDialogElement,
    dom.window.CustomEvent,
    dom.window.URLSearchParams,
    async () => ({ ok: true, json: async () => [] }),
    globalThis.AbortController,
    undefined,
    globalThis.setTimeout,
    globalThis.clearTimeout
  ) as { mount: (s: string) => { signals: Record<string, { get(): unknown; set(v: unknown): void }>; unmount(): void }; styles: string };

  const app = mod.mount('#app');
  return { dom, app, styles: mod.styles };
}

describe('MTRX v3.0 — All 6 Pillars', () => {
  it('1) resolves multi-file imports, typed reusable components C, and auto tree-shakes M3 Expressive', () => {
    const entryPath = path.join(ROOT_DIR, 'examples/fullstack-v3/app.mtrx');
    const src = fs.readFileSync(entryPath, 'utf-8');

    const res = compileMtrx(src, {
      baseDir: path.dirname(entryPath),
      strictTypeCheck: true,
    });
    expect(res.diagnostics).toEqual([]);
    expect(res.ok).toBe(true);
    expect(res.importedFiles).toHaveLength(1);
    expect(res.importedFiles[0]).toContain('ui-kit.mtrx');

    // Tree-shaking: app.mtrx only uses <m3-button>, so usedM3Tags is ['m3-button'] (massive savings!)
    expect(res.output!.usedM3Tags).toEqual(['m3-button']);
    expect(res.output!.css).toContain('m3-button');
    expect(res.output!.css).not.toContain('m3-carousel{');

    const { dom, app } = mountInDom(res.output!.js);
    const doc = dom.window.document;
    // Reusable components rendered cleanly
    expect(doc.querySelectorAll('.kpi-val')).toHaveLength(2);
    expect(doc.querySelector('.title')?.textContent).toBe('MTRX v3.0 Architecture');
    app.unmount();
  });

  it('2) persists signals reactively via @local and @url (URLSearchParams + history.replaceState)', () => {
    const src = `
$0@local("test-name"): str = "Init"
$1@url("q"): str = ""
[M =$0 =$1]
`;
    const res = compileMtrx(src, { strictTypeCheck: true });
    expect(res.ok).toBe(true);

    const { dom, app } = mountInDom(res.output!.js, 'http://localhost:4173/?q=hello');
    // Hydrated from ?q=hello
    expect(app.signals['$1'].get()).toBe('hello');
    // Update @local signal -> saved to localStorage
    app.signals['$0'].set('Patrick');
    expect(dom.window.localStorage.getItem('test-name')).toBe('"Patrick"');
    // Update @url signal -> reflected in location.search
    app.signals['$1'].set('mtrx');
    expect(dom.window.location.search).toBe('?q=mtrx');
    app.unmount();
  });

  it('3) validates form signals with [req,min,max,email] and renders live aria-invalid + field errors', () => {
    const src = `
$0: str[req,min=3] = ""
$1: str[req,email] = "bad"
[M
  ⌨$0:"Titre"
  ⌨$1#email:"Email"
  =.status(validAll() ? "OK" : "ERR")
]
`;
    const res = compileMtrx(src, { strictTypeCheck: true });
    expect(res.diagnostics).toEqual([]);
    expect(res.ok).toBe(true);

    const { dom, app } = mountInDom(res.output!.js);
    const doc = dom.window.document;
    const inputs = doc.querySelectorAll('input');
    const errs = doc.querySelectorAll('.mtrx-field-err');

    // Initially invalid
    expect(doc.querySelector('.status')?.textContent).toBe('ERR');
    expect(inputs[0].getAttribute('aria-invalid')).toBe('true');
    expect(errs[0].textContent).toContain('Champ requis');
    expect(errs[1].textContent).toContain('email invalide');

    // Type short value -> min=3 error
    app.signals['$0'].set('ab');
    expect(errs[0].textContent).toContain('Minimum 3');

    // Fix both -> validAll() becomes true & errors clear!
    app.signals['$0'].set('MTRX v3');
    app.signals['$1'].set('dev@mtrx.dev');
    expect(doc.querySelector('.status')?.textContent).toBe('OK');
    expect(inputs[0].getAttribute('aria-invalid')).toBe('false');
    expect(errs[0].textContent).toBe('');
    expect(errs[1].textContent).toBe('');
    app.unmount();
  });

  it('4) runs the VS Code / Antigravity LSP server for live diagnostics, M3E completions, and hover docs', () => {
    const lsp = new MtrxLanguageServer();

    const initRes = lsp.handleMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    expect((initRes[0].result as { serverInfo: { name: string } }).serverInfo.name).toBe('mtrx-lsp');

    // Publish diagnostics on invalid MTRX (missing endpoint 9)
    const diagRes = lsp.handleMessage({
      jsonrpc: '2.0',
      method: 'textDocument/didOpen',
      params: {
        textDocument: {
          uri: 'file:///demo.mtrx',
          text: '$0@local:str="hi"\n[M $0|⏱3⇢9|?⏳◌3⚠↻✓*§]\n§:{div>h3:.title}',
        },
      },
    });
    expect(diagRes[0].method).toBe('textDocument/publishDiagnostics');
    const diags = (diagRes[0].params as { diagnostics: Array<{ code: string }> }).diagnostics;
    expect(diags.some((d) => d.code === 'MTRX_PARSE_E_ENDPOINT')).toBe(true);

    // Completions include M3 Expressive components & v3 keywords
    const compRes = lsp.handleMessage({ jsonrpc: '2.0', id: 2, method: 'textDocument/completion', params: {} });
    const items = (compRes[0].result as { items: Array<{ label: string }> }).items;
    expect(items.some((i) => i.label.includes('m3-split-button'))).toBe(true);
    expect(items.some((i) => i.label === '@local')).toBe(true);

    // Hover on @local returns markdown docs
    const hoverRes = lsp.handleMessage({
      jsonrpc: '2.0',
      id: 3,
      method: 'textDocument/hover',
      params: { textDocument: { uri: 'file:///demo.mtrx' }, position: { line: 0, character: 4 } },
    });
    const hoverVal = (hoverRes[0].result as { contents: { value: string } }).contents.value;
    expect(hoverVal).toContain('localStorage');
  });

  it('5 & 6) prerenders SSG & SSR bundles and executes co-located typed api GET/POST routes isolated from client JS', async () => {
    const entryPath = path.join(ROOT_DIR, 'examples/fullstack-v3/app.mtrx');
    const src = fs.readFileSync(entryPath, 'utf-8');

    // SSR HTML string check
    const ssrHtml = renderMtrxToString(src, { baseDir: path.dirname(entryPath), route: '/home' });
    expect(ssrHtml).toContain('data-mtrx-ssr="true"');
    expect(ssrHtml).toContain('MTRX v3 Full-Stack');
    expect(ssrHtml).toContain('data-route="/home" data-active="true"');

    // Verify client JS does NOT leak server API routes, while serverApiJs executes GET & POST cleanly!
    const compiled = compileMtrx(src, { baseDir: path.dirname(entryPath), strictTypeCheck: true });
    expect(compiled.ok).toBe(true);
    expect(compiled.output!.serverApiJs).not.toBeNull();
    expect(compiled.output!.js).not.toContain('handleApiRequest');

    const apiRunner = new Function(
      compiled.output!.serverApiJs!
        .replace(/^export const routes = /m, 'const routes = ')
        .replace(/^export async function handleApiRequest/m, 'async function handleApiRequest') +
        '\nreturn handleApiRequest;'
    )() as (req: Record<string, unknown>) => Promise<{ matched: boolean; status: number; data: unknown }>;

    const getRes = await apiRunner({ method: 'GET', path: '/api/notes', query: {}, body: null, headers: {} });
    expect(getRes.matched).toBe(true);
    expect(Array.isArray(getRes.data)).toBe(true);
    expect((getRes.data as unknown[]).length).toBe(2);

    const postRes = await apiRunner({
      method: 'POST',
      path: '/api/notes',
      query: {},
      body: { title: 'Created via API', email: 'new@mtrx.dev', tag: 'Backend' },
      headers: {},
    });
    expect(postRes.matched).toBe(true);
    expect((postRes.data as { title: string }).title).toBe('Created via API');

    // Verify SSG & SSR production builds emit prerendered HTML + api.mjs + server.mjs
    const tmpSsg = path.join(ROOT_DIR, 'dist-test-ssg');
    const tmpSsr = path.join(ROOT_DIR, 'dist-test-ssr');
    try {
      const ssgReport = buildProject(ROOT_DIR, {
        ...DEFAULT_CONFIG,
        entry: 'examples/fullstack-v3/app.mtrx',
        outDir: tmpSsg,
        mode: 'ssg',
      });
      expect(ssgReport.mode).toBe('ssg');
      expect(fs.readFileSync(path.join(tmpSsg, 'index.html'), 'utf-8')).toContain('data-mtrx-ssr="true"');
      expect(fs.existsSync(path.join(tmpSsg, 'home.html'))).toBe(true);
      expect(fs.existsSync(path.join(tmpSsg, 'api.html'))).toBe(true);

      const ssrReport = buildProject(ROOT_DIR, {
        ...DEFAULT_CONFIG,
        entry: 'examples/fullstack-v3/app.mtrx',
        outDir: tmpSsr,
        mode: 'ssr',
      });
      expect(ssrReport.mode).toBe('ssr');
      expect(fs.existsSync(path.join(tmpSsr, 'server.mjs'))).toBe(true);
      expect(fs.existsSync(path.join(tmpSsr, 'api.mjs'))).toBe(true);
    } finally {
      fs.rmSync(tmpSsg, { recursive: true, force: true });
      fs.rmSync(tmpSsr, { recursive: true, force: true });
    }
  });

  it('7) supports named short signals ($tx, ~dark), tabular data Tx[[...]], *N nav reuse, and zero-closing-tag M3.* syntax', () => {
    const src = `
use m3e{seed:#2563eb}
T Item{id:num,title:str,price:num}
~dark=1; ~drw=0; $q="";
$items:Item[]=Item[[1,"Alpha",10],[2,"Beta",25]]
=$total=(sum($items,x=>x.price))
[H !~drw(1)"☰" L"AI-Opt" !~dark->:root"◑"]
[V/home
  [M3.card.elevated
    =.sum($total)
    M3.btn.filled($items=[...$items,{id:3,title:"Gamma",price:5}])"Add"
  ]
  $items|*#
]
[V/info "Info"]
[N >/home"Home" >/info"Info"]
[D~drw"Menu" *N]
#:{article.card>h3:.title}
`;
    const res = compileMtrx(src, { strictTypeCheck: true });
    expect(res.diagnostics).toEqual([]);
    expect(res.ok).toBe(true);
    // Tree-shaking detects M3.card & M3.btn automatically!
    expect(res.output!.usedM3Tags.sort()).toEqual(['m3-button', 'm3-card']);

    const { dom, app } = mountInDom(res.output!.js);
    const doc = dom.window.document;
    expect(doc.querySelector('.sum')?.textContent).toBe('35');
    expect(doc.querySelectorAll('article.card')).toHaveLength(2);
    // *N reused both routes inside Drawer
    expect(doc.querySelectorAll('dialog.mtrx-drawer .mtrx-nav-btn')).toHaveLength(2);

    // Click M3.btn.filled -> appends Gamma & recomputes $total to 40
    (doc.querySelector('m3-button button') as HTMLButtonElement).click();
    expect(doc.querySelector('.sum')?.textContent).toBe('40');
    expect(doc.querySelectorAll('article.card')).toHaveLength(3);
    app.unmount();
  });
});
