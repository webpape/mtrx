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
  console.log(`✓ [${c.label}] Extension MTRX installée -> ${dest}`);
  installed++;
}

if (installed === 0) {
  console.log('Aucun dossier extensions (~/.vscode/extensions, ~/.cursor/extensions, ~/.antigravity/extensions) trouvé.');
  console.log(`Vous pouvez créer le lien manuellement :\n  ln -s "${extDir}" ~/.vscode/extensions/${extName}`);
} else {
  console.log('\nRedémarrez VS Code (ou Palette de commandes → "Developer: Reload Window") pour activer la coloration .mtrx, les snippets et le serveur LSP.');
}
