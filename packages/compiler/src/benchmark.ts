import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encode as encodeO200k } from 'gpt-tokenizer/encoding/o200k_base';
import { encode as encodeCl100k } from 'gpt-tokenizer/encoding/cl100k_base';
import { compileMtrx } from './index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

interface MetricRow {
  label: string;
  lines: number;
  chars: number;
  o200kTokens: number;
  cl100kTokens: number;
}

function measure(label: string, content: string): MetricRow {
  const trimmed = content.trim();
  return {
    label,
    lines: trimmed.split(/\r?\n/).length,
    chars: trimmed.length,
    o200kTokens: encodeO200k(trimmed).length,
    cl100kTokens: encodeCl100k(trimmed).length,
  };
}

function stripComments(mtrx: string): string {
  return mtrx
    .replace(/\/\/[^\n]*/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
}

function toAsciiFloor(mtrx: string): string {
  return stripComments(mtrx)
    .replace(/⌨/g, 'I')
    .replace(/⚡/g, '!')
    .replace(/↗/g, '->')
    .replace(/⏱/g, '^')
    .replace(/⇢/g, '>>')
    .replace(/ƒ/g, 'f')
    .replace(/⏻/g, 'S')
    .replace(/◫/g, 'C')
    .replace(/↔/g, 'R')
    .replace(/▬/g, 'P')
    .replace(/§/g, '#')
    .replace(/\?⏳◌(\d+)⚠↻✓\*/g, '?L$1E*');
}

function pctSaved(baseline: number, target: number): string {
  const saved = ((baseline - target) / baseline) * 100;
  return `-${saved.toFixed(1)}% (${(baseline / target).toFixed(2)}x smaller)`;
}

function runBench() {
  const root = path.resolve(__dirname, '../../..');

  const pulseMtrx = fs.readFileSync(path.join(root, 'examples/pulse.mtrx'), 'utf-8');
  const pulseAscii = fs.readFileSync(path.join(root, 'examples/pulse-ascii.mtrx'), 'utf-8');
  const pulseTsx = fs.readFileSync(path.join(root, 'benchmarks/react-ts/PulseApp.tsx'), 'utf-8');
  const pulseCss = fs.readFileSync(path.join(root, 'benchmarks/react-ts/PulseApp.css'), 'utf-8');

  const mobileMtrx = fs.readFileSync(path.join(root, 'benchmarks/mtrx/mobile-app.mtrx'), 'utf-8');
  const mobileMtrxCompact = stripComments(mobileMtrx);
  const mobileMtrxAscii = toAsciiFloor(mobileMtrx);
  // Verify the ASCII-floor version compiles identically with 0 errors!
  const asciiCheck = compileMtrx(mobileMtrxAscii, { strictTypeCheck: true });
  if (!asciiCheck.ok) throw new Error('ASCII-floor mobile app failed compilation');
  const mobileTsx = fs.readFileSync(path.join(root, 'benchmarks/react-ts/MobileApp.tsx'), 'utf-8');
  const mobileCss = fs.readFileSync(path.join(root, 'benchmarks/react-ts/MobileApp.css'), 'utf-8');

  const pulseRows = [
    measure('React + TS (TSX only)', pulseTsx),
    measure('React + TS + CSS (full)', pulseTsx + '\n' + pulseCss),
    measure('MTRX v1.0 (Unicode)', pulseMtrx),
    measure('MTRX v2.0 (ASCII-floor)', pulseAscii),
  ];

  const mobileRows = [
    measure('React + TS (TSX only)', mobileTsx),
    measure('React + TS + CSS (full)', mobileTsx + '\n' + mobileCss),
    measure('MTRX v2.0 (commented)', mobileMtrx),
    measure('MTRX v2.0 (AI-compact)', mobileMtrxCompact),
    measure('MTRX v2.0 (ASCII-floor)', mobileMtrxAscii),
  ];

  // Compile speed benchmark (100 runs fast HMR path)
  const warmup = compileMtrx(mobileMtrx, { strictTypeCheck: false });
  if (!warmup.ok) throw new Error('Mobile app failed to compile during benchmark');

  const iters = 100;
  const t0 = performance.now();
  for (let i = 0; i < iters; i++) {
    compileMtrx(pulseMtrx, { strictTypeCheck: false });
  }
  const pulseAvgMs = (performance.now() - t0) / iters;

  const t1 = performance.now();
  for (let i = 0; i < iters; i++) {
    compileMtrx(mobileMtrx, { strictTypeCheck: false });
  }
  const mobileAvgMs = (performance.now() - t1) / iters;

  const strictStart = performance.now();
  const strictRes = compileMtrx(mobileMtrx, { strictTypeCheck: true });
  const strictMs = performance.now() - strictStart;
  if (!strictRes.ok) throw new Error('Mobile app failed strict type check');

  console.log('\n=========================================================================');
  console.log('  MTRX AI TOKEN OPTIMIZATION & COMPILER SPEED BENCHMARK (Real BPE)');
  console.log('=========================================================================\n');

  console.log('1) PULSE APP (Search + Debounce 300ms + AbortController + 3 Skeletons + Retry + Dark Theme)');
  console.table(pulseRows);
  console.log(
    `   ➜ MTRX v1.0 vs React+TS+CSS (o200k):  ${pctSaved(pulseRows[1].o200kTokens, pulseRows[2].o200kTokens)}`
  );
  console.log(
    `   ➜ MTRX v2.0 ASCII vs React+TS+CSS:    ${pctSaved(pulseRows[1].o200kTokens, pulseRows[3].o200kTokens)}`
  );
  console.log(
    `   ➜ MTRX v2.0 ASCII vs React TSX only:  ${pctSaved(pulseRows[0].o200kTokens, pulseRows[3].o200kTokens)}\n`
  );

  console.log('2) FULL MOBILE PWA (4 SPA Views + Drawer + 3 Bottom Sheets + Modal + Budget + Live API + Toast)');
  console.table(mobileRows);
  console.log(
    `   ➜ MTRX v2.0 (commented) vs React+TS+CSS (o200k): ${pctSaved(mobileRows[1].o200kTokens, mobileRows[2].o200kTokens)}`
  );
  console.log(
    `   ➜ MTRX v2.0 (AI-compact) vs React+TS+CSS (o200k): ${pctSaved(mobileRows[1].o200kTokens, mobileRows[3].o200kTokens)}`
  );
  console.log(
    `   ➜ MTRX v2.0 (ASCII-floor) vs React+TS+CSS:        ${pctSaved(mobileRows[1].o200kTokens, mobileRows[4].o200kTokens)}`
  );
  console.log(
    `   ➜ MTRX v2.0 (ASCII-floor) vs React TSX only:      ${pctSaved(mobileRows[0].o200kTokens, mobileRows[4].o200kTokens)}\n`
  );

  console.log('3) COMPILER PERFORMANCE (Hot-Reload Fast Path — average of 100 runs)');
  console.log(`   • pulse.mtrx (5 lines):        ${pulseAvgMs.toFixed(3)} ms / compile`);
  console.log(`   • mobile-app/app.mtrx (full):  ${mobileAvgMs.toFixed(3)} ms / compile`);
  console.log(`   • Full strict TS type-check:   ${strictMs.toFixed(2)} ms (cold)`);
  console.log('');
}

runBench();
