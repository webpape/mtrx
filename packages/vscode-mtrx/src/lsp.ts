#!/usr/bin/env node
/**
 * MTRX v3.0 Language Server Protocol (LSP) Server — Zero External Dependencies
 * Supports:
 *  - Live Diagnostics (Lexer, Parser, Missing Endpoints/Templates/Components, Strict TypeScript)
 *  - Formatting (3 spaces by default)
 *  - Autocompletion (All 37 <m3-*> Material 3 Expressive tags, MTRX zones, persistence, stdlib helpers)
 *  - Rich Hover Documentation (Signals, Viewport signals, Persistence, Validation, M3E components)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { compileMtrx, formatMtrx, DEFAULT_INDENT } from '@mtrx/compiler';
import type { MtrxDiagnostic } from '@mtrx/compiler';
import { M3E_COMPONENT_TAGS } from '@mtrx/m3-expressive';

export interface LspMessage {
  jsonrpc: '2.0';
  id?: number | string;
  method?: string;
  params?: Record<string, unknown>;
}

export interface LspResponse {
  jsonrpc: '2.0';
  id?: number | string;
  result?: unknown;
  error?: { code: number; message: string };
  method?: string;
  params?: unknown;
}

const HOVER_DOCS: Record<string, string> = {
  use: '`use m3e{seed:#hex}` loads Google Material 3 Expressive (auto tree-shaken). `use "./file.mtrx"` imports another MTRX module.',
  api: '`api GET /path<Type> => { ... }` declares a co-located full-stack backend route served in dev HMR and SSR/Edge production builds.',
  C: '`C Name(a:str, b:num){ ... }` declares a typed reusable MTRX component instantiated with `<Name(arg1, arg2)>`.',
  '$vw': 'Built-in reactive viewport width signal (`number`, pixels), synced with `resize` and `visualViewport`.',
  '$vh': 'Built-in reactive viewport height signal (`number`, pixels), synced with `resize` and `visualViewport`.',
  '$bp': 'Built-in reactive breakpoint signal (`"xs" | "sm" | "md" | "lg" | "xl"`).',
  '@local': '1-operator `localStorage` persistence: hydrates on load and saves reactively on change.',
  '@idb': '1-operator `IndexedDB` persistence: async hydration and reactive writes to `mtrx_idb`.',
  '@url': '1-operator URL query-string sync via `URLSearchParams` + `history.replaceState`.',
  err: '`err("$n")` returns the live validation error string (`""` when valid) for a validated signal.',
  valid: '`valid("$n")` returns `true` when signal `$n` satisfies its schema constraints (`[req,min=...,email]`).',
  validAll: '`validAll()` returns `true` when all validated signals in the program are valid.',
  sum: '`sum(arr, pick?)` sums numbers or mapped values from an array.',
  grp: '`grp(arr, keyFn, valFn)` groups and aggregates numeric totals by key.',
  rm: '`rm(arr, id)` returns a new array without items matching `.id === id`.',
  has: '`has(text, query)` performs null-safe case-insensitive substring matching.',
  up: '`up(list, id | ids, patch)` returns the list with matching items patched (`patch` is an object or `item => object`).',
  tog: '`tog(list, x)` adds `x` to the list, or removes it when already present.',
  ini: '`ini(name)` returns the initials of a name.',
  hue: '`hue(text)` gives a stable avatar colour: `.av[hue(it.name)]:.(ini(it.name))`.',
  csv: '`csv(file, rows)` downloads an array of objects as a CSV file.',
  wait: '`wait(ms)` resolves after a delay: `await wait(300)`.',
  f$: '`f$(n)` formats a signed currency amount in the page locale (`+12,50 $` / `-4,50 $`).',
  m$: '`m$(n, cur?)` formats an unsigned currency amount in the page locale (`1 250,00 $`).',
  setM3Seed: '`setM3Seed("#hex")` dynamically updates `--md-seed` and regenerates the entire Material 3 Expressive OKLCH tonal palette.',
};

const COMPLETION_ITEMS = [
  { label: 'use m3e{seed:#6750a4}', kind: 14, detail: 'Google Material 3 Expressive (auto tree-shaken)' },
  { label: 'use "./component.mtrx"', kind: 14, detail: 'Import multi-file MTRX module' },
  { label: 'api GET /api/items<Item[]> => { return []; }', kind: 15, detail: 'Co-located full-stack API route' },
  { label: 'C Component(title:str){ [.card "{title}"] }', kind: 7, detail: 'Typed reusable MTRX component' },
  { label: '@local', kind: 14, detail: 'Persist signal in localStorage' },
  { label: '@idb', kind: 14, detail: 'Persist signal in IndexedDB' },
  { label: '@url', kind: 14, detail: 'Sync signal with URL query string' },
  { label: '$vw', kind: 6, detail: 'Reactive viewport width (px)' },
  { label: '$vh', kind: 6, detail: 'Reactive viewport height (px)' },
  { label: '$bp', kind: 6, detail: 'Reactive breakpoint (xs|sm|md|lg|xl)' },
  { label: 'err("$0")', kind: 3, detail: 'Get live validation error message for signal' },
  { label: 'validAll()', kind: 3, detail: 'True if all validated signals are valid' },
  { label: 'sum(arr, x => x.val)', kind: 3, detail: 'MTRX stdlib sum helper' },
  { label: 'has(text, query)', kind: 3, detail: 'MTRX stdlib case-insensitive search' },
  { label: 'rm(arr, id)', kind: 3, detail: 'MTRX stdlib remove-by-id helper' },
  { label: 'up(arr, id, {})', kind: 3, detail: 'Patch items by id' },
  { label: 'tog(arr, x)', kind: 3, detail: 'Add or remove a value' },
  { label: 'ini(name)', kind: 3, detail: 'Initials of a name' },
  { label: 'hue(text)', kind: 3, detail: 'Stable avatar colour' },
  { label: 'csv("export.csv", rows)', kind: 3, detail: 'Download rows as CSV' },
  { label: 'wait(300)', kind: 3, detail: 'Await a delay in ms' },
  { label: '|*T{"Nom":.name,"Total".num:.total}', kind: 15, detail: 'Sortable table, cards on mobile' },
  { label: '|*{article.card>h3:.title}:"Vide"', kind: 15, detail: 'List with inline template and empty state' },
  { label: '|s(it.date,1)', kind: 15, detail: 'Sort a list (1 = descending)' },
  { label: '|p(10)', kind: 15, detail: 'Paginate a list' },
  { label: 'setM3Seed("#be185d")', kind: 3, detail: 'Change M3 Expressive dynamic color seed' },
  ...M3E_COMPONENT_TAGS.map((tag) => ({
    label: `<${tag}></${tag}>`,
    kind: 10,
    detail: `Material 3 Expressive Web Component (${tag})`,
  })),
];

export class MtrxLanguageServer {
  private readonly documents = new Map<string, string>();

  public handleMessage(msg: LspMessage): LspResponse[] {
    const responses: LspResponse[] = [];

    if (msg.method === 'initialize') {
      responses.push({
        jsonrpc: '2.0',
        id: msg.id,
        result: {
          capabilities: {
            textDocumentSync: 1,
            completionProvider: { triggerCharacters: ['<', '@', '$', '.'] },
            hoverProvider: true,
            documentFormattingProvider: true,
          },
          serverInfo: { name: 'mtrx-lsp', version: '3.0.0' },
        },
      });
      return responses;
    }

    if (msg.method === 'textDocument/didOpen' || msg.method === 'textDocument/didChange') {
      const td = msg.params?.textDocument as { uri?: string; text?: string } | undefined;
      const changes = msg.params?.contentChanges as Array<{ text: string }> | undefined;
      const uri = td?.uri ?? '';
      this.documents.set(uri, td?.text ?? changes?.[changes.length - 1]?.text ?? '');
      return this.diagnose(uri);
    }

    if (msg.method === 'textDocument/didClose') {
      this.documents.delete((msg.params?.textDocument as { uri?: string } | undefined)?.uri ?? '');
      return responses;
    }

    if (msg.method === 'textDocument/completion') {
      responses.push({
        jsonrpc: '2.0',
        id: msg.id,
        result: { isIncomplete: false, items: COMPLETION_ITEMS },
      });
      return responses;
    }

    if (msg.method === 'textDocument/hover') {
      const td = msg.params?.textDocument as { uri?: string } | undefined;
      const pos = msg.params?.position as { line: number; character: number } | undefined;
      const text = td?.uri ? this.documents.get(td.uri) ?? '' : '';
      const word = pos ? extractWordAt(text, pos.line, pos.character) : '';

      let doc = HOVER_DOCS[word];
      if (!doc && M3E_COMPONENT_TAGS.includes(word as (typeof M3E_COMPONENT_TAGS)[number])) {
        doc = `**Material 3 Expressive Component** \`<${word}>\` — Zero-dependency native Web Component with dynamic OKLCH color & spring physics.`;
      }
      if (!doc && /^[$~]\d+$/.test(word)) {
        const res = compileMtrx(text, { strictTypeCheck: false });
        const init = res.program.signalInits.find(
          (s) => `${s.signal.kind === 'val' ? '$' : '~'}${s.signal.id}` === word
        );
        doc = `**MTRX Reactive Signal** \`${word}\`${init?.typeAnnotation ? `: \`${init.typeAnnotation}\`` : ''}${init?.persist ? ` (persisted via \`@${init.persist.target}\`)` : ''}`;
      }

      responses.push({
        jsonrpc: '2.0',
        id: msg.id,
        result: doc ? { contents: { kind: 'markdown', value: doc } } : null,
      });
      return responses;
    }

    if (msg.method === 'textDocument/formatting') {
      const uri = (msg.params?.textDocument as { uri?: string } | undefined)?.uri ?? '';
      const tabSize = (msg.params?.options as { tabSize?: number } | undefined)?.tabSize;
      const text = this.documents.get(uri) ?? '';
      const { code, error } = formatMtrx(text, { indent: tabSize ?? DEFAULT_INDENT });
      if (error) {
        responses.push({ jsonrpc: '2.0', id: msg.id, error: { code: -32803, message: error } });
      } else {
        const lines = text.split('\n');
        const end = { line: lines.length - 1, character: lines[lines.length - 1].length };
        const edits = code === text ? [] : [{ range: { start: { line: 0, character: 0 }, end }, newText: code }];
        responses.push({ jsonrpc: '2.0', id: msg.id, result: edits });
      }
      return responses;
    }

    if (msg.method === 'shutdown') {
      responses.push({ jsonrpc: '2.0', id: msg.id, result: null });
    }

    return responses;
  }

  private textOf(file: string): string | undefined {
    return this.documents.get(pathToFileURL(file).href) ?? (fs.existsSync(file) ? fs.readFileSync(file, 'utf-8') : undefined);
  }

  /**
   * Checks a document within its application: a module imported with `use "./x.mtrx"` relies on types and signals
   * declared by its siblings, so the file importing it is what gets compiled. Refreshes every open file involved.
   */
  private diagnose(uri: string): LspResponse[] {
    const isFile = uri.startsWith('file://');
    const file = isFile ? fileURLToPath(uri) : '';
    const entry = isFile ? findEntry(file, (f) => this.textOf(f)) : '';
    const res = compileMtrx(isFile ? this.textOf(entry) ?? '' : this.documents.get(uri) ?? '', {
      strictTypeCheck: true,
      baseDir: isFile ? path.dirname(entry) : undefined,
      readOverlay: (f) => this.documents.get(pathToFileURL(f).href),
    });
    if (!isFile) return [publish(uri, this.documents.get(uri) ?? '', res.diagnostics)];

    const byFile = new Map<string, MtrxDiagnostic[]>([[entry, []]]);
    for (const f of res.importedFiles) byFile.set(f, []);
    for (const d of res.diagnostics) byFile.get(d.location.file ?? entry)?.push(d);
    // An error in an imported module is also signalled on the line importing it.
    const summaries = res.program.uses.flatMap((u) => {
      if (!u.isFileImport) return [];
      const importer = u.loc.file ?? entry;
      const count = byFile.get(path.resolve(path.dirname(importer), u.lib))?.filter((d) => d.severity === 'error').length;
      return count
        ? [{ importer, d: { code: 'MTRX_IMPORT_002', severity: 'error' as const, message: `${count} erreur(s) dans ${u.lib}`, location: u.loc } }]
        : [];
    });
    for (const { importer, d } of summaries) byFile.get(importer)?.push(d);

    return [...byFile]
      .map(([f, diags]) => ({ u: f === file ? uri : pathToFileURL(f).href, diags }))
      .filter(({ u }) => this.documents.has(u))
      .map(({ u, diags }) => publish(u, this.documents.get(u)!, diags));
  }
}

