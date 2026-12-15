import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
// @ts-expect-error jsdom types are optional
import { JSDOM } from 'jsdom';
import { compileMtrx } from '@mtrx/compiler';

const ROOT_DIR = path.resolve(__dirname, '../../..');
const APP_DIR = path.join(ROOT_DIR, 'examples/m3e-application');
const APP_ENTRY = path.join(APP_DIR, 'app.mtrx');

function mountApp(compiledJs: string) {
  const dom = new JSDOM(
    '<!DOCTYPE html><html><head><meta name="color-scheme" content="light dark"></head><body><div id="app"></div></body></html>',
    { url: 'http://localhost:4173/' }
  );
  const proto = dom.window.HTMLElement.prototype as unknown as Record<string, unknown>;
  if (!proto.showModal) proto.showModal = function (this: HTMLElement) { this.setAttribute('open', ''); };
  if (!proto.close) proto.close = function (this: HTMLElement) { this.removeAttribute('open'); this.dispatchEvent(new dom.window.Event('close')); };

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
    undefined,
    globalThis.setTimeout,
    globalThis.clearTimeout
  ) as { mount: (s: string) => { signals: Record<string, { get(): unknown; set(v: unknown): void }>; unmount(): void }; styles: string };

  const app = mod.mount('#app');
  return { dom, app, styles: mod.styles };
}

const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

