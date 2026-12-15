# MTRX — Minimal Token Reactive eXpression

**MTRX** (*Minimal Token Reactive eXpression*) is an **AI-native**, ultra-dense, **Virtual DOM-free** UI compilation language designed to maximize LLM token efficiency while providing **strict TypeScript**, **37 Google Material 3 Expressive Web Components**, a **sub-millisecond HMR server**, **co-located API routes**, and **SPA / PWA / SSG / SSR builds** in 1 line of config.

> Official repository: [github.com/webpape/mtrx](https://github.com/webpape/mtrx) · Live demo (GitHub Pages): [webpape.github.io/mtrx](https://webpape.github.io/mtrx/) · AI Index: [`llms.txt`](./llms.txt)

---

## Highlights

- **Massive AI token savings (measured in real `o200k_base` BPE)**:
  - **-88.6% to -90.0% fewer tokens** (**9.98× more compact**) on the reference app `pulse.mtrx` vs React + TypeScript + CSS.
  - **-65.7% to -66.6% fewer tokens** (**3.00× more compact**) on a full mobile PWA app (4 SPA views, swipeable Navigation Drawer, 3 Bottom Sheets, Modal, Budget, Live API with debounce & retry `↻`, Toast) — not even counting the touch physics, Service Worker, and Manifest code that MTRX generates for free.
- **Faster compilation & HMR than Vite**:
  - **0.055 ms** per compilation for `pulse.mtrx`, **2.88 ms** for the full mobile application.
  - Zero pre-bundling, zero Rollup graph in dev: `yarn dev` starts in **< 20 ms** and applies **stateful HMR** (preserves active signals) over SSE.
- **Full built-in TypeScript**:
  - Interfaces, union/literal types, generics, intersections, utility types (`Pick`, `Omit`, `Partial`, `Record`), typed `fn` functions, `ts{ ... }` blocks, end-to-end static verification of signals, endpoints, and template fields, and automatic `.d.ts` generation.
- **Zero Virtual DOM & native XSS safety**:
  - Fine-grained reactive micro-kernel (`sig` / `eff`, ~350 bytes) compiling to pure `document.createElement` and `textContent` (no `innerHTML`).
- **SPA or PWA in 1 line**:
  - Switching `"mode": "spa"` or `"mode": "pwa"` in [`mtrx.config.json`](./mtrx.config.json) toggles generation of the Web App Manifest, offline Service Worker (`sw.js`), and icons.

---

## Quick Start

```bash
# 1. Install dependencies
yarn install

# 2. Launch the full Material 3 Expressive boilerplate app (Mobile / Tablet / Desktop)
yarn dev:m3e-app

# Or launch the mobile PWA app with ultra-fast HMR
yarn dev

# Or launch the Google Material 3 Expressive showcase (37 Web Components)
yarn dev:m3e

# Or launch the minimal 5-line example from the spec (pulse.mtrx)
yarn dev:pulse

# Or launch the Full-Stack v3 app (multi-file, @local/@url/@idb, validation, co-located API)
yarn dev:v3

# 3. Build for production (SPA, PWA, pre-rendered SSG, or Edge/Node SSR)
yarn build
yarn build:m3e-app # PWA build of the full boilerplate app
yarn build:spa     # Force an SPA build
yarn build:pwa     # Force a PWA build
yarn build:ssg     # Static prerender per view (SEO/LCP)
yarn build:ssr     # Edge/Node server (server.mjs + api.mjs)

# 4. Run TypeScript checks, AI-first CLI tools, tests, and benchmarks
yarn mtrx:check examples/m3e-application/app.mtrx --json   # Structured JSON diagnostics for AI agents
yarn mtrx:spec m3e                                          # Compact cheat-sheet directly in the terminal
yarn mtrx:init my-app --template m3e                        # Create a project + install AI skills & llms.txt
yarn mtrx:skills install                                    # Install AI skills into an existing project
yarn fmt examples                                           # Format .mtrx files (3 spaces); --check to verify
yarn test
yarn bench

# 5. Automatically convert a Vue 3 (TS) or React (TSX) app to MTRX + build PWA/SPA
yarn convert:vue examples/vue3-demo/TaskApp.vue --build
yarn convert:react examples/react-demo/TaskApp.tsx --build
```

---

## Using MTRX in an External Project

MTRX can be used in any folder outside this repository:

### 1. Install the CLI via npm (recommended)

```bash
# Install globally
npm install -g @webpape/mtrx

# Or run directly without installing
npx @webpape/mtrx init my-app --template m3e
```

Or build/publish the single `@webpape/mtrx` npm package from this monorepo:

```bash
yarn build:npm                          # Builds dist-npm/ (@webpape/mtrx)
yarn publish:npm                        # Builds and publishes @webpape/mtrx to npm
```

### 2. Create a new external project (with AI skills included)

```bash
# Generates app.mtrx, mtrx.config.json, llms.txt, and .agents/skills/
mtrx init my-app --template m3e          # Templates: m3e | minimal | fullstack
cd my-app

mtrx dev                                # Sub-ms HMR server on http://127.0.0.1:4173
mtrx check app.mtrx --json              # Strict TypeScript check (AI agent format)
mtrx build --mode pwa --outDir dist     # Static PWA build ready for GitHub Pages / Vercel / Netlify
```

### 3. Add AI skills to an existing project

```bash
cd my-existing-project
mtrx skills install                     # Copies .agents/skills/ + llms.txt
mtrx spec m3e                           # Displays the compact cheat-sheet in the terminal
```

### 4. Start from the full `m3e-application` boilerplate

```bash
cp -R ~/.mtrx/examples/m3e-application my-saas
cd my-saas && mtrx dev
```

### 5. Integrate into an existing Vite project

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import mtrx from 'vite-plugin-mtrx';

export default defineConfig({
  plugins: [mtrx({ mode: 'pwa', strictTypeCheck: true })],
});
```

---

## Minimal Example (5 lines — v1.0 Specification)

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

---

## Less Code to Generate

Common tasks fit on a single line rather than repeated CSS and boilerplate functions:

```mtrx
$orders|s(it.date,1)|p(10)|*T@(open(it)){"Client">.nowrap>.av[hue(it.client)]:.(ini(it.client))+b:.client,"Amount".num:.(m$(it.amt)),"Status">.pill:.status}:"No orders for \"{$q}\"."
```

This single line produces a sortable, paginated table with avatars, status pills, and an empty state, automatically rendered as cards on mobile. Full cheat-sheet: [`SKILL.md`](.agents/skills/mtrx-language/SKILL.md).

---

## Monorepo Architecture

```text
language-mtrx/
├── mtrx.config.json                    # Simple SPA / PWA configuration
├── packages/
│   ├── compiler/
│   │   ├── src/
│   │   │   ├── tokens.ts               # Unicode/ASCII tokens & AST
│   │   │   ├── lexer.ts                # Multi-byte lexer (exact line/column)
│   │   │   ├── parser.ts               # EBNF parser + endpoint/template validation
│   │   │   ├── typechecker.ts          # Static TypeScript checker + .d.ts
│   │   │   ├── codegen.ts              # Virtual DOM-free HTML/CSS/JS generator
│   │   │   ├── benchmark.ts            # Real BPE benchmark (o200k_base & cl100k_base)
│   │   │   └── index.ts                # compileMtrx() pipeline
│   │   └── tests/compiler.test.ts      # Vitest suite (unit + JSDOM DOM)
│   ├── cli/src/
│   │   ├── config.ts                   # Reads mtrx.config.json
│   │   ├── dev-server.ts               # Sub-ms HMR server + stateful SSE
│   │   ├── builder.ts                  # SPA & PWA production compiler
│   │   └── index.ts                    # mtrx CLI (dev, build, check)
│   └── vite-plugin/src/index.ts        # Vite plugin (vite-plugin-mtrx)
├── examples/
│   ├── pulse.mtrx                      # 5-line reference app (v1.0)
│   ├── pulse-ascii.mtrx                # ASCII-floor variant (v2.0)
│   ├── mobile-app/app.mtrx             # Full mobile PWA app (MTRX Flow)
│   ├── m3e-showcase/                   # Showcase of all 37 Material 3 Expressive components
│   ├── m3e-application/                # Full management app (orders, CRM, reports)
│   ├── fullstack-v3/                   # Multi-file notes app with co-located API
│   └── react-demo/, vue3-demo/         # React / Vue sources and their MTRX conversion
├── benchmarks/react-ts/                # Idiomatic React+TS+CSS equivalents
├── benchmarks/mtrx/                    # Frozen version of the mobile app, feature-matched with React
├── docs/                               # Full language documentation
└── .agents/skills/                     # Ready-to-use Antigravity skills
    ├── mtrx-language/                  # MTRX authoring & optimization skill
    └── mtrx-app-builder/               # dev/build/SPA/PWA/bench skill
```

---

## Detailed Documentation

- [Full Language Specification (`docs/LANGUAGE_SPEC.md`)](docs/LANGUAGE_SPEC.md)
- [TypeScript Type System (`docs/TYPE_SYSTEM.md`)](docs/TYPE_SYSTEM.md)
- [Mobile Components: Drawer, Bottom Sheet, Modal, SPA (`docs/MOBILE_COMPONENTS.md`)](docs/MOBILE_COMPONENTS.md)
- [SPA & PWA Configuration and HMR (`docs/SPA_PWA_CONFIG.md`)](docs/SPA_PWA_CONFIG.md)
- [MTRX v3.0 Guide: Multi-file, Persistence, Validation, SSR/SSG, API & LSP (`docs/V3_FULLSTACK_GUIDE.md`)](docs/V3_FULLSTACK_GUIDE.md)
- [Google Material 3 Expressive Library (`docs/M3_EXPRESSIVE.md`)](docs/M3_EXPRESSIVE.md)
- [Automatic Vue 3 & React → MTRX Migration (`docs/MIGRATION_VUE_REACT.md`)](docs/MIGRATION_VUE_REACT.md)
- [Full AI Token Optimization Report (`docs/TOKEN_BENCHMARK.md`)](docs/TOKEN_BENCHMARK.md)
- [Antigravity Skill: MTRX Language (`.agents/skills/mtrx-language/SKILL.md`)](.agents/skills/mtrx-language/SKILL.md)
- [Antigravity Skill: Material 3 Expressive (`.agents/skills/mtrx-m3-expressive/SKILL.md`)](.agents/skills/mtrx-m3-expressive/SKILL.md)
- [Antigravity Skill: SPA/PWA Builder (`.agents/skills/mtrx-app-builder/SKILL.md`)](.agents/skills/mtrx-app-builder/SKILL.md)
