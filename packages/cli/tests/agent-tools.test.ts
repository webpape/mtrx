import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { compileMtrx } from '@mtrx/compiler';
import { getSpecContent, getSpecTopics, initMtrxProject, installMtrxSkills, InitTemplate } from '../src/agent-tools.js';

const ROOT_DIR = path.resolve(__dirname, '../../..');
const CLI_ENTRY = path.join(ROOT_DIR, 'packages/cli/src/index.ts');

describe('MTRX AI-Agent CLI Tools (spec, init, skills, check --json)', () => {
  it('returns concise spec cheatsheets for all topics and rejects unknown topics', () => {
    const all = getSpecContent('all');
    expect(all.ok).toBe(true);
    expect(all.content).toContain('Minimal Token Reactive eXpression');
    for (const topic of getSpecTopics()) {
      const sec = getSpecContent(topic);
      expect(sec.ok).toBe(true);
      expect(sec.content.length).toBeGreaterThan(100);
    }
    const bad = getSpecContent('nonexistent');
    expect(bad.ok).toBe(false);
  });

  it('scaffolds minimal, m3e, and fullstack templates that all pass strict MTRX + TypeScript compilation', () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'mtrx-init-test-'));
    try {
      const templates: InitTemplate[] = ['minimal', 'm3e', 'fullstack'];
      for (const tpl of templates) {
        const dir = path.join(tmpBase, `app-${tpl}`);
        const res = initMtrxProject(dir, { template: tpl, mode: 'pwa' });
        expect(res.files).toContain('app.mtrx');
        expect(res.files).toContain('mtrx.config.json');
        expect(res.skillsInstalled).toBeGreaterThan(0);
        expect(fs.existsSync(path.join(dir, '.agents/skills/mtrx-language/SKILL.md'))).toBe(true);
        expect(fs.existsSync(path.join(dir, 'llms.txt'))).toBe(true);

        const src = fs.readFileSync(path.join(dir, 'app.mtrx'), 'utf-8');
        const compiled = compileMtrx(src, { strictTypeCheck: true, mode: 'pwa', baseDir: dir });
        expect(compiled.diagnostics).toEqual([]);
        expect(compiled.ok).toBe(true);
      }
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  it('installs AI skills and llms.txt into an existing directory via installMtrxSkills()', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mtrx-skills-test-'));
    try {
      const res = installMtrxSkills(tmpDir);
      expect(res.installedFiles).toBeGreaterThanOrEqual(3);
      expect(res.llmsTxt).toBe(true);
      expect(fs.existsSync(path.join(tmpDir, '.agents/skills/mtrx-m3-expressive/SKILL.md'))).toBe(true);
      expect(fs.existsSync(path.join(tmpDir, 'llms.txt'))).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('outputs structured JSON diagnostics from `mtrx check --json`', () => {
    const out = execFileSync(
      'npx',
      ['tsx', CLI_ENTRY, 'check', 'examples/m3e-application/app.mtrx', '--json'],
      { cwd: ROOT_DIR, encoding: 'utf-8' }
    );
    const parsed = JSON.parse(out) as { ok: boolean; diagnostics: unknown[]; tokensO200k: number; importedFiles: string[] };
    expect(parsed.ok).toBe(true);
    expect(parsed.diagnostics).toEqual([]);
    expect(parsed.tokensO200k).toBeGreaterThan(0);
    expect(parsed.importedFiles).toHaveLength(2);
  });
});