describe('m3e-application Complete Responsive Boilerplate (E2E)', () => {
  it('compiles with strict TypeScript, zero innerHTML, co-located API routes, and 3-breakpoint responsive CSS', () => {
    const src = fs.readFileSync(APP_ENTRY, 'utf-8');
    const res = compileMtrx(src, { strictTypeCheck: true, mode: 'pwa', baseDir: APP_DIR });

    expect(res.diagnostics).toEqual([]);
    expect(res.ok).toBe(true);
    expect(res.importedFiles).toHaveLength(2);
    expect(res.output!.js).not.toContain('innerHTML');
    expect(res.output!.serverApiJs).toContain('/api/health');
    expect(res.output!.serverApiJs).toContain('/api/orders');
    expect(res.output!.serverApiJs).toContain('/api/customers');
    expect(res.output!.serverApiJs).not.toContain('eff(');

    // Verify serverApiJs loads & executes cleanly in Node (same loader as dev-server.ts)
    const runnableApi =
      res.output!.serverApiJs!
        .replace(/^export const routes = /m, 'const routes = ')
        .replace(/^export async function handleApiRequest/m, 'async function handleApiRequest') +
      '\nreturn handleApiRequest;';
    const handleApi = new Function(runnableApi)() as (req: Record<string, unknown>) => Promise<{ matched: boolean; status: number; data: { ok: boolean } }>;
    expect(typeof handleApi).toBe('function');

    // Verify Mobile, Tablet (768px), Desktop (1024px) & Short Landscape (580px) rules
    expect(res.output!.css).toContain('@media (min-width: 768px)');
    expect(res.output!.css).toContain('@media (min-width: 1024px)');
    expect(res.output!.css).toContain('@media (max-height: 580px)');
  });

  it('runs routing, Orders DataGrid (sort/filter/search/bulk/pagination/CRUD), CRM, Mock API 500+retry, Analytics & Settings', async () => {
    const src = fs.readFileSync(APP_ENTRY, 'utf-8');
    const res = compileMtrx(src, { strictTypeCheck: true, mode: 'pwa', baseDir: APP_DIR });
    expect(res.ok).toBe(true);

    const { dom, app } = mountApp(res.output!.js);
    const doc = dom.window.document;

    // Speed up Mock API latency to 0ms for deterministic tests
    app.signals['$apiLatency'].set(0);

    // 1. Navigation Shell: *N reused across Bottom Nav, Desktop/Tablet Sidebar, and Mobile Drawer with 22px SVG icons
    expect(doc.querySelectorAll('nav.mtrx-bottom-nav .mtrx-nav-btn')).toHaveLength(5);
    expect(doc.querySelectorAll('nav.mtrx-bottom-nav .mtrx-nav-ico svg')).toHaveLength(5);
    expect(doc.querySelectorAll('aside.mtrx-a .mtrx-nav-btn')).toHaveLength(5);
    expect(doc.querySelectorAll('dialog.mtrx-drawer .mtrx-nav-btn')).toHaveLength(5);
    expect(doc.querySelectorAll('section.mtrx-view')).toHaveLength(5);
    // Verify KPI SVG icon tiles & Order initials avatars rendered
    expect(doc.querySelectorAll('.app-kpi-ico svg')).toHaveLength(4);
    expect(doc.querySelectorAll('section[data-route="/orders"] .av').length).toBeGreaterThanOrEqual(5);

    // 2. Navigate to /orders and test DataGrid pagination, sorting, filtering, search, bulk actions
    const ordersNavBtn = doc.querySelector('nav.mtrx-bottom-nav .mtrx-nav-btn:nth-child(2)') as HTMLButtonElement;
    ordersNavBtn.click();
    expect(app.signals['$route'].get()).toBe('/orders');
    expect(doc.querySelector('section.mtrx-view[data-route="/orders"]')?.getAttribute('data-active')).toBe('true');

    // Initial page size is 5 out of 12 orders
    expect(doc.querySelectorAll('section[data-route="/orders"] tbody tr')).toHaveLength(5);

    // Pagination Next -> Page 2
    const ids = () => Array.from(doc.querySelectorAll('section[data-route="/orders"] tbody tr .num:first-of-type, section[data-route="/orders"] tbody td:nth-child(2)'), (e) => (e as Element).textContent);
    const firstPage = ids();
    const [prevBtn, nextBtn] = Array.from(doc.querySelectorAll('section[data-route="/orders"] .mtrx-pager button')) as HTMLButtonElement[];
    nextBtn.click();
    expect(ids()).not.toEqual(firstPage);
    expect(doc.querySelector('section[data-route="/orders"] .mtrx-pager span')?.textContent).toBe('6–10 sur 12');
    prevBtn.click();
    expect(ids()).toEqual(firstPage);

    // Sort by amount: largest first
    const sortAmtBtn = Array.from(doc.querySelectorAll('section[data-route="/orders"] th button')).find(
      (b) => (b as Element).textContent?.includes('Montant')
    ) as HTMLButtonElement;
    sortAmtBtn.click();
    expect(sortAmtBtn.closest('th')?.getAttribute('aria-sort')).toBe('descending');
    const firstRowId = doc.querySelector('section[data-route="/orders"] tbody tr .num')?.textContent;
    expect(firstRowId).toBe('CMD-2410'); // 4100 € is the largest order

    // Filter by status "En attente" -> 2 orders
    const pendingChip = Array.from(doc.querySelectorAll('section[data-route="/orders"] .mtrx-chip')).find(
      (b) => (b as Element).textContent === 'En attente'
    ) as HTMLButtonElement;
    pendingChip.click();
    expect(doc.querySelectorAll('section[data-route="/orders"] tbody tr')).toHaveLength(2);

    // Select first pending row -> Bulk bar appears -> Mark Paid via Mock API PATCH
    const firstChk = doc.querySelector('section[data-route="/orders"] tbody tr .dg-chk') as HTMLButtonElement;
    firstChk.click();
    expect((app.signals['$selectedIds'].get() as string[]).length).toBe(1);
    const bulkPaidBtn = Array.from(doc.querySelectorAll('.dg-bulk button')).find(
      (b) => (b as Element).textContent?.includes('Marquer payées')
    ) as HTMLButtonElement;
    bulkPaidBtn.click();
    await tick();
    expect(doc.querySelectorAll('section[data-route="/orders"] tbody tr')).toHaveLength(1);

    // Reset filter to Tous & inspect a row in Side Sheet
    app.signals['$ordStatus'].set('Tous');
    const firstOrderRow = doc.querySelector('section[data-route="/orders"] tbody tr') as HTMLElement;
    firstOrderRow.click();
    expect(app.signals['~sideOpen'].get()).toBe(true);
    expect(doc.querySelector('m3-side-sheet dialog')?.hasAttribute('open')).toBe(true);
    app.signals['~sideOpen'].set(false);

    // 3. Create new Order via Bottom Sheet with schema validation
    app.signals['~sheetOrder'].set(true);
    const createOrderBtn = doc.querySelector('dialog.mtrx-sheet m3-button[label="Créer la commande"] button') as HTMLButtonElement;
    // Empty submit should fail validation and NOT add an order
    createOrderBtn.click();
    await tick();
    expect((app.signals['$orders'].get() as unknown[]).length).toBe(12);

    // Fill valid fields & submit -> Mock POST /api/orders (201)
    app.signals['$ordClient'].set('Amélie Bouchard');
    app.signals['$ordEmail'].set('amelie@nova-labs.ca');
    app.signals['$ordAmount'].set('2500');
    createOrderBtn.click();
    await tick();
    expect((app.signals['$orders'].get() as unknown[]).length).toBe(13);
    expect(app.signals['~sheetOrder'].get()).toBe(false);

    // 4. CRM Customers view: Table -> Cards toggle + New Customer modal
    app.signals['$route'].set('/customers');
    expect(doc.querySelectorAll('section[data-route="/customers"] tbody tr')).toHaveLength(8);
    app.signals['$custView'].set('cards');
    expect(doc.querySelectorAll('section[data-route="/customers"] article.app-cust-card')).toHaveLength(8);

    app.signals['~dlgCustomer'].set(true);
    app.signals['$custName'].set('Julien Morel');
    app.signals['$custCompany'].set('HexaTech');
    app.signals['$custEmail'].set('julien@hexatech.fr');
    const addCustBtn = Array.from(doc.querySelectorAll('dialog.mtrx-modal button')).find(
      (b) => (b as Element).textContent === 'Ajouter'
    ) as HTMLButtonElement;
    addCustBtn.click();
    await tick();
    expect((app.signals['$customers'].get() as unknown[]).length).toBe(9);

    // 5. Mock API Error 500 Simulation & Retry
    app.signals['$route'].set('/orders');
    app.signals['~apiFail'].set(true);
    const syncBtn = doc.querySelector('section[data-route="/orders"] m3-button[label="Sync API"] button') as HTMLButtonElement;
    syncBtn.click();
    await tick();
    expect(String(app.signals['$apiErr'].get())).toContain('HTTP 500');
    const logs = app.signals['$apiLogs'].get() as Array<{ status: number }>;
    expect(logs[0].status).toBe(500);

    // Retry clears error and returns 200
    const retryBtn = doc.querySelector('section[data-route="/orders"] .app-err-box button') as HTMLButtonElement;
    retryBtn.click();
    await tick();
    expect(app.signals['$apiErr'].get()).toBe('');
    expect((app.signals['$apiLogs'].get() as Array<{ status: number }>)[0].status).toBe(200);

    // 6. Analytics Forecast Simulator reactive ARR update
    const arrBefore = Number(app.signals['$projectedArr'].get());
    app.signals['$simGrowth'].set(60);
    expect(Number(app.signals['$projectedArr'].get())).toBeGreaterThan(arrBefore);

    // 7. Settings: OKLCH dynamic seed + Compact density + Demo Reset
    const roseSwatch = doc.querySelector('section[data-route="/settings"] button[aria-label="Rose"]') as HTMLButtonElement;
    roseSwatch.click();
    expect(doc.documentElement.style.getPropertyValue('--md-seed')).toBe('#be185d');

    app.signals['$density'].set('compact');
    expect(doc.documentElement.dataset.density).toBe('compact');

    app.signals['~dlgReset'].set(true);
    const confirmResetBtn = Array.from(doc.querySelectorAll('dialog.mtrx-modal button.danger')).find(
      (b) => (b as Element).textContent === 'Réinitialiser'
    ) as HTMLButtonElement;
    confirmResetBtn.click();
    expect((app.signals['$orders'].get() as unknown[]).length).toBe(12);
    expect((app.signals['$customers'].get() as unknown[]).length).toBe(8);

    app.unmount();
  });
});
