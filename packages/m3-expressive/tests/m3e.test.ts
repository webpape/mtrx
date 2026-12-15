import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
// @ts-expect-error jsdom types are optional
import { JSDOM } from 'jsdom';
import { compileMtrx } from '@mtrx/compiler';
import { M3E_COMPONENT_TAGS, generateM3ExpressiveCss, getM3ExpressiveRuntimeJs } from '@mtrx/m3-expressive';

const ROOT_DIR = path.resolve(__dirname, '../../..');

function mountM3eApp(compiledJs: string) {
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
    'localStorage',
    'customElements',
    'HTMLElement',
    'HTMLDialogElement',
    'CustomEvent',
    'CSS',
    'setTimeout',
    'clearTimeout',
    exec
  );

  const mod = fn(
    dom.window,
    dom.window.document,
    dom.window.location,
    dom.window.localStorage,
    dom.window.customElements,
    dom.window.HTMLElement,
    (dom.window as unknown as { HTMLDialogElement?: unknown }).HTMLDialogElement,
    dom.window.CustomEvent,
    undefined,
    globalThis.setTimeout,
    globalThis.clearTimeout
  ) as { mount: (s: string) => { signals: Record<string, { get(): unknown; set(v: unknown): void }>; unmount(): void }; styles: string };

  const app = mod.mount('#app');
  return { dom, app, styles: mod.styles };
}

