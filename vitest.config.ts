import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@mtrx/compiler': path.resolve(__dirname, 'packages/compiler/src/index.ts'),
      '@mtrx/cli': path.resolve(__dirname, 'packages/cli/src/index.ts'),
      '@mtrx/converter': path.resolve(__dirname, 'packages/converter/src/index.ts'),
      '@mtrx/m3-expressive': path.resolve(__dirname, 'packages/m3-expressive/src/index.ts'),
      'vite-plugin-mtrx': path.resolve(__dirname, 'packages/vite-plugin/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['packages/**/tests/**/*.test.ts'],
  },
});