function publish(uri: string, text: string, diagnostics: MtrxDiagnostic[]): LspResponse {
  const lines = text.split(/\r?\n/);
  return {
    jsonrpc: '2.0',
    method: 'textDocument/publishDiagnostics',
    params: {
      uri,
      diagnostics: diagnostics.map((d) => {
        const line = Math.max(0, d.location.line - 1);
        const start = Math.max(0, d.location.column - 1);
        const word = /^[$~]?[\w$-]+/.exec((lines[line] ?? '').slice(start))?.[0].length ?? 1;
        return {
          range: { start: { line, character: start }, end: { line, character: start + word } },
          severity: d.severity === 'error' ? 1 : 2,
          code: d.code,
          source: 'mtrx',
          message: d.hint ? `${d.message}\n${d.hint}` : d.message,
        };
      }),
    },
  };
}

/** Follows `use "./x.mtrx"` upwards from a module to the application that imports it (itself if none does). */
function findEntry(file: string, read: (file: string) => string | undefined): string {
  const files = projectFiles(file);
  const importers = new Map<string, string>();
  for (const f of files) {
    for (const m of (read(f) ?? '').matchAll(/^[ \t]*use\s+"([^"]+\.mtrx)"/gm)) {
      const target = path.resolve(path.dirname(f), m[1]);
      if (!importers.has(target)) importers.set(target, f);
    }
  }
  const seen = new Set<string>();
  let entry = file;
  while (importers.has(entry) && !seen.has(entry)) {
    seen.add(entry);
    entry = importers.get(entry)!;
  }
  return entry;
}

