#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dir, '..');
const OUT = path.join(ROOT, 'dist-npm');

const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8'));

function copyRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyRecursive(s, d);
    else fs.copyFileSync(s, d);
  }
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const shared = {
  bundle: true,
  format: 'esm',
  tsconfig: path.join(ROOT, 'tsconfig.json'),
  logLevel: 'info',
};

// 1. CLI binary (`mtrx`)
await build({
  ...shared,
  entryPoints: [path.join(ROOT, 'packages/cli/src/index.ts')],
  outfile: path.join(OUT, 'cli.mjs'),
  platform: 'node',
  target: 'node18',
  external: ['typescript', '@vue/compiler-sfc', 'gpt-tokenizer', 'gpt-tokenizer/*'],
});

// Ensure executable permissions on cli.mjs
fs.chmodSync(path.join(OUT, 'cli.mjs'), 0o755);

// 2. Compiler library entry
await build({
  ...shared,
  entryPoints: [path.join(ROOT, 'packages/compiler/src/index.ts')],
  outfile: path.join(OUT, 'index.mjs'),
  platform: 'node',
  target: 'node18',
  external: ['typescript'],
});

// 3. Vite plugin entry
await build({
  ...shared,
  entryPoints: [path.join(ROOT, 'packages/vite-plugin/src/index.ts')],
  outfile: path.join(OUT, 'vite.mjs'),
  platform: 'node',
  target: 'node18',
  external: ['typescript', 'vite'],
});

// 4. Material 3 Expressive standalone runtime entry
await build({
  ...shared,
  entryPoints: [path.join(ROOT, 'packages/m3-expressive/src/index.ts')],
  outfile: path.join(OUT, 'm3e.mjs'),
  platform: 'neutral',
  target: 'es2022',
});

// 5. Copy docs & AI skills assets used by `mtrx init` and `mtrx skills install`
for (const file of ['README.md', 'LICENSE', 'llms.txt']) {
  const src = path.join(ROOT, file);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(OUT, file));
}
copyRecursive(path.join(ROOT, '.agents/skills'), path.join(OUT, '.agents/skills'));

// 6. Emit publishable package.json for @webpape/mtrx
const npmPkg = {
  name: '@webpape/mtrx',
  version: rootPkg.version,
  description: rootPkg.description,
  license: rootPkg.license || 'MIT',
  homepage: rootPkg.homepage,
  repository: {
    type: 'git',
    url: 'git+https://github.com/webpape/mtrx.git',
  },
  bugs: rootPkg.bugs,
  keywords: [
    'mtrx',
    'ui',
    'compiler',
    'ai-native',
    'material-3-expressive',
    'pwa',
    'spa',
    'ssr',
    'ssg',
    'no-vdom',
    'typescript',
  ],
  type: 'module',
  bin: {
    mtrx: 'cli.mjs',
  },
  main: './index.mjs',
  exports: {
    '.': './index.mjs',
    './vite': './vite.mjs',
    './m3-expressive': './m3e.mjs',
  },
  files: [
    'cli.mjs',
    'index.mjs',
    'vite.mjs',
    'm3e.mjs',
    'llms.txt',
    '.agents/skills',
    'README.md',
    ...(fs.existsSync(path.join(OUT, 'LICENSE')) ? ['LICENSE'] : []),
  ],
  engines: {
    node: '>=18.0.0',
  },
  dependencies: {
    '@vue/compiler-sfc': '^3.5.13',
    'gpt-tokenizer': '^2.9.0',
    typescript: '^5.7.3',
  },
  peerDependencies: {
    vite: '>=5.0.0',
  },
  peerDependenciesMeta: {
    vite: {
      optional: true,
    },
  },
  publishConfig: {
    access: 'public',
  },
};

fs.writeFileSync(path.join(OUT, 'package.json'), JSON.stringify(npmPkg, null, 2) + '\n', 'utf-8');
console.log(`\n✓ Built @webpape/mtrx v${npmPkg.version} in dist-npm/`);
console.log('  Test locally : cd dist-npm && npm pack');
console.log('  Publish      : cd dist-npm && npm publish --access public');
