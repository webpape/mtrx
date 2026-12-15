// Zero-dependency VS Code / Cursor / Antigravity extension client for MTRX v3.0
// Connects native VS Code Diagnostics, Completions, and Hover directly to `src/lsp.ts` over JSON-RPC stdio.
const vscode = require('vscode');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

let lspProc = null;
let deactivating = false;
let reqId = 1;
const pending = new Map();
let readBuf = Buffer.alloc(0);

function sendRpc(payload) {
  if (!lspProc || lspProc.killed || !lspProc.stdin.writable) return;
  const json = JSON.stringify(payload);
  const bytes = Buffer.byteLength(json, 'utf-8');
  lspProc.stdin.write(`Content-Length: ${bytes}\r\n\r\n${json}`);
}

function requestRpc(method, params, timeoutMs = 2500) {
  return new Promise((resolve, reject) => {
    if (!lspProc || lspProc.killed) return resolve(null);
    const id = reqId++;
    const timer = setTimeout(() => {
      pending.delete(id);
      resolve(null);
    }, timeoutMs);
    pending.set(id, (result, error) => {
      clearTimeout(timer);
      if (error) reject(new Error(error.message));
      else resolve(result);
    });
    sendRpc({ jsonrpc: '2.0', id, method, params });
  });
}

function startLsp(extensionPath, diagCollection) {
  const lspEntry = path.join(extensionPath, 'src', 'lsp.ts');
  const openFolder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0]
    ? vscode.workspace.workspaceFolders[0].uri.fsPath
    : null;
  // The extension is usually a symlink to the monorepo: its real location is where tsx and the compiler live.
  const monorepoRoot = path.resolve(fs.realpathSync(extensionPath), '..', '..');
  const workspaceRoot = openFolder || monorepoRoot;
  const localTsx = [monorepoRoot, workspaceRoot]
    .map((root) => path.join(root, 'node_modules', '.bin', 'tsx'))
    .find((p) => fs.existsSync(p));
  const cmd = localTsx || 'npx';
  const args = cmd === 'npx' ? ['tsx', lspEntry] : [lspEntry];

  lspProc = spawn(cmd, args, {
    cwd: workspaceRoot,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const fail = (reason) => {
    lspProc = null;
    for (const cb of pending.values()) cb(null);
    pending.clear();
    vscode.window.showWarningMessage(`MTRX : le serveur de langage est arrêté (${reason}). Diagnostics et formatage sont indisponibles.`);
  };
  let stopped = false;
  const onStop = (reason) => {
    if (stopped || deactivating) return;
    stopped = true;
    fail(reason);
  };
  lspProc.on('error', (err) => onStop(err.message));
  lspProc.on('exit', (code) => onStop(`code ${code}`));
  lspProc.stdin.on('error', () => {});
  lspProc.stderr.resume();

  lspProc.stdout.on('data', (chunk) => {
    readBuf = Buffer.concat([readBuf, chunk]);
    while (true) {
      const headerEnd = readBuf.indexOf('\r\n\r\n');
      if (headerEnd === -1) break;
      const header = readBuf.slice(0, headerEnd).toString('ascii');
      const m = /Content-Length:\s*(\d+)/i.exec(header);
      if (!m) break;
      const len = parseInt(m[1], 10);
      const total = headerEnd + 4 + len;
      if (readBuf.length < total) break;
      const body = readBuf.slice(headerEnd + 4, total).toString('utf-8');
      readBuf = readBuf.slice(total);

      try {
        const msg = JSON.parse(body);
        if (msg.id !== undefined && pending.has(msg.id)) {
          const cb = pending.get(msg.id);
          pending.delete(msg.id);
          cb(msg.result, msg.error);
        } else if (msg.method === 'textDocument/publishDiagnostics' && msg.params) {
          const uri = vscode.Uri.parse(msg.params.uri);
          const diags = (msg.params.diagnostics || []).map((d) => {
            const range = new vscode.Range(
              d.range.start.line,
              d.range.start.character,
              d.range.end.line,
              d.range.end.character
            );
            const sev =
              d.severity === 1
                ? vscode.DiagnosticSeverity.Error
                : vscode.DiagnosticSeverity.Warning;
            const diag = new vscode.Diagnostic(range, d.message, sev);
            diag.source = 'mtrx';
            diag.code = d.code;
            return diag;
          });
          diagCollection.set(uri, diags);
        }
      } catch {}
    }
  });

  sendRpc({ jsonrpc: '2.0', id: reqId++, method: 'initialize', params: {} });
}

// Type-checking takes a few hundred ms: wait for a pause in typing.
const syncTimers = new Map();
function syncDocSoon(doc) {
  if (doc.languageId !== 'mtrx') return;
  const key = doc.uri.toString();
  clearTimeout(syncTimers.get(key));
  syncTimers.set(key, setTimeout(() => syncDoc(doc), 250));
}

function syncDoc(doc) {
  if (doc.languageId !== 'mtrx') return;
  clearTimeout(syncTimers.get(doc.uri.toString()));
  syncTimers.delete(doc.uri.toString());
  sendRpc({
    jsonrpc: '2.0',
    method: 'textDocument/didOpen',
    params: { textDocument: { uri: doc.uri.toString(), text: doc.getText() } },
  });
}

function activate(context) {
  const diagCollection = vscode.languages.createDiagnosticCollection('mtrx');
  context.subscriptions.push(diagCollection);

  startLsp(context.extensionPath, diagCollection);

  // Sync currently open .mtrx documents
  for (const doc of vscode.workspace.textDocuments) syncDoc(doc);
  context.subscriptions.push(vscode.workspace.onDidOpenTextDocument(syncDoc));
  context.subscriptions.push(vscode.workspace.onDidChangeTextDocument((ev) => syncDocSoon(ev.document)));
  context.subscriptions.push(
    vscode.workspace.onDidCloseTextDocument((doc) => {
      if (doc.languageId !== 'mtrx') return;
      clearTimeout(syncTimers.get(doc.uri.toString()));
      syncTimers.delete(doc.uri.toString());
      diagCollection.delete(doc.uri);
      sendRpc({ jsonrpc: '2.0', method: 'textDocument/didClose', params: { textDocument: { uri: doc.uri.toString() } } });
    })
  );

  // Format Document / format on save (3 spaces by default, see configurationDefaults in package.json)
  context.subscriptions.push(
    vscode.languages.registerDocumentFormattingEditProvider('mtrx', {
      async provideDocumentFormattingEdits(doc, options) {
        const version = doc.version;
        try {
          syncDoc(doc);
          const edits = await requestRpc(
            'textDocument/formatting',
            { textDocument: { uri: doc.uri.toString() }, options: { tabSize: options.tabSize } },
            10000
          );
          if (!Array.isArray(edits) || doc.version !== version) return [];
          return edits.map(
            (e) =>
              new vscode.TextEdit(
                new vscode.Range(e.range.start.line, e.range.start.character, e.range.end.line, e.range.end.character),
                e.newText
              )
          );
        } catch (err) {
          vscode.window.setStatusBarMessage(`MTRX, formatage impossible : ${err.message}`, 6000);
          return [];
        }
      },
    })
  );

  // Autocompletion provider (<m3-*>, @local/@idb/@url, $vw/$vh, stdlib)
  context.subscriptions.push(
    vscode.languages.registerCompletionItemProvider(
      'mtrx',
      {
        async provideCompletionItems(doc, pos) {
          const res = await requestRpc('textDocument/completion', {
            textDocument: { uri: doc.uri.toString() },
            position: { line: pos.line, character: pos.character },
          });
          if (!res || !Array.isArray(res.items)) return [];
          return res.items.map((it) => {
            const item = new vscode.CompletionItem(it.label);
            item.detail = it.detail;
            return item;
          });
        },
      },
      '<',
      '@',
      '$',
      '.'
    )
  );

  // Hover provider
  context.subscriptions.push(
    vscode.languages.registerHoverProvider('mtrx', {
      async provideHover(doc, pos) {
        const res = await requestRpc('textDocument/hover', {
          textDocument: { uri: doc.uri.toString() },
          position: { line: pos.line, character: pos.character },
        });
        if (!res || !res.contents) return null;
        const val = typeof res.contents === 'string' ? res.contents : res.contents.value;
        return new vscode.Hover(new vscode.MarkdownString(val));
      },
    })
  );
}

function deactivate() {
  deactivating = true;
  if (lspProc && !lspProc.killed) {
    sendRpc({ jsonrpc: '2.0', id: reqId++, method: 'shutdown', params: {} });
    lspProc.kill();
  }
}

module.exports = { activate, deactivate };
