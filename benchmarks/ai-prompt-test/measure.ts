import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { encode as encodeO200k } from 'gpt-tokenizer/encoding/o200k_base';
import { encode as encodeCl100k } from 'gpt-tokenizer/encoding/cl100k_base';
import { compileMtrx } from '@mtrx/compiler';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(__dir, 'outputs');

type StackKey = 'mtrx' | 'react' | 'vue';

interface TimingsFile {
  runDateUtc: string;
  prompt1: {
    wallClockSeconds: Record<StackKey, number>;
    tokensO200k: Record<StackKey, number>;
    lines: Record<StackKey, number>;
  };
  prompt2: {
    runDateUtc: string;
    wallClockSeconds: Record<StackKey, number>;
  };
}

function readFiles(relPaths: string[]): { content: string; lines: number; chars: number; files: number } {
  let content = '';
  for (const rel of relPaths) {
    const p = path.join(OUT_DIR, rel);
    content += fs.readFileSync(p, 'utf-8') + '\n';
  }
  const trimmed = content.trimEnd();
  return {
    content: trimmed,
    lines: trimmed.split('\n').length,
    chars: trimmed.length,
    files: relPaths.length,
  };
}

const timings: TimingsFile = JSON.parse(fs.readFileSync(path.join(__dir, 'timings.json'), 'utf-8'));

const entries: { key: StackKey; label: string; files: string[] }[] = [
  { key: 'mtrx', label: 'MTRX (.mtrx)', files: ['mtrx/app.mtrx'] },
  { key: 'react', label: 'React + TS + CSS', files: ['react/App.tsx', 'react/App.css'] },
  { key: 'vue', label: 'Vue 3 + TS (.vue)', files: ['vue/App.vue'] },
];

const rows = entries.map((e) => {
  const data = readFiles(e.files);
  const o200k = encodeO200k(data.content).length;
  const cl100k = encodeCl100k(data.content).length;
  const p1Sec = timings.prompt1.wallClockSeconds[e.key];
  const p2Sec = timings.prompt2.wallClockSeconds[e.key];
  const p1Tok = timings.prompt1.tokensO200k[e.key];
  const p1Lines = timings.prompt1.lines[e.key];
  return {
    ...e,
    ...data,
    o200k,
    cl100k,
    p1Sec,
    p2Sec,
    totalSec: p1Sec + p2Sec,
    p1Tok,
    deltaTok: o200k - p1Tok,
    consumedTok: p1Tok + p1Tok + (o200k - p1Tok),
    deltaLines: data.lines - p1Lines,
  };
});

const mtrxRow = rows[0];
const reactRow = rows[1];
const vueRow = rows[2];

// Verify & benchmark MTRX compilation speed
const mtrxSrc = fs.readFileSync(path.join(OUT_DIR, 'mtrx/app.mtrx'), 'utf-8');
const strictRes = compileMtrx(mtrxSrc, { strictTypeCheck: true, mode: 'pwa' });

const t0 = performance.now();
for (let i = 0; i < 50; i++) compileMtrx(mtrxSrc, { strictTypeCheck: false, mode: 'pwa' });
const avgCompileMs = (performance.now() - t0) / 50;

console.log('\n=== AI Prompt Speed Benchmark — Prompt 1 (Creation) + Prompt 2 (Modification) ===');
console.log(`Prompt 1: ${timings.runDateUtc} | Prompt 2: ${timings.prompt2.runDateUtc}\n`);

console.table(
  rows.map((r) => ({
    Stack: r.label,
    'Lines (final)': r.lines,
    '+Lines (P2)': `+${r.deltaLines}`,
    'Tokens P1': r.p1Tok,
    '+Tokens P2': `+${r.deltaTok}`,
    'Tokens Final': r.o200k,
    'Total Consumed (P1+P2)': r.consumedTok,
    'P1 Time': `${r.p1Sec}s`,
    'P2 Time': `${r.p2Sec}s`,
    'Total AI Time': `${r.totalSec}s`,
    'vs MTRX (Tokens)': r.key === 'mtrx' ? '1.00x' : `${(r.o200k / mtrxRow.o200k).toFixed(2)}x`,
  }))
);

const pctTokensVsReact = ((1 - mtrxRow.o200k / reactRow.o200k) * 100).toFixed(1);
const pctTokensVsVue = ((1 - mtrxRow.o200k / vueRow.o200k) * 100).toFixed(1);
const pctTotalTimeVsReact = ((1 - mtrxRow.totalSec / reactRow.totalSec) * 100).toFixed(1);
const pctTotalTimeVsVue = ((1 - mtrxRow.totalSec / vueRow.totalSec) * 100).toFixed(1);

console.log(`MTRX strict TypeScript check   : ${strictRes.ok ? 'PASS (0 diagnostics)' : `FAIL (${strictRes.diagnostics.length} errors)`}`);
console.log(`MTRX average compile time      : ${avgCompileMs.toFixed(2)} ms (over 50 runs)`);
console.log(`Final tokens vs React+TS       : -${pctTokensVsReact}% (${(reactRow.o200k / mtrxRow.o200k).toFixed(2)}x more compact)`);
console.log(`Final tokens vs Vue 3+TS       : -${pctTokensVsVue}% (${(vueRow.o200k / mtrxRow.o200k).toFixed(2)}x more compact)`);
console.log(`Prompt 2 delta tokens          : MTRX +${mtrxRow.deltaTok} vs React +${reactRow.deltaTok} vs Vue +${vueRow.deltaTok}`);
console.log(`Total LLM tokens (write+read)  : MTRX ${mtrxRow.consumedTok} vs React ${reactRow.consumedTok} (-${((1 - mtrxRow.consumedTok / reactRow.consumedTok) * 100).toFixed(1)}%) vs Vue ${vueRow.consumedTok} (-${((1 - mtrxRow.consumedTok / vueRow.consumedTok) * 100).toFixed(1)}%)`);
console.log(`Total AI time (P1+P2) vs React : -${pctTotalTimeVsReact}% (${mtrxRow.totalSec}s vs ${reactRow.totalSec}s)`);
console.log(`Total AI time (P1+P2) vs Vue   : -${pctTotalTimeVsVue}% (${mtrxRow.totalSec}s vs ${vueRow.totalSec}s)\n`);

if (!strictRes.ok) {
  console.error(strictRes.diagnostics);
  process.exit(1);
}
