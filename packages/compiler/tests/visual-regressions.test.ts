import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// @ts-expect-error jsdom types are optional
import { JSDOM } from 'jsdom';
import { compileMtrx, renderMtrxToString } from '@mtrx/compiler';
import { loadMtrxConfig } from '../../cli/src/config.js';

function mount(js: string, lang = 'fr') {
  const dom = new JSDOM(`<!DOCTYPE html><html lang="${lang}"><head></head><body><div id="app"></div></body></html>`, {
    url: 'http://localhost:4173/',
  });
  const body =
    js
      .replace(/^export const styles = /m, 'const styles = ')
      .replace(/^export function mount/m, 'function mount')
      .replace(/^export default mount;\s*$/m, '') + '\nreturn { mount };';
  const w = dom.window;
  new Function('window', 'document', 'location', 'localStorage', 'fetch', 'HTMLElement', body)(
    w, w.document, w.location, w.localStorage, vi.fn(), w.HTMLElement
  ).mount('#app');
  return w.document as Document;
}

function compileOk(src: string, opts: Parameters<typeof compileMtrx>[1] = {}) {
  const res = compileMtrx(src, { strictTypeCheck: true, ...opts });
  expect(res.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return res.output!;
}

describe('Rendu des exemples : non-régressions', () => {
  it('garde les espaces autour de + et - dans calc() une fois minifié', () => {
    const { css } = compileOk('[H L"X"]\n[M "a"]\ncss{ .z{ padding: calc(12px + var(--safe-b)); margin: calc(100% - 4px) } }', { minify: true });
    expect(css).toContain('calc(12px + var(--safe-b))');
    expect(css).toContain('calc(100% - 4px)');
    for (const m of css.matchAll(/calc\([^;}]*/g)) expect(m[0]).not.toMatch(/[\w)%]\+|\+[\w(]/);
  });

  it('accepte les apostrophes et les URL dans le texte de html{}', () => {
    const doc = mount(compileOk(`[M html{<p class="t">Chiffre d'affaires, voir https://mtrx.dev</p>} "suite"]`).js);
    expect(doc.querySelector('.t')?.textContent).toBe("Chiffre d'affaires, voir https://mtrx.dev");
    expect(doc.body.textContent).toContain('suite');
  });

  it('retire les annotations TypeScript des expressions affichées', () => {
    const src = `ts{ interface Order { id: number; paid: boolean } }\n$0: Order[] = [{id:1,paid:true},{id:2,paid:false}]\n[M =.n($0.filter((o: Order) => o.paid).length + " payée")]`;
    expect(mount(compileOk(src).js).querySelector('.n')?.textContent).toBe('1 payée');
  });

  it('dessine les icônes ic:<nom>, garde un nom accessible et ne livre que les icônes utilisées', () => {
    const res = compileOk('$0: num = 0\n[M !($0=1)"ic:plus Ajouter"]');
    const btn = mount(res.js).querySelector('main button')!;
    expect(btn.querySelector('svg path')).toBeTruthy();
    expect(btn.textContent?.trim()).toBe('Ajouter');
    expect(res.js).not.toContain('M9 22a1 1 0 1 0 0-2'); // icône "cart", absente de la source
    const html = renderMtrxToString('[M "ic:plus Ajouter"]');
    expect(html).toContain('<svg');
    expect(html).not.toContain('ic:plus');
  });

  it('lie une variable CSS dans un gabarit et garde les blocs voisins au même niveau', () => {
    const src = `$0: {n:str,pct:num}[] = [{n:"A",pct:40},{n:"B",pct:90}]
[M $0|*§1]
§1:{div.row>((div.who>span.name:.n)+div.bar["--h:"+it.pct+"%"])}`;
    const doc = mount(compileOk(src).js);
    const bars = [...doc.querySelectorAll<HTMLElement>('.bar')];
    expect(bars.map((b) => b.style.getPropertyValue('--h'))).toEqual(['40%', '90%']);
    expect(bars.every((b) => b.parentElement?.classList.contains('row'))).toBe(true);
  });

  it('formate les montants selon la langue de la page', () => {
    const js = compileOk('$0: num = 3850\n[M =.s(f$($0)) =.u(m$($0))]').js;
    const norm = (s?: string | null) => (s ?? '').replace(/\s/g, ' ');
    const doc = mount(js);
    expect(norm(doc.querySelector('.s')?.textContent)).toBe('+3 850,00 $');
    expect(norm(doc.querySelector('.u')?.textContent)).toBe('3 850,00 $');
  });

  it("n'imbrique aucun bloc voisin dans les lignes des tableaux de l'application M3E", () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../../../examples/m3e-application/app.mtrx'), 'utf-8');
    for (const line of src.split('\n').filter((l) => /^§\d+:\{/.test(l))) expect(line).not.toMatch(/\+div[^+(]*>\(/);
  });
});

describe('mtrx.config.json par application', () => {
  let dir: string;
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mtrx-config-'));
    fs.mkdirSync(path.join(dir, 'app'));
    fs.writeFileSync(path.join(dir, 'mtrx.config.json'), JSON.stringify({ title: 'Racine', port: 5000, entry: 'x.mtrx' }));
    fs.writeFileSync(path.join(dir, 'app/mtrx.config.json'), JSON.stringify({ title: 'App', port: 1, entry: 'y.mtrx' }));
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("applique le titre de l'application sans toucher au port ni à l'entrée", () => {
    const c = loadMtrxConfig(dir, { entry: 'app/main.mtrx' });
    expect([c.title, c.port, c.entry]).toEqual(['App', 5000, 'app/main.mtrx']);
    expect(loadMtrxConfig(dir).title).toBe('Racine');
  });
});
