import fs from 'node:fs';
import path from 'node:path';

export interface MtrxPwaConfig {
  shortName?: string;
  description?: string;
  themeColor?: string;
  backgroundColor?: string;
  display?: 'standalone' | 'minimal-ui' | 'fullscreen' | 'browser';
  orientation?: 'portrait' | 'any' | 'landscape';
  cacheStrategy?: 'stale-while-revalidate' | 'network-first' | 'cache-first';
}

export interface MtrxConfig {
  entry: string;
  outDir: string;
  mode: 'spa' | 'pwa' | 'ssg' | 'ssr';
  title: string;
  port: number;
  inline?: boolean;
  strictTypeCheck?: boolean;
  pwa?: MtrxPwaConfig;
}

export const DEFAULT_CONFIG: MtrxConfig = {
  entry: 'examples/mobile-app/app.mtrx',
  outDir: 'dist',
  mode: 'pwa',
  title: 'MTRX App',
  port: 4173,
  inline: false,
  strictTypeCheck: true,
  pwa: {
    shortName: 'MTRX',
    description: 'Ultra-fast AI-native application compiled with MTRX',
    themeColor: '#6366f1',
    backgroundColor: '#090d16',
    display: 'standalone',
    orientation: 'portrait',
    cacheStrategy: 'stale-while-revalidate',
  },
};

export function loadMtrxConfig(cwd: string, overrides: Partial<MtrxConfig> = {}): MtrxConfig {
  const readConfig = (file: string): Partial<MtrxConfig> =>
    fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<MtrxConfig>) : {};

  const rootPath = path.resolve(cwd, 'mtrx.config.json');
  let fileConfig = readConfig(rootPath);

  // An app run with `--entry` uses the mtrx.config.json sitting next to it (title, PWA identity, ...)
  // on top of the workspace one. `entry` and `port` stay under control of the root config / CLI flags.
  if (overrides.entry) {
    const localPath = path.join(path.dirname(path.resolve(cwd, overrides.entry)), 'mtrx.config.json');
    if (localPath !== rootPath) {
      const { entry: _entry, port: _port, ...local } = readConfig(localPath);
      fileConfig = { ...fileConfig, ...local, pwa: { ...(fileConfig.pwa ?? {}), ...(local.pwa ?? {}) } };
    }
  }

  return {
    ...DEFAULT_CONFIG,
    ...fileConfig,
    ...stripUndefined(overrides),
    pwa: {
      ...DEFAULT_CONFIG.pwa,
      ...(fileConfig.pwa ?? {}),
      ...(overrides.pwa ?? {}),
    },
  };
}

function stripUndefined<T extends object>(obj: Partial<T>): Partial<T> {
  const out: Partial<T> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  }
  return out;
}
