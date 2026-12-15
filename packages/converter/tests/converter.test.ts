import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
// @ts-expect-error jsdom types are optional
import { JSDOM } from 'jsdom';
import { encode as encodeO200k } from 'gpt-tokenizer/encoding/o200k_base';
import { compileMtrx } from '@mtrx/compiler';
import { convertFileToMtrx, convertReactToMtrx, convertVueToMtrx } from '@mtrx/converter';

const ROOT_DIR = path.resolve(__dirname, '../../..');

function mountCompiled(js: string) {
  const dom = new JSDOM(
    '<!DOCTYPE html><html><head><meta name="color-scheme" content="light dark"></head><body><div id="app"></div></body></html>',
    { url: 'http://localhost:4173/' }
  );
  const exec =
    js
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
    exec
  );

  const mod = fn(
    dom.window,
    dom.window.document,
    dom.window.location,
    dom.window.localStorage,
    async () => ({ ok: true, json: async () => [] }),
    globalThis.AbortController,
    dom.window.HTMLElement,
    (dom.window as unknown as { HTMLDialogElement?: unknown }).HTMLDialogElement,
    undefined,
    globalThis.setTimeout,
    globalThis.clearTimeout
  ) as { mount: (s: string) => { signals: Record<string, { get(): unknown; set(v: unknown): void }>; unmount(): void }; styles: string };

  const app = mod.mount('#app');
  return { dom, app, styles: mod.styles };
}

function runTaskAppBehaviorAssertions(doc: Document, app: { unmount(): void }) {
  // 1. Initial 3 tasks & computed badge = "2 restantes"
  expect(doc.querySelectorAll('article.tx')).toHaveLength(3);
  expect(doc.querySelector('.badge')?.textContent?.trim()).toBe('2 restantes');
  expect(doc.querySelectorAll('article.tx.done')).toHaveLength(1);

  // 2. Add a new task via controlled input + "Ajouter" button -> 4 tasks, 3 restantes
  const addInput = doc.querySelector('input[placeholder="Nouvelle tâche..."]') as HTMLInputElement;
  addInput.value = 'Déployer en production';
  addInput.dispatchEvent(new doc.defaultView!.Event('input'));

  const addBtn = Array.from(doc.querySelectorAll('button') as NodeListOf<HTMLButtonElement>).find(
    (b) => b.textContent?.trim() === 'Ajouter'
  )!;
  addBtn.click();

  expect(doc.querySelectorAll('article.tx')).toHaveLength(4);
  expect(doc.querySelector('.badge')?.textContent?.trim()).toBe('3 restantes');

  // 3. Click first task to toggle done -> remaining drops to 2
  const firstCard = doc.querySelector('article.tx') as HTMLElement;
  firstCard.click();
  expect(doc.querySelector('.badge')?.textContent?.trim()).toBe('2 restantes');

  // 4. Filter by "Actives" -> only 2 tasks visible
  const activeBtn = Array.from(doc.querySelectorAll('button') as NodeListOf<HTMLButtonElement>).find(
    (b) => b.textContent?.trim() === 'Actives'
  )!;
  activeBtn.click();
  expect(doc.querySelectorAll('article.tx')).toHaveLength(2);

  // 5. Filter back to "Toutes" and delete first item via ✕ button -> 3 tasks left
  const allBtn = Array.from(doc.querySelectorAll('button') as NodeListOf<HTMLButtonElement>).find(
    (b) => b.textContent?.trim() === 'Toutes'
  )!;
  allBtn.click();
  expect(doc.querySelectorAll('article.tx')).toHaveLength(4);

  const delBtn = doc.querySelector('article.tx button.danger') as HTMLButtonElement;
  delBtn.click();
  expect(doc.querySelectorAll('article.tx')).toHaveLength(3);

  // 6. Toggle theme button ◑ -> updates dataset.theme
  const themeBtn = Array.from(doc.querySelectorAll('header button') as NodeListOf<HTMLButtonElement>).find(
    (b) => b.textContent?.trim() === '◑'
  )!;
  const beforeTheme = doc.documentElement.dataset.theme;
  themeBtn.click();
  expect(doc.documentElement.dataset.theme).not.toBe(beforeTheme);

  app.unmount();
}