describe('Google Material 3 Expressive (M3E) Library & MTRX Integration', () => {
  it('generates dynamic color tokens, spring physics, and zero-innerHTML runtime for all 37 components', () => {
    const css = generateM3ExpressiveCss('#e11d48');
    expect(css).toContain('--md-seed: #e11d48');
    expect(css).toContain('--md-spring-fast');
    expect(css).toContain('--md-primary-container');
    expect(css).toContain('m3-loading-indicator');
    expect(css).toContain('m3-floating-toolbar');

    const runtime = getM3ExpressiveRuntimeJs();
    expect(runtime).not.toContain('innerHTML');
    expect(M3E_COMPONENT_TAGS).toHaveLength(37);
    for (const tag of M3E_COMPONENT_TAGS) {
      expect(runtime).toContain(`"${tag}"`);
    }
  });

  it('compiles `use m3e{seed:...}` and runs examples/m3e-showcase/app.mtrx with all interactive M3E components', () => {
    const showcasePath = path.join(ROOT_DIR, 'examples/m3e-showcase/app.mtrx');
    const src = fs.readFileSync(showcasePath, 'utf-8');

    const res = compileMtrx(src, { strictTypeCheck: true, mode: 'pwa' });
    expect(res.diagnostics).toEqual([]);
    expect(res.ok).toBe(true);
    expect(res.output!.js).not.toContain('innerHTML');
    expect(res.output!.css).toContain('--md-seed: #6750a4');

    const { dom, app } = mountM3eApp(res.output!.js);
    const doc = dom.window.document;

    // Verify all 37 custom elements are registered in customElements
    for (const tag of M3E_COMPONENT_TAGS) {
      expect(dom.window.customElements.get(tag), `Expected ${tag} to be defined`).toBeDefined();
    }

    // Dynamic color seed swatch updates --md-seed live
    const roseSwatch = doc.querySelector('button[aria-label="Rose"]') as HTMLButtonElement;
    roseSwatch.click();
    expect(doc.documentElement.style.getPropertyValue('--md-seed')).toBe('#be185d');

    // M3E Wavy Progress + Loading Indicator rendered
    expect(doc.querySelector('m3-loading-indicator .m3-loader-shape')).not.toBeNull();
    expect(doc.querySelector('m3-progress[wavy] svg path.m3-prog-wave-path')).not.toBeNull();

    // Split Button opens menu on chevron click
    const splitToggle = doc.querySelector('m3-split-button .m3-split-toggle') as HTMLButtonElement;
    splitToggle.click();
    expect(splitToggle.getAttribute('aria-expanded')).toBe('true');

    // Switch toggles aria-checked and ✓ thumb icon
    const sw = doc.querySelector('m3-switch') as HTMLElement;
    expect(sw.getAttribute('aria-checked')).toBe('true');
    sw.click();
    expect(sw.getAttribute('aria-checked')).toBe('false');

    // Radio group enforces mutual exclusion
    const radios = doc.querySelectorAll('m3-radio[name="density"]');
    expect(radios[0].getAttribute('aria-checked')).toBe('true');
    (radios[1] as HTMLElement).click();
    expect(radios[0].getAttribute('aria-checked')).toBe('false');
    expect(radios[1].getAttribute('aria-checked')).toBe('true');

    // Verify Hero card does NOT swallow child .m3-label-sm class and card titles render properly
    const heroCard = doc.querySelector('m3-card.m3-hero-card')!;
    expect(heroCard).not.toBeNull();
    expect(heroCard.classList.contains('m3-label-sm')).toBe(false);
    expect(heroCard.querySelector('.m3-label-sm')?.textContent).toBe('Google Material 3 Expressive • MTRX');
    const cardTitles = Array.from(doc.querySelectorAll('.m3-title-lg')).map((el) => (el as Element).textContent);
    expect(cardTitles).toContain('Boutons & Shape Morph');
    expect(cardTitles).toContain('Loading Morph & Wavy Progress');

    // Verify M3.banner renders reactive text separately from the action button
    const banner = doc.querySelector('m3-banner')!;
    expect(banner.querySelector('span')?.textContent).toContain('Mode adaptatif');
    expect(banner.querySelector('.m3-banner-act')?.textContent).toBe('Ouvrir Side Sheet');

    // Verify no duplicate <main class="mtrx-m"> overlaps <main class="mtrx-views">
    expect(doc.querySelectorAll('main.mtrx-views')).toHaveLength(1);
    expect(doc.querySelectorAll('main.mtrx-m')).toHaveLength(0);

    // Clicking the M3E Bottom Sheet FAB opens dialog.mtrx-sheet and closing syncs ~sheet back to false
    const bsDialog = doc.querySelector('dialog.mtrx-sheet')!;
    expect(bsDialog.hasAttribute('open')).toBe(false);
    const bsFabBtn = doc.querySelector('m3-fab[label="Bottom Sheet"] button') as HTMLButtonElement;
    bsFabBtn.click();
    expect(app.signals['~sheet'].get()).toBe(true);
    expect(bsDialog.hasAttribute('open')).toBe(true);

    const bsCloseBtn = bsDialog.querySelector('.mtrx-sheet-head button') as HTMLButtonElement;
    bsCloseBtn.click();
    expect(app.signals['~sheet'].get()).toBe(false);
    expect(bsDialog.hasAttribute('open')).toBe(false);

    // Re-opening via the "Ouvrir Bottom Sheet" M3 button works cleanly, once its tab has been opened
    app.signals.$tab.set('2');
    const bsOpenBtn = doc.querySelector('m3-button[label="Ouvrir Bottom Sheet"] button') as HTMLButtonElement;
    bsOpenBtn.click();
    expect(app.signals['~sheet'].get()).toBe(true);
    expect(bsDialog.hasAttribute('open')).toBe(true);

    // Side Sheet opens reactively via ~side signal and syncs back on close
    const sideSheet = doc.querySelector('m3-side-sheet')!;
    app.signals['~side'].set(true);
    expect(sideSheet.querySelector('dialog')?.hasAttribute('open')).toBe(true);
    (sideSheet.querySelector('dialog .mtrx-modal-head button') as HTMLButtonElement).click();
    expect(app.signals['~side'].get()).toBe(false);

    // Drawer reuses all 3 nav links via *N
    const drawerNavs = doc.querySelectorAll('dialog.mtrx-drawer .mtrx-nav-btn');
    expect(drawerNavs).toHaveLength(3);

    app.unmount();
  });
});
