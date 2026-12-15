import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { encode as encodeO200k } from 'gpt-tokenizer/encoding/o200k_base';
import { compileMtrx } from '../src/index.js';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const BENCH_DIR = path.resolve(__dir, '../../../benchmarks/ai-prompt-test');
const OUT_DIR = path.join(BENCH_DIR, 'outputs');

function countTokens(relFiles: string[]): number {
  const combined = relFiles
    .map((f) => fs.readFileSync(path.join(OUT_DIR, f), 'utf-8'))
    .join('\n')
    .trimEnd();
  return encodeO200k(combined).length;
}

describe('AI Prompt Benchmark — Compilation & Token Consumption (o200k_base)', () => {
  it('compiles the AI-generated MTRX app with strict TypeScript and zero diagnostics', () => {
    const src = fs.readFileSync(path.join(OUT_DIR, 'mtrx/app.mtrx'), 'utf-8');
    const res = compileMtrx(src, { strictTypeCheck: true, mode: 'pwa' });
    expect(res.diagnostics).toEqual([]);
    expect(res.ok).toBe(true);
    expect(res.output?.js).not.toContain('innerHTML');
  });

  it('consumes >80% fewer BPE tokens than React+TS and Vue 3+TS across creation + modification', () => {
    const timings = JSON.parse(fs.readFileSync(path.join(BENCH_DIR, 'timings.json'), 'utf-8'));

    const mtrxFinal = countTokens(['mtrx/app.mtrx']);
    const reactFinal = countTokens(['react/App.tsx', 'react/App.css']);
    const vueFinal = countTokens(['vue/App.vue']);

    // Token consumption across Prompt 1 (write) + Prompt 2 (read existing codebase + write diff)
    const mtrxP1 = timings.prompt1.tokensO200k.mtrx as number;
    const reactP1 = timings.prompt1.tokensO200k.react as number;
    const vueP1 = timings.prompt1.tokensO200k.vue as number;

    const mtrxDelta = mtrxFinal - mtrxP1;
    const reactDelta = reactFinal - reactP1;
    const vueDelta = vueFinal - vueP1;

    const mtrxConsumed = mtrxP1 + mtrxP1 + mtrxDelta;
    const reactConsumed = reactP1 + reactP1 + reactDelta;
    const vueConsumed = vueP1 + vueP1 + vueDelta;

    const savingsVsReact = 1 - mtrxConsumed / reactConsumed;
    const savingsVsVue = 1 - mtrxConsumed / vueConsumed;

    expect(mtrxFinal).toBeLessThan(2000);
    expect(mtrxDelta).toBeLessThan(reactDelta * 0.4);
    expect(mtrxDelta).toBeLessThan(vueDelta * 0.4);
    expect(savingsVsReact).toBeGreaterThan(0.8);
    expect(savingsVsVue).toBeGreaterThan(0.8);
  });
});