describe('Vue 3 (TS) & React (TSX) → MTRX Converters', () => {
  it('converts examples/vue3-demo/TaskApp.vue to MTRX, compiles strictly, and matches runtime behavior identically', () => {
    const vuePath = path.join(ROOT_DIR, 'examples/vue3-demo/TaskApp.vue');
    const origSrc = fs.readFileSync(vuePath, 'utf-8');

    const conv = convertFileToMtrx(vuePath);
    expect(conv.framework).toBe('vue3');
    expect(conv.mtrx).toContain('@1{');
    expect(conv.mtrx).toContain('@w>=768{');
    expect(conv.mtrx).toContain('@h<=580{');

    const compiled = compileMtrx(conv.mtrx, { strictTypeCheck: true });
    expect(compiled.diagnostics).toEqual([]);
    expect(compiled.ok).toBe(true);
    expect(compiled.output!.js).not.toContain('innerHTML');

    // Verify BPE token savings
    expect(encodeO200k(conv.mtrx).length).toBeLessThan(encodeO200k(origSrc).length);

    const { dom, app } = mountCompiled(compiled.output!.js);
    runTaskAppBehaviorAssertions(dom.window.document, app);
  });

  it('converts examples/react-demo/TaskApp.tsx (+ CSS) to MTRX, compiles strictly, and matches runtime behavior identically', () => {
    const reactPath = path.join(ROOT_DIR, 'examples/react-demo/TaskApp.tsx');
    const reactCss = fs.readFileSync(path.join(ROOT_DIR, 'examples/react-demo/TaskApp.css'), 'utf-8');
    const origCombined = fs.readFileSync(reactPath, 'utf-8') + '\n' + reactCss;

    const conv = convertFileToMtrx(reactPath);
    expect(conv.framework).toBe('react');
    expect(conv.mtrx).toContain('@1{');
    expect(conv.mtrx).toContain('@w>=768{');
    expect(conv.mtrx).toContain('@h<=580{');

    const compiled = compileMtrx(conv.mtrx, { strictTypeCheck: true });
    expect(compiled.diagnostics).toEqual([]);
    expect(compiled.ok).toBe(true);
    expect(compiled.output!.js).not.toContain('innerHTML');

    // Verify BPE token savings
    expect(encodeO200k(conv.mtrx).length).toBeLessThan(encodeO200k(origCombined).length);

    const { dom, app } = mountCompiled(compiled.output!.js);
    runTaskAppBehaviorAssertions(dom.window.document, app);
  });

  it('réécrit les démos avec la syntaxe dense', () => {
    for (const file of ['examples/vue3-demo/TaskApp.vue', 'examples/react-demo/TaskApp.tsx']) {
      const { mtrx, warnings } = convertFileToMtrx(path.join(ROOT_DIR, file));
      expect(warnings).toEqual([]);
      expect(mtrx).toContain('C$filter["all":"Toutes","active":"Actives","done":"Faites"]');
      expect(mtrx).toContain('!~isDark->:root"◑"');
      expect(mtrx).toContain('$tasks=up($tasks,id,t=>({done:!t.done}))');
      expect(mtrx).toContain('}:"Aucune tâche correspondante."');
      expect(mtrx).not.toMatch(/html\{|⌨|⚡|§/);
      // The committed demo is the converter's own output
      expect(fs.readFileSync(path.join(ROOT_DIR, file.replace(/\.\w+$/, '.mtrx')), 'utf-8')).toBe(mtrx);
    }
  });
});

describe('Composants réalistes', () => {
  const open = (file: string) => {
    const conv = convertFileToMtrx(path.join(__dirname, 'fixtures', file));
    const compiled = compileMtrx(conv.mtrx, { strictTypeCheck: true });
    expect(compiled.diagnostics).toEqual([]);
    const { dom, app } = mountCompiled(compiled.output!.js);
    const doc = dom.window.document as Document;
    const $ = (sel: string) => doc.querySelector(sel) as HTMLInputElement;
    const shown = (e: Element | null): boolean => !e || ((e as HTMLElement).style.display !== 'none' && shown(e.parentElement));
    const text = (sel: string) => [...doc.querySelectorAll(sel)].filter(shown).map((e) => e.textContent!.replace(/\s+/g, ' ').trim());
    const button = (label: string) => [...doc.querySelectorAll('button')].find((b) => b.textContent === label)!;
    const type = (sel: string, value: string) => {
      $(sel).value = value;
      $(sel).dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    };
    const key = (sel: string, name: string) => $(sel).dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: name, bubbles: true }));
    const keyup = (sel: string, name: string) => $(sel).dispatchEvent(new dom.window.KeyboardEvent('keyup', { key: name, bubbles: true }));
    return { ...conv, app, $, text, button, type, key, keyup, storage: dom.window.localStorage as Storage };
  };

  it('React : formulaire, liste, index, styles, tableau, recherche, sauvegarde', () => {
    const { app, $, text, button, type, key, storage, mtrx, warnings } = open('Shop.tsx');
    expect(warnings).toEqual([]);
    expect(mtrx).toContain('=$filtered=($items.filter(i=>has([i.name,i.cat],$search)))');
    expect(text('h1')).toEqual(['Panier (0)']);
    expect(text('.stats')).toEqual(['1 en stock, total : 6.00 $']);
    expect(text('li a')).toEqual(['1. Pomme', '2. Carotte']);
    expect($('li').className).toBe('row');
    expect([...app.signals.$items.get() as unknown[]]).toHaveLength(2);
    expect($('.bar').style.width).toBe('30%');
    expect($('.bar').style.marginTop).toBe('4px');

    button('+').click();
    expect(text('h1')).toEqual(['Panier (1)']);
    expect(text('.ctl span')[0]).toBe('4 × 2.00 $');
    expect(JSON.parse(storage.getItem('shop')!)[0].qty).toBe(4);

    button('Ajouter').click();
    expect(button('Enregistrer').disabled).toBe(true);
    type('input[placeholder="Nom"]', 'Poire');
    expect(button('Enregistrer').disabled).toBe(false);
    type('input[placeholder="Prix"]', '5');
    key('input[placeholder="Prix"]', 'Enter');
    expect(text('tbody td:first-child')).toEqual(['Pomme', 'Carotte', 'Poire']);
    expect(text('tbody td.num')[2]).toBe('5.00 $');
    expect(app.signals['~open'].get()).toBe(false);

    type('input[placeholder="Chercher"]', 'legu');
    expect(text('li a')).toEqual(['1. Carotte']);
    type('input[placeholder="Chercher"]', 'zzz');
    expect(text('.list')[0]).toContain('Rien pour « zzz »');
    key('input[placeholder="Chercher"]', 'Escape');
    expect($('input[placeholder="Chercher"]').value).toBe('');
    expect(text('li a')).toHaveLength(3);
    button('Retirer').click();
    expect(text('li a')).toEqual(['1. Carotte', '2. Poire']);
    app.unmount();
  });

  it('Vue : v-else, reactive, push, v-show, modificateurs, v-model imbriqué', async () => {
    const { app, $, text, button, type, key, keyup, storage, warnings } = open('Todo.vue');
    expect(warnings).toEqual([]);
    expect(text('h2')).toEqual(['Liste de Ana (2)']);
    expect(text('section')).toEqual(['Vue liste, reste 0']);
    expect(app.signals.$todos.get()).toEqual([]);

    type('input[placeholder="À faire"]', 'Pain');
    keyup('input[placeholder="À faire"]', 'Escape');
    expect($('input[placeholder="À faire"]').value).toBe('');
    type('input[placeholder="À faire"]', 'Lait');
    button('Ajouter').click();
    expect(text('li')).toEqual(['Lait par Anafaità faire']);
    expect([...$('li').querySelectorAll('em')].map((e) => (e as HTMLElement).style.display)).toEqual(['none', '']);
    expect($('li').className).toBe('item first');
    expect(text('section')).toEqual(['Vue liste, reste 1']);
    $('li input').click();
    expect($('li').className).toBe('item done first');
    expect($('li input').checked).toBe(true);
    expect(JSON.parse(storage.getItem('todos')!)[0].done).toBe(true);

    button('Agrandir').click();
    expect(text('h2')).toEqual(['Liste de Ana! (3)']);
    type('.own', 'Léo');
    expect(text('h2')).toEqual(['Liste de Léo (3)']);
    expect(button('Stats').disabled).toBe(true);
    app.signals['~urgent'].set(true);
    button('Stats').click();
    expect(text('section')).toEqual(['Stats']);
    button('Plus tard').click();
    await new Promise((r) => setTimeout(r, 80));
    expect(text('section')).toEqual(['À propos']);
    expect(text('.ready')).toEqual(['Prêt {a}']);
    void key;
    app.unmount();
  });

  it('signale ce qui n\'est pas repris au lieu de le perdre en silence', () => {
    const react = convertReactToMtrx(`import {useState,useContext} from 'react';
function Badge({n}:{n:number}){return <b>{n}</b>}
export default function App(){
  const theme=useContext(Theme); const [a,setA]=useState(1);
  return <main><Badge n={a}/><ul>{[1].map(x=><li onMouseEnter={()=>setA(x)}>{[2].map(y=><i>{y}</i>)}</li>)}</ul></main>
}`);
    const all = react.warnings.join('\n');
    for (const word of ['Badge', 'useContext', 'mouseenter', 'Liste imbriquée']) expect(all).toContain(word);
    const vue = convertVueToMtrx(`<script setup lang="ts">
import {ref} from 'vue'
const props=defineProps<{a:string}>(); const l=ref([{id:1,ok:false}])
function f(){ const t=l.value[0]; t.ok=true }
</script><template><div v-html="l"></div></template>`);
    for (const word of ['defineProps', 'sur place', 'v-html']) expect(vue.warnings.join('\n')).toContain(word);
  });
});
