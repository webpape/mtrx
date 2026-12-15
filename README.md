# MTRX — Minimal Token Reactive eXpression

**MTRX** (*Minimal Token Reactive eXpression*) is an **AI-native**, ultra-dense, **Virtual DOM-free** UI language compiled to pure HTML, CSS, and JavaScript. It combines **strict TypeScript**, **37 Google Material 3 Expressive Web Components**, a **sub-millisecond HMR dev server**, **co-located API routes**, and **SPA / PWA / SSG / SSR builds** in 1 line of config.

> npm: [@webpape/mtrx](https://www.npmjs.com/package/@webpape/mtrx) · GitHub: [github.com/webpape/mtrx](https://github.com/webpape/mtrx) · Live demo: [webpape.github.io/mtrx](https://webpape.github.io/mtrx/) · AI Index: [`llms.txt`](./llms.txt)

---

## Quick Start

Install the CLI globally:

```bash
npm install -g @webpape/mtrx
```

Or run it directly with `npx` (no global install needed):

```bash
npx @webpape/mtrx init my-app --template m3e
cd my-app
npx @webpape/mtrx dev
```

Once installed globally, create and run your first app:

```bash
# Create a new project (includes app.mtrx, mtrx.config.json, llms.txt & .agents/skills/)
mtrx init my-app --template m3e          # Templates: m3e | minimal | fullstack
cd my-app

# Start the sub-millisecond HMR dev server (http://127.0.0.1:4173)
mtrx dev

# Build for production
mtrx build --mode pwa --outDir dist      # Modes: pwa | spa | ssg | ssr
```

---

## CLI Commands

```bash
# Development & production builds
mtrx dev                                 # Instant stateful HMR server
mtrx build --mode pwa                    # Offline-ready PWA (manifest + sw.js + icons)
mtrx build --mode spa                    # Lightweight SPA + 404.html fallback
mtrx build --mode ssg                    # Static prerender per [V/route] view (SEO/LCP)
mtrx build --mode ssr                    # Edge/Node server (server.mjs + api.mjs)
mtrx build --inline                      # Single standalone index.html bundle

# TypeScript checks, formatting & AI-agent tools
mtrx check app.mtrx                      # Strict TypeScript & template verification
mtrx check app.mtrx --json               # Structured JSON diagnostics for AI agents
mtrx fmt .                               # Format .mtrx files (3 spaces); --check to verify
mtrx spec m3e                            # Compact cheat-sheet directly in your terminal
mtrx skills install                      # Copy .agents/skills/ + llms.txt into an existing project

# Migrate existing Vue 3 (TS) or React (TSX) components to MTRX
mtrx convert App.vue --build --mode pwa
mtrx convert App.tsx --build --mode spa
```

---

## Vite Integration

Install `@webpape/mtrx` in your Vite project:

```bash
npm install -D @webpape/mtrx
```

Then register the plugin in `vite.config.ts`:

```ts
import { defineConfig } from 'vite';
import mtrx from '@webpape/mtrx/vite';

export default defineConfig({
  plugins: [mtrx({ mode: 'pwa', strictTypeCheck: true })],
});
```

---

## Minimal Example (5 Lines)

```mtrx
@1{bg:#090d16,fg:#f1f5f9,c:#1e293b}@0{bg:#f8fafc,fg:#0f172a,c:#fff}
[H L"PULSE" ⌨$0:"Search..." ⚡~1↗:root"◑"]
[M $0|⏱3⇢0|?⏳◌3⚠↻✓*§]
[F "v2.0"]
0:"https://api.example.com/items?q=$0" §:{article.card>h3:.title}
```

Equivalent in **ASCII-floor v2.0** mode (111 BPE tokens vs 1,108 in React + TS + CSS = **-90.0%**):

```mtrx
@1{bg:#090d16,fg:#f1f5f9,c:#1e293b}@0{bg:#f8fafc,fg:#0f172a,c:#fff}
[H L"PULSE" I$0:"Search..." !~1->:root"◑"]
[M $0|^3>>0|?L3E*#]
[F "v2.0"]
0:"https://api.example.com/items?q=$0" #:{article.card>h3:.title}
```

### 1-Line Sortable, Paginated Table

Common UI patterns fit on a single line instead of repeated CSS and boilerplate:

```mtrx
$orders|s(it.date,1)|p(10)|*T@(open(it)){"Client">.nowrap>.av[hue(it.client)]:.(ini(it.client))+b:.client,"Amount".num:.(m$(it.amt)),"Status">.pill:.status}:"No orders for \"{$q}\"."
```

This single line produces a sortable, paginated table with avatars, status pills, and an empty state, automatically rendered as cards on mobile.

---

## Live AI Coding Benchmark (MTRX vs React vs Vue)

We ran the exact same 2-step prompt ([`benchmarks/ai-prompt-test/PROMPT.md`](benchmarks/ai-prompt-test/PROMPT.md) — **Prompt 1**: build a full responsive Team Task & Sprint Tracker; **Prompt 2**: add 4 new features to the existing app) across 3 parallel AI agents:

![MTRX vs React vs Vue — Live AI Coding Benchmark](https://raw.githubusercontent.com/webpape/mtrx/main/docs/assets/ai-benchmark-chart.svg)

| Stack | Final Lines | Tokens P1 (`o200k`) | +Tokens P2 | Final Tokens | Total Consumed (Write + Read) | AI Time (P1 + P2) | vs MTRX |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| **MTRX (`.mtrx`)** | **142** | **1,346** | **+350** | **1,696** | **3,042** | **68s** (`35s + 33s`) | **1.00× (baseline)** |
| Vue 3 + TS (`.vue`) | 1,534 | 8,899 | +1,032 | 9,931 | 18,830 | 102s (`66s + 36s`) | 6.19× (**-83.8%** in MTRX) |
| React + TS + CSS | 1,491 | 9,065 | +1,082 | 10,147 | 19,212 | 98s (`63s + 35s`) | 6.32× (**-84.2%** in MTRX) |

---

## Highlights

- **Massive AI token savings (measured in real `o200k_base` BPE)**:
  - **-88.6% to -90.0% fewer tokens** (**9.98× more compact**) on the reference app `pulse.mtrx` vs React + TypeScript + CSS.
  - **-65.7% to -66.6% fewer tokens** (**3.00× more compact**) on a full mobile PWA app (4 SPA views, swipeable Navigation Drawer, 3 Bottom Sheets, Modal, Budget, Live API with debounce & retry `↻`, Toast) — excluding touch physics, Service Worker, and Manifest code that MTRX generates automatically.
- **Sub-millisecond compilation & stateful HMR**:
  - **0.055 ms** per compilation for `pulse.mtrx`, **2.88 ms** for a full mobile app.
  - Zero pre-bundling, zero Rollup graph in dev: `mtrx dev` starts in **< 20 ms** and preserves active signal state across hot reloads.
- **Full built-in TypeScript**:
  - Interfaces, union/literal types, generics, intersections, utility types (`Pick`, `Omit`, `Partial`, `Record`), typed `fn` functions, `ts{ ... }` blocks, end-to-end static verification of signals, endpoints, and template fields, and automatic `.d.ts` generation.
- **Zero Virtual DOM & native XSS safety**:
  - Fine-grained reactive micro-kernel (`sig` / `eff`, ~350 bytes) compiling to pure `document.createElement` and `textContent` (no `innerHTML`).
- **SPA or PWA in 1 line**:
  - Switching `"mode": "spa"` or `"mode": "pwa"` in `mtrx.config.json` toggles Web App Manifest, offline Service Worker (`sw.js`), and icon generation.

---

## Documentation

- [Full Language Specification (`docs/LANGUAGE_SPEC.md`)](docs/LANGUAGE_SPEC.md)
- [TypeScript Type System (`docs/TYPE_SYSTEM.md`)](docs/TYPE_SYSTEM.md)
- [Mobile Components: Drawer, Bottom Sheet, Modal, SPA (`docs/MOBILE_COMPONENTS.md`)](docs/MOBILE_COMPONENTS.md)
- [SPA & PWA Configuration and HMR (`docs/SPA_PWA_CONFIG.md`)](docs/SPA_PWA_CONFIG.md)
- [MTRX v3.0 Guide: Multi-file, Persistence, Validation, SSR/SSG, API & LSP (`docs/V3_FULLSTACK_GUIDE.md`)](docs/V3_FULLSTACK_GUIDE.md)
- [Google Material 3 Expressive Library (`docs/M3_EXPRESSIVE.md`)](docs/M3_EXPRESSIVE.md)
- [Automatic Vue 3 & React → MTRX Migration (`docs/MIGRATION_VUE_REACT.md`)](docs/MIGRATION_VUE_REACT.md)
- [Full AI Token Optimization Report (`docs/TOKEN_BENCHMARK.md`)](docs/TOKEN_BENCHMARK.md)
- [AI Skill: MTRX Language (`.agents/skills/mtrx-language/SKILL.md`)](.agents/skills/mtrx-language/SKILL.md)
- [AI Skill: Material 3 Expressive (`.agents/skills/mtrx-m3-expressive/SKILL.md`)](.agents/skills/mtrx-m3-expressive/SKILL.md)
- [AI Skill: SPA/PWA Builder (`.agents/skills/mtrx-app-builder/SKILL.md`)](.agents/skills/mtrx-app-builder/SKILL.md)
