import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { compileMtrx, formatMtrx } from '@mtrx/compiler';
import { MtrxLanguageServer } from '../../vscode-mtrx/src/lsp.js';

const ROOT = path.resolve(__dirname, '../../..');
const fmt = (src: string, indent?: number) => {
  const res = formatMtrx(src, { indent });
  expect(res.error).toBeNull();
  expect(formatMtrx(res.code, { indent }).code).toBe(res.code); // stable
  return res.code;
};

function mtrxFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? mtrxFiles(p) : p.endsWith('.mtrx') ? [p] : [];
  });
}

describe('Formateur MTRX', () => {
  it('indente zones, fonctions et chaînages de 3 espaces', () => {
    const src = `fn csv(){
const rows=$list.map((o: Order) =>
[o.id]
.map((c: unknown) => '"' + String(c).split('"').join('""') + '"')
.join(",")
);
  try { ~open=1 } catch {}
}


[V/home
[G.card
.muted"Titre"
]
]`;
    expect(fmt(src)).toBe(`fn csv(){
   const rows = $list.map((o: Order) =>
      [o.id]
         .map((c: unknown) => '"' + String(c).split('"').join('""') + '"')
         .join(",")
   );
   try { ~open = 1 } catch {}
}

[V/home
   [G.card
      .muted"Titre"
   ]
]
`);
  });

  it('respecte une autre largeur et les fins de ligne Windows', () => {
    expect(fmt('[M\r\n"a"\r\n]\r\n', 2)).toBe('[M\r\n  "a"\r\n]\r\n');
  });

  it('indente html{} et css{} selon leurs balises et accolades', () => {
    expect(fmt(`[M
html{
<div class="a">
<img src="x.png">
<p>L'été</p>
<input
type="text"
/>
</div>
}
]
css{
.a{
transition:color 1s,
opacity 1s;
}
.b,
.c{color:red}
}`)).toBe(`[M
   html{
      <div class="a">
         <img src="x.png">
         <p>L'été</p>
         <input
            type="text"
         />
      </div>
   }
]
css{
   .a{
      transition:color 1s,
         opacity 1s;
   }
   .b,
   .c{color:red}
}
`);
  });

  it('ne touche ni aux chaînes multi-lignes ni aux lignes denses', () => {
    const src = 'ts{\n   const t = `a\n b  \n\n\n  ${1}\n`;\n}\nfn f(a:num){const b=a;if(!b)return;$x=b}\n';
    expect(fmt(src)).toBe(src);
  });

  it('laisse intact un fichier dont une parenthèse ou une chaîne reste ouverte', () => {
    for (const src of ['[M\n"a"', '[M\n"a]\n', 'fn f(){\n  if (1) {\n}', '[M ]\n]']) {
      const res = formatMtrx(src);
      expect(res.error).toBeTruthy();
      expect(res.code).toBe(src);
    }
  });

  it('ne change pas le résultat compilé des exemples', () => {
    const norm = (s?: string) => (s ?? '').replace(/(\\n|\s)+/g, ' ');
    for (const file of [...mtrxFiles(path.join(ROOT, 'examples')), ...mtrxFiles(path.join(ROOT, 'benchmarks'))]) {
      const src = fs.readFileSync(file, 'utf-8');
      const opts = { strictTypeCheck: false, baseDir: path.dirname(file) };
      const before = compileMtrx(src, opts).output!;
      const after = compileMtrx(fmt(src, 5), opts).output!;
      for (const k of ['js', 'css', 'html'] as const) expect(norm(after[k]) === norm(before[k]), `${file} ${k}`).toBe(true);
    }
  });

  it('répond aux demandes de formatage du LSP', () => {
    const lsp = new MtrxLanguageServer();
    const ask = (text: string) => {
      const textDocument = { uri: 'untitled:a', text };
      lsp.handleMessage({ jsonrpc: '2.0', method: 'textDocument/didOpen', params: { textDocument } });
      return lsp.handleMessage({ jsonrpc: '2.0', id: 1, method: 'textDocument/formatting', params: { textDocument, options: {} } })[0];
    };
    expect(ask('[M\n"a"\n]\n').result).toEqual([
      { range: { start: { line: 0, character: 0 }, end: { line: 3, character: 0 } }, newText: '[M\n   "a"\n]\n' },
    ]);
    expect(ask('[M "a"]\n').result).toEqual([]);
    expect(ask('[M').error?.message).toContain('not closed');
  });

  it("démarre le serveur à travers le lien symbolique d'installation", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mtrx-ext-'));
    const link = path.join(dir, 'ext');
    fs.symlinkSync(path.join(ROOT, 'packages/vscode-mtrx'), link, 'dir');
    const proc = spawn(path.join(ROOT, 'node_modules/.bin/tsx'), [path.join(link, 'src/lsp.ts')]);
    try {
      const msg = '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}';
      const reply = new Promise<string>((resolve, reject) => {
        proc.stdout.once('data', (d) => resolve(String(d)));
        proc.once('exit', () => reject(new Error('serveur arrêté sans répondre')));
      });
      proc.stdin.write(`Content-Length: ${msg.length}\r\n\r\n${msg}`);
      expect(await reply).toContain('documentFormattingProvider');
    } finally {
      proc.kill();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 20000);
});
