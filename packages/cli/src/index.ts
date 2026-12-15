#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { encode as encodeO200k } from 'gpt-tokenizer/encoding/o200k_base';
import { compileMtrx, formatDiagnostics, formatMtrx, DEFAULT_INDENT } from '@mtrx/compiler';
import { convertFileToMtrx } from '@mtrx/converter';
import { loadMtrxConfig, MtrxConfig } from './config.js';
import { startDevServer } from './dev-server.js';
import { buildProject } from './builder.js';
import { getSpecContent, initMtrxProject, installMtrxSkills, InitTemplate } from './agent-tools.js';

function parseArgs(argv: string[]) {
  const [cmd = 'help', ...rest] = argv;
  const flags: Record<string, string | boolean> = {};
  const positional: string[] = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = rest[i + 1];
      if (next && !next.startsWith('--')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else if (a === '-o' && rest[i + 1]) {
      flags.out = rest[++i];
    } else {
      positional.push(a);
    }
  }
  return { cmd, flags, positional };
}

function listMtrxFiles(target: string): string[] {
  if (!fs.statSync(target).isDirectory()) return [target];
  return fs
    .readdirSync(target, { withFileTypes: true })
    .filter((e) => e.name !== 'node_modules' && !e.name.startsWith('.'))
    .flatMap((e) => {
      const p = path.join(target, e.name);
      return e.isDirectory() ? listMtrxFiles(p) : p.endsWith('.mtrx') ? [p] : [];
    });
}

