---
name: mtrx-app-builder
description: >-
  Complete runbook for configuring, launching with ultra-fast hot-reload (yarn dev), building as SPA or PWA (yarn build), running TypeScript checks, and measuring BPE token savings for an MTRX application.
  Activate whenever the user wants to start the MTRX dev server, switch an app between SPA and PWA via mtrx.config.json, integrate vite-plugin-mtrx, or run token benchmarks.
---

# MTRX App Builder — Dev HMR, SPA/PWA Build & Benchmarks

Standardized workflow to configure, run, and ship an MTRX application.

---

## 1. Configure SPA or PWA Mode (`mtrx.config.json`)

1. Create or edit `mtrx.config.json` at the project root (template available in [mtrx.config.template.json](resources/mtrx.config.template.json)).
2. Choose `"mode": "spa"` for a lightweight Single-Page App or `"mode": "pwa"` to automatically generate `manifest.webmanifest`, `sw.js` (offline Service Worker), and SVG icons.
3. See [spa-pwa-config.md](references/spa-pwa-config.md) for advanced options (`cacheStrategy`, `inline`, `display`, `themeColor`).

---

## 2. Start the Ultra-Fast HMR Dev Server

Run:

```bash
yarn dev
```

Or with a specific entry file:

```bash
yarn dev --entry examples/pulse.mtrx --port 4173
```

How MTRX HMR works:
- In-memory compilation in **< 3 ms** (0 pre-bundling, 0 Rollup graph).
- Automatic state preservation for all signals (`window.__MTRX_STATE__`) during hot reload.
- Strict TypeScript checking runs in the background without blocking the visual patch.

---

## 3. Build for Production (SPA or PWA)

```bash
# Uses the mode defined in mtrx.config.json
yarn build

# Force an SPA or PWA build from the command line
yarn build:spa
yarn build:pwa
```

For a standalone single-file HTML bundle (`dist/index.html`):

```bash
yarn build --inline
```

---

## 4. Verify Quality and AI Token Savings

```bash
# Static TypeScript check + endpoint/template reference validation
yarn mtrx:check

# Unit & DOM integration test suite
yarn test

# Real BPE measurement (o200k_base & cl100k_base) vs React + TypeScript + CSS
yarn bench

# Convert a Vue 3 (.vue) or React (.tsx) component to MTRX + optional build
yarn convert:vue <App.vue> [--out out.mtrx] [--build] [--mode spa|pwa]
yarn convert:react <App.tsx> [--out out.mtrx] [--build] [--mode spa|pwa]
```

---

## 5. Pre-Release Validation Checklist

- [ ] `yarn mtrx:check` returns 0 errors.
- [ ] `yarn test` passes 100%.
- [ ] In `pwa` mode, verify `dist/manifest.webmanifest`, `dist/sw.js`, and `dist/icon-192.svg` are present.
- [ ] In `spa` mode, verify `dist/index.html` and `dist/404.html` are present.
