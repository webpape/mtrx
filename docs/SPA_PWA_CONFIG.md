# SPA / PWA Configuration & Ultra-Fast HMR Server

## 1. `mtrx.config.json` File

A single JSON file at the root drives both the dev server and the production build:

```json
{
  "entry": "examples/mobile-app/app.mtrx",
  "outDir": "dist",
  "mode": "pwa",
  "title": "MTRX Flow — Mobile PWA",
  "port": 4173,
  "inline": false,
  "strictTypeCheck": true,
  "pwa": {
    "shortName": "MTRX Flow",
    "description": "Ultra-fast mobile app written in MTRX",
    "themeColor": "#6366f1",
    "backgroundColor": "#090d16",
    "display": "standalone",
    "orientation": "portrait",
    "cacheStrategy": "stale-while-revalidate"
  }
}
```

### App-specific configuration

With `--entry path/app.mtrx`, a `mtrx.config.json` next to that file overrides the root one (title, PWA identity, mode, etc.). Its `entry` and `port` fields are ignored, and CLI flags always take precedence.

## 2. `spa` Mode vs `pwa` Mode

| Generated Artifact | `"mode": "spa"` | `"mode": "pwa"` |
| :--- | :---: | :---: |
| `index.html` + `app.js` + `app.css` + `app.d.ts` | ✅ | ✅ |
| `404.html` (SPA fallback for static hosting) | ✅ | ✅ |
| `manifest.webmanifest` (installable iOS / Android / Desktop) | ❌ | ✅ |
| `sw.js` (precached Service Worker + offline mode) | ❌ | ✅ |
| `icon-192.svg` & `icon-512.svg` (maskable vector icons) | ❌ | ✅ |
| `<meta apple-mobile-web-app-*>` tags & SW registration | ❌ | ✅ |

Quick CLI options:

```bash
yarn build:spa              # Compile as SPA
yarn build:pwa              # Compile as PWA
yarn build --inline         # Bundle everything into a single standalone index.html
```

## 3. Why `yarn dev` is Faster than Vite

Vite has to resolve an ES module graph, pre-bundle `node_modules` via esbuild, and run multiple plugins per file.
The `mtrx dev` server eliminates that entire layer:

1. **Cold start < 20 ms** (native Node HTTP server + in-memory compilation).
2. **Sub-millisecond to few-millisecond recompilation** (`0.055 ms` for `pulse.mtrx`, `2.88 ms` for the full mobile app).
3. **Stateful HMR via SSE**: on every save, only `/__mtrx_app.js` is re-imported and CSS is updated in place while **preserving all signals in memory** (`window.__MTRX_STATE__`) — your active tab, filters, typed inputs, and added items stay intact.
4. **Non-blocking async type-checking**: strict TypeScript checking runs immediately after sending the HMR patch and displays an error overlay only if a type error is detected.

## 4. Integrating into an Existing Vite Project

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import { mtrxPlugin } from 'vite-plugin-mtrx';

export default defineConfig({
  plugins: [mtrxPlugin({ mode: 'pwa' })],
});
```

```ts
// main.ts
import mountApp from './examples/mobile-app/app.mtrx';
mountApp('#app');
```