async function main() {
  const cwd = process.cwd();
  const { cmd, flags, positional } = parseArgs(process.argv.slice(2));

  const overrides: Partial<MtrxConfig> = {};
  if (typeof flags.entry === 'string') overrides.entry = flags.entry;
  if (typeof flags.outDir === 'string') overrides.outDir = flags.outDir;
  if (flags.mode === 'spa' || flags.mode === 'pwa' || flags.mode === 'ssg' || flags.mode === 'ssr') {
    overrides.mode = flags.mode;
  }
  if (typeof flags.port === 'string') overrides.port = parseInt(flags.port, 10);
  if (flags.inline === true) overrides.inline = true;

  const config = loadMtrxConfig(cwd, overrides);

  switch (cmd) {
    case 'dev': {
      await startDevServer(cwd, config);
      break;
    }
    case 'build': {
      const report = buildProject(cwd, config);
      console.log('');
      console.log(
        `\x1b[32m✓ MTRX ${report.mode.toUpperCase()} build succeeded\x1b[0m in \x1b[36m${report.compileTimeMs.toFixed(2)}ms\x1b[0m`
      );
      console.log(`  Output: ${path.relative(cwd, report.outDir) || report.outDir}/`);
      for (const f of report.files) {
        const kb = (f.bytes / 1024).toFixed(2);
        console.log(`  • ${f.name.padEnd(24)} ${kb.padStart(7)} kB`);
      }
      console.log(`  Total: ${(report.totalBytes / 1024).toFixed(2)} kB (zero Virtual DOM, zero external deps)`);
      console.log('');
      break;
    }
    case 'check': {
      const targetEntry = positional[0] ?? config.entry;
      const entryAbs = path.resolve(cwd, targetEntry);
      const src = fs.readFileSync(entryAbs, 'utf-8');
      const res = compileMtrx(src, {
        strictTypeCheck: true,
        mode: config.mode,
        baseDir: path.dirname(entryAbs),
      });
      if (flags.json === true) {
        const payload = {
          ok: res.ok,
          entry: targetEntry,
          compileTimeMs: Number(res.compileTimeMs.toFixed(2)),
          tokensO200k: encodeO200k(src).length,
          importedFiles: res.importedFiles.map((f) => path.relative(cwd, f)),
          usedM3Tags: res.output?.usedM3Tags ?? [],
          diagnostics: res.diagnostics.map((d) => ({
            code: d.code,
            severity: d.severity,
            message: d.message,
            line: d.location.line,
            column: d.location.column,
            hint: d.hint ?? null,
          })),
        };
        console.log(JSON.stringify(payload, null, 2));
        if (!res.ok) process.exit(1);
      } else if (res.ok) {
        console.log(
          `\x1b[32m✓ MTRX check passed\x1b[0m (${targetEntry}) in ${res.compileTimeMs.toFixed(2)}ms — 0 errors`
        );
      } else {
        console.error(formatDiagnostics(res.diagnostics, targetEntry));
        process.exit(1);
      }
      break;
    }
    case 'spec': {
      const topic = positional[0] ?? 'all';
      const spec = getSpecContent(topic);
      if (flags.json === true) {
        console.log(JSON.stringify(spec, null, 2));
      } else if (spec.ok) {
        console.log(spec.content);
      } else {
        console.error(`\x1b[31m✖ ${spec.content}\x1b[0m`);
      }
      if (!spec.ok) process.exit(1);
      break;
    }
    case 'init': {
      const dirArg = positional[0] ?? 'my-mtrx-app';
      const tplRaw = typeof flags.template === 'string' ? flags.template : 'm3e';
      const template: InitTemplate =
        tplRaw === 'minimal' || tplRaw === 'm3e' || tplRaw === 'fullstack' ? tplRaw : 'm3e';
      const targetDir = path.resolve(cwd, dirArg);
      const created = initMtrxProject(targetDir, { template, mode: config.mode });
      if (flags.json === true) {
        console.log(JSON.stringify(created, null, 2));
      } else {
        console.log('');
        console.log(`\x1b[32m✓ Initialized MTRX (${created.template}) project\x1b[0m in ${path.relative(cwd, created.dir) || '.'}/`);
        console.log(`  Files:  ${created.files.join(', ')}`);
        console.log(`  AI:     ${created.skillsInstalled} skill files + llms.txt installed in .agents/skills/`);
        console.log(`  Next:   cd ${dirArg} && mtrx dev`);
        console.log('');
      }
      break;
    }
    case 'skills': {
      const sub = positional[0] ?? 'install';
      if (sub !== 'install') {
        console.error('Usage: mtrx skills install [targetDir]');
        process.exit(1);
      }
      const targetDir = path.resolve(cwd, positional[1] ?? '.');
      const result = installMtrxSkills(targetDir);
      if (flags.json === true) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(
          `\x1b[32m✓ Installed ${result.installedFiles} MTRX AI skill files\x1b[0m into ${path.relative(cwd, result.skillsDir) || '.agents/skills'}${result.llmsTxt ? ' (+ llms.txt)' : ''}`
        );
      }
      break;
    }
    case 'fmt': {
      // `--check file` reads the next word as the flag's value: give it back to the file list.
      const targets = [...positional, ...(typeof flags.check === 'string' ? [flags.check] : [])];
      if (typeof flags.entry === 'string') targets.push(flags.entry);
      const indent = typeof flags.indent === 'string' ? Number(flags.indent) : DEFAULT_INDENT;
      if (!targets.length || !Number.isInteger(indent) || indent < 1) {
        console.error('Usage: mtrx fmt <file.mtrx | dir> [...] [--check] [--indent 3]');
        process.exit(1);
      }
      const files = [...new Set(targets.flatMap((t) => listMtrxFiles(path.resolve(cwd, t))))];
      let changed = 0;
      let failed = 0;
      for (const file of files) {
        const rel = path.relative(cwd, file);
        const before = fs.readFileSync(file, 'utf-8');
        const { code, error } = formatMtrx(before, { indent });
        if (error) {
          failed++;
          console.error(`\x1b[31m✖ ${rel}\x1b[0m ${error}`);
        } else if (code !== before) {
          changed++;
          if (!flags.check) fs.writeFileSync(file, code, 'utf-8');
          console.log(`${flags.check ? '\x1b[33m•' : '\x1b[32m✓'} ${rel}\x1b[0m`);
        }
      }
      console.log(`${files.length} fichier(s), ${changed} ${flags.check ? 'à formater' : 'formaté(s)'}${failed ? `, ${failed} en erreur` : ''}`);
      if (failed || (flags.check && changed)) process.exit(1);
      break;
    }
    case 'convert': {
      const inputFile = positional[0] ?? (typeof flags.entry === 'string' ? flags.entry : '');
      if (!inputFile) {
        console.error('Usage: mtrx convert <App.vue | App.tsx> [-o out.mtrx] [--build] [--mode spa|pwa]');
        process.exit(1);
      }
      const inAbs = path.resolve(cwd, inputFile);
      const originalSrc = fs.readFileSync(inAbs, 'utf-8');
      const conv = convertFileToMtrx(inAbs);

      const defaultOut = inAbs.replace(/\.(vue|tsx|jsx)$/i, '.mtrx');
      const outAbs = typeof flags.out === 'string' ? path.resolve(cwd, flags.out) : defaultOut;
      fs.mkdirSync(path.dirname(outAbs), { recursive: true });
      fs.writeFileSync(outAbs, conv.mtrx, 'utf-8');

      // Verify converted MTRX compiles cleanly with strict TypeScript checking
      const compiled = compileMtrx(conv.mtrx, { strictTypeCheck: true, mode: config.mode });
      const origTokens = encodeO200k(originalSrc).length;
      const mtrxTokens = encodeO200k(conv.mtrx).length;
      const savedPct = (((origTokens - mtrxTokens) / Math.max(1, origTokens)) * 100).toFixed(1);

      console.log('');
      console.log(`\x1b[32m✓ Converted ${conv.framework.toUpperCase()} → MTRX\x1b[0m`);
      console.log(`  Input:     ${path.relative(cwd, inAbs)}`);
      console.log(`  Output:    ${path.relative(cwd, outAbs)}`);
      console.log(`  Signals:   ${conv.signalMap.map((s) => `${s.name}→${s.mtrxSig}`).join(', ') || 'none'}`);
      console.log(`  Templates: ${conv.templatesCount}`);
      console.log(`  Tokens:    ${origTokens} → ${mtrxTokens} o200k tokens (\x1b[36m-${savedPct}%\x1b[0m)`);
      console.log(`  Verify:    ${compiled.ok ? `\x1b[32m0 errors\x1b[0m (${compiled.compileTimeMs.toFixed(1)}ms)` : `\x1b[33m${compiled.diagnostics.length} diagnostic(s)\x1b[0m`}`);

      if (!compiled.ok) {
        console.error('\n' + formatDiagnostics(compiled.diagnostics, path.relative(cwd, outAbs)));
      }
      if (conv.warnings.length > 0) {
        for (const w of conv.warnings) console.warn(`  ⚠ ${w}`);
      }

      if (flags.build === true && compiled.ok) {
        const buildOutDir = typeof flags.outDir === 'string' ? flags.outDir : 'dist-converted';
        const report = buildProject(cwd, {
          ...config,
          entry: path.relative(cwd, outAbs),
          outDir: buildOutDir,
        });
        console.log(
          `  Build:     \x1b[32m${report.mode.toUpperCase()} ready in ${buildOutDir}/\x1b[0m (${(report.totalBytes / 1024).toFixed(2)} kB, 0 Virtual DOM)`
        );
      }
      console.log('');
      break;
    }
    default: {
      console.log(`
MTRX CLI v3.1 — Minimal Token Reactive eXpression (AI-native UI compiler)

Usage:
  mtrx dev            [--entry file.mtrx] [--port 4173] [--mode spa|pwa]
  mtrx build          [--entry file.mtrx] [--outDir dist] [--mode spa|pwa|ssg|ssr] [--inline]
  mtrx check          [file.mtrx] [--entry file.mtrx] [--json]
  mtrx spec           [all|syntax|signals|m3e|datagrid|api|responsive|types] [--json]
  mtrx init           <dir> [--template m3e|minimal|fullstack] [--mode pwa|spa] [--json]
  mtrx skills install [targetDir] [--json]
  mtrx fmt            <file.mtrx|dir> [...] [--check] [--indent 3]
  mtrx convert        <App.vue|App.tsx> [-o out.mtrx] [--build] [--mode spa|pwa]
`);
    }
  }
}

main().catch((err) => {
  console.error(`\x1b[31m✖ ${err instanceof Error ? err.message : String(err)}\x1b[0m`);
  process.exit(1);
});
