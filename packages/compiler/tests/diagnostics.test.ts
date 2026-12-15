import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { compileMtrx } from '@mtrx/compiler';
import { MtrxLanguageServer } from '../../vscode-mtrx/src/lsp.js';

type Diag = { message: string; range: { start: { line: number; character: number }; end: { character: number } } };

/** Compiles `src` and returns the source text found at each reported error, as `line:text`. */
function errorSpots(src: string): string[] {
  return compileMtrx(src, { strictTypeCheck: true }).diagnostics.map((d) => {
    const line = src.split('\n')[d.location.line - 1];
    return `${d.location.line}:${/^[$~]?[\w]+|^./.exec(line.slice(d.location.column - 1))?.[0]}`;
  });
}

describe('Position des erreurs TypeScript', () => {
  it('souligne le code fautif dans la source, pas dans le fichier généré', () => {
    expect(errorSpots('$n: num = 1\n\n$s: str = 42\n[M "a"]')).toEqual(['3:42']);
    expect(errorSpots('$n: num = 1\nfn f(a: num): num {\n   const b = a;\n   $n = oops + b;\n   return b;\n}\n[M "a"]')).toEqual(['4:oops']);
    expect(errorSpots('$n: num = 1\n[M "a"]\nts{\n   const ok = 1;\n   $n = "texte";\n}')).toEqual(['5:$n']);
    expect(errorSpots('$n: num = 1\n=$d = ($n.foo)\n[M "a"]')).toEqual(['2:foo']);
    expect(errorSpots('$l: {t:str}[] = []\n[M $l|*§1]\n\n§1:{div>h3:.titre}')).toEqual(['4:titre']);
  });

  it('vérifie les paramètres passés aux composants, même depuis un autre composant ou une carte M3', () => {
    const kpi = 'C Kpi(label: str, val: num) { [G =(label) =(val)] }\n';
    expect(errorSpots(`${kpi}[M <Kpi("Total", 3)>]`)).toEqual([]);
    expect(errorSpots(`${kpi}[M\n   <Kpi("Total", "trois")>\n]`)).toEqual(['3:"']);
    expect(errorSpots(`${kpi}$n: num = 1\n[M\n   [M3.card <Kpi($n, 3)>]\n]`)).toEqual(['4:$n']);
    expect(errorSpots(`${kpi}[M\n   <Kpi("Total")>\n]`)[0]).toMatch(/^3:/);
    expect(errorSpots(`${kpi}C Duo(t: str) { [G <Kpi(t, 1)>] }\n[M <Duo("a")>]`)).toEqual([]);
    expect(errorSpots(`${kpi}C Duo(t: str) {\n   [G <Kpi(t, t)>]\n}\n[M <Duo("a")>]`)).toEqual(['3:t']);
  });

  it('vérifie le code et la réponse des routes api', () => {
    const route = (type: string, body: string) => `T Note { id: num }\n$n: Note[] = []\n[M "a"]\napi GET /api/notes<${type}> => {\n   ${body}\n}`;
    expect(errorSpots(route('Note[]', 'return [{ id: 1 }];'))).toEqual([]);
    expect(errorSpots(route('Note[]', 'const r = await Promise.resolve(Number(req.query.id)); return [{ id: r }];'))).toEqual([]);
    expect(errorSpots(route('Note[]', 'return [{ id: "x" }];'))).toEqual(['5:id']);
    expect(errorSpots(route('any', 'return inconnu;'))).toEqual(['5:inconnu']);
    expect(errorSpots('$n: num = 1\n[M "a"]\napi GET /api/x<num> => "texte"')[0]).toMatch(/^3:/);
  });

  it('nomme les signaux comme dans la source', () => {
    const [d] = compileMtrx('$s: str = ""\nfn f() {\n   const x: num = $s;\n}\nT A = {a: num}\nfn g(): A { return $ss }\n[M "a"]').diagnostics;
    expect(d.message).not.toMatch(/_[sb]_/);
  });
});

describe('Diagnostics de modules importés', () => {
  let dir: string;
  let lsp: MtrxLanguageServer;
  const uri = (f: string) => pathToFileURL(path.join(dir, f)).href;
  const open = (f: string, text = fs.readFileSync(path.join(dir, f), 'utf-8')) =>
    Object.fromEntries(
      lsp
        .handleMessage({ jsonrpc: '2.0', method: 'textDocument/didOpen', params: { textDocument: { uri: uri(f), text } } })
        .map((r) => r.params as { uri: string; diagnostics: Diag[] })
        .map((p) => [path.basename(p.uri), p.diagnostics])
    );

  beforeEach(() => {
    dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mtrx-diag-')));
    lsp = new MtrxLanguageServer();
    fs.writeFileSync(path.join(dir, 'package.json'), '{}');
    fs.mkdirSync(path.join(dir, 'lib'));
    fs.writeFileSync(path.join(dir, 'app.mtrx'), 'use "./models.mtrx"\nuse "./lib/api.mtrx"\n[M =($total)]');
    fs.writeFileSync(path.join(dir, 'models.mtrx'), 'T Item { id: num }\n$items: Item[] = []');
    fs.writeFileSync(path.join(dir, 'lib/api.mtrx'), '=$total = ($items.length)\nfn first(): Item {\n   return $items[0];\n}');
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("n'invente pas d'erreurs sur les types et signaux déclarés dans un fichier voisin", () => {
    expect(open('lib/api.mtrx')).toEqual({ 'api.mtrx': [] });
    expect(open('models.mtrx')).toEqual({ 'models.mtrx': [], 'api.mtrx': [] });
  });

  it('affiche chaque erreur dans son fichier, et la signale sur la ligne use', () => {
    open('app.mtrx');
    const bad = '=$total = ($items.length)\nfn first(): Item {\n   return $items[0].nom;\n}';
    const res = open('lib/api.mtrx', bad);
    expect(res['api.mtrx']).toHaveLength(1);
    expect(res['api.mtrx'][0].range.start).toEqual({ line: 2, character: 20 });
    expect(res['api.mtrx'][0].range.end.character).toBe(23);
    expect(res['app.mtrx']).toHaveLength(1);
    expect(res['app.mtrx'][0].range.start.line).toBe(1);
    expect(open('lib/api.mtrx')).toEqual({ 'api.mtrx': [], 'app.mtrx': [] });
  });

  it('oublie le texte non enregistré quand le fichier est fermé', () => {
    open('models.mtrx', 'T Item { id: num }');
    expect(open('lib/api.mtrx')['api.mtrx'].length).toBeGreaterThan(0);
    lsp.handleMessage({ jsonrpc: '2.0', method: 'textDocument/didClose', params: { textDocument: { uri: uri('models.mtrx') } } });
    expect(open('lib/api.mtrx')['api.mtrx']).toEqual([]);
  });
});
