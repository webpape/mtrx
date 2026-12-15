#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const extDir = path.dirname(fileURLToPath(import.meta.url));
const extName = 'mtrx-lang.mtrx-vscode-3.0.0';

const candidates = [
  { label: 'VS Code', dir: path.join(os.homedir(), '.vscode', 'extensions') },
  { label: 'Cursor', dir: path.join(os.homedir(), '.cursor', 'extensions') },
  { label: 'Antigravity IDE', dir: path.join(os.homedir(), '.antigravity-ide', 'extensions') },
  { label: 'Antigravity', dir: path.join(os.homedir(), '.antigravity', 'extensions') },
];

let installed = 0;
for (const c of candidates) {
  if (!fs.existsSync(c.dir)) continue;
  const dest = path.join(c.dir, extName);
  try {
    fs.rmSync(dest, { recursive: true, force: true });
  } catch {}
  fs.symlinkSync(extDir, dest, 'dir');
  console.log(`✓ [${c.label}] MTRX extension installed -> ${dest}`);
  installed++;
}

if (installed === 0) {
  console.log('No extensions directory (~/.vscode/extensions, ~/.cursor/extensions, ~/.antigravity/extensions) found.');
  console.log(`You can create the symlink manually:\n  ln -s "${extDir}" ~/.vscode/extensions/${extName}`);
} else {
  console.log('\nRestart VS Code (or Command Palette → "Developer: Reload Window") to enable .mtrx syntax highlighting, snippets, and the LSP server.');
}
