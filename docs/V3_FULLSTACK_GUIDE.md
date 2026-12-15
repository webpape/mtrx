# MTRX v3.0 — Full-Stack, Modularity, Persistence, Validation, SSR/SSG & LSP Guide

This guide documents the **6 major extensions of MTRX v3.0**, demonstrated together in [examples/fullstack-v3/app.mtrx](../examples/fullstack-v3/app.mtrx).

---

## 1. Multi-File Imports (`use "./..."`), Typed Components (`C`) & M3E Tree-Shaking

```mtrx
// ui-kit.mtrx
T Note { id: num, title: str, email: str }
C KpiCard(label: str, val: str) {
  [G.kpi =.muted(label) =.kpi-val(val)]
}

// app.mtrx
use m3e{seed:#006a6a}       // Automatically tree-shaken: only used <m3-*> components are compiled!
use "./ui-kit.mtrx"         // Recursive resolution + multi-file HMR in `yarn dev`

[M <KpiCard("Notes", String($4.length))>]
```

- To include all 37 M3E components without tree-shaking (e.g., showcase), use `use m3e{seed:#6750a4,all:true}`.

---

## 2. 1-Operator Persistence & URL Sync (`@local`, `@idb`, `@url`)

```mtrx
~1@local("theme"): bool = 1          // Automatic localStorage hydration & write-back
$4@idb("notes"): Note[] = []         // Asynchronous IndexedDB (`mtrx_idb`) hydration & write-back
$0@url("q"): str = ""                // Bidirectional sync with `?q=...` via history.replaceState
```

---

## 3. Built-in Form & Schema Validation

```mtrx
$1: str[req,min=3,max=60] = ""
$2: str[req,email] = ""
$9: num[min=1,max=10000] = 10
```

Supported rules: `req`, `min=N`, `max=N`, `email`, `url`, `pattern=/regex/`.
- `⌨$1` and `⌨$2` inputs automatically receive `aria-invalid` and a reactive `.mtrx-field-err` (`role="alert"`) error message.
- Typed helpers available: `err("$1")`, `valid("$1")`, `validAll()`.

---

## 4. IDE Extension (TextMate Highlighting + LSP Server)

Directory: [`packages/vscode-mtrx/`](../packages/vscode-mtrx/)
- Full TextMate grammar: [`syntaxes/mtrx.tmLanguage.json`](../packages/vscode-mtrx/syntaxes/mtrx.tmLanguage.json)
- Snippets: [`snippets/mtrx.json`](../packages/vscode-mtrx/snippets/mtrx.json)
- **Language Server Protocol (JSON-RPC 2.0)** server: [`src/lsp.ts`](../packages/vscode-mtrx/src/lsp.ts) (`yarn lsp`), providing real-time diagnostics, autocompletion for all 37 `<m3-*>` components and stdlib helpers, plus hover documentation.

---

## 5. `ssg` (Static Prerender) and `ssr` (Edge / Node Server) Modes

In `mtrx.config.json` or via CLI:

```bash
yarn build:ssg    # Prerenders index.html + 1 static HTML page per [V/route] view (SEO & instant LCP)
yarn build:ssr    # Generates dist-ssr/server.mjs (compatible with Cloudflare Workers, Deno, Bun, and Node) + api.mjs
```

---

## 6. Co-located Backend API Routes (`api GET/POST/PUT/PATCH/DELETE`)

```mtrx
api GET /api/notes<Note[]> => {
  const q = (req.query.q || "").toLowerCase();
  return SERVER_NOTES.filter(n => !q || n.title.toLowerCase().includes(q));
}

api POST /api/notes<Note> => {
  const created: Note = { id: Date.now(), title: String(req.body?.title || ""), email: String(req.body?.email || "") };
  SERVER_NOTES.unshift(created);
  return created;
}
```

- Checked with the exact same `T` types as the frontend (zero client/server drift).
- Executed live with hot-reload in `yarn dev` (`dev:v3`) and compiled into `dist/api.mjs` + `dist/server.mjs` in SSR production.
- **Never exposed** in the client `app.js` bundle.