/** The .mtrx files of the project (nearest package.json or .git), or those next to `file` outside a project. */
function projectFiles(file: string): string[] {
  let root = path.dirname(file);
  const isRoot = (d: string) => fs.existsSync(path.join(d, 'package.json')) || fs.existsSync(path.join(d, '.git'));
  while (!isRoot(root) && path.dirname(root) !== root) root = path.dirname(root);
  const recursive = isRoot(root);
  const out: string[] = [];
  const walk = (dir: string) => {
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {}
    for (const e of entries) {
      if (e.isFile() && e.name.endsWith('.mtrx')) out.push(path.join(dir, e.name));
      else if (recursive && e.isDirectory() && e.name !== 'node_modules' && !e.name.startsWith('.')) walk(path.join(dir, e.name));
    }
  };
  walk(recursive ? root : path.dirname(file));
  return out;
}

function extractWordAt(text: string, line: number, character: number): string {
  const lines = text.split(/\r?\n/);
  const ln = lines[line] ?? '';
  let start = character;
  let end = character;
  while (start > 0 && /[a-zA-Z0-9_$-]/.test(ln[start - 1])) start--;
  if (start > 0 && (ln[start - 1] === '@' || ln[start - 1] === '~')) start--;
  while (end < ln.length && /[a-zA-Z0-9_-]/.test(ln[end])) end++;
  return ln.slice(start, end);
}

// Start JSON-RPC stdio loop when run directly as `mtrx-lsp`
// (editors launch it through the symlink made by install.mjs, hence realpath).
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const server = new MtrxLanguageServer();
  let buffer = Buffer.alloc(0);

  const send = (payload: LspResponse) => {
    const json = JSON.stringify(payload);
    const bytes = Buffer.byteLength(json, 'utf-8');
    process.stdout.write(`Content-Length: ${bytes}\r\n\r\n${json}`);
  };

  process.stdin.on('data', (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (true) {
      const headerEnd = buffer.indexOf('\r\n\r\n');
      if (headerEnd === -1) break;
      const header = buffer.slice(0, headerEnd).toString('ascii');
      const m = /Content-Length:\s*(\d+)/i.exec(header);
      if (!m) break;
      const len = parseInt(m[1], 10);
      const total = headerEnd + 4 + len;
      if (buffer.length < total) break;
      const body = buffer.slice(headerEnd + 4, total).toString('utf-8');
      buffer = buffer.slice(total);
      try {
        const msg = JSON.parse(body) as LspMessage;
        for (const res of server.handleMessage(msg)) send(res);
      } catch {}
    }
  });
}
