# MTRX v3.0 — Guide Full-Stack, Modularité, Persistance, Validation, SSR/SSG & LSP

Ce guide documente les **6 grandes extensions de MTRX v3.0**, démontrées ensemble dans [examples/fullstack-v3/app.mtrx](../examples/fullstack-v3/app.mtrx).

---

## 1. Imports multi-fichiers (`use "./..."`), Composants typés (`C`) & Tree-Shaking M3E

```mtrx
// ui-kit.mtrx
T Note { id: num, title: str, email: str }
C KpiCard(label: str, val: str) {
  [G.kpi =.muted(label) =.kpi-val(val)]
}

// app.mtrx
use m3e{seed:#006a6a}       // Tree-shaken automatiquement : seuls les <m3-*> utilisés sont compilés !
use "./ui-kit.mtrx"         // Résolution récursive + HMR multi-fichiers dans `yarn dev`

[M <KpiCard("Notes", String($4.length))>]
```

- Pour embarquer les 37 composants M3E sans tree-shaking (ex. vitrine), utiliser `use m3e{seed:#6750a4,all:true}`.

---

## 2. Persistance & Sync URL en 1 opérateur (`@local`, `@idb`, `@url`)

```mtrx
~1@local("theme"): bool = 1          // Hydratation & écriture automatiques localStorage
$4@idb("notes"): Note[] = []         // Hydratation & écriture asynchrones IndexedDB (`mtrx_idb`)
$0@url("q"): str = ""                // Sync bidirectionnelle avec `?q=...` via history.replaceState
```

---

## 3. Validation de formulaires & schémas intégrée

```mtrx
$1: str[req,min=3,max=60] = ""
$2: str[req,email] = ""
$9: num[min=1,max=10000] = 10
```

Règles supportées : `req`, `min=N`, `max=N`, `email`, `url`, `pattern=/regex/`.
- Les champs `⌨$1` et `⌨$2` reçoivent automatiquement `aria-invalid` et un message d'erreur réactif `.mtrx-field-err` (`role="alert"`).
- Helpers typés disponibles : `err("$1")`, `valid("$1")`, `validAll()`.

---

## 4. Extension IDE (Coloration TextMate + Serveur LSP)

Dossier : [`packages/vscode-mtrx/`](../packages/vscode-mtrx/)
- Grammaire TextMate complète : [`syntaxes/mtrx.tmLanguage.json`](../packages/vscode-mtrx/syntaxes/mtrx.tmLanguage.json)
- Snippets : [`snippets/mtrx.json`](../packages/vscode-mtrx/snippets/mtrx.json)
- Serveur **Language Server Protocol (JSON-RPC 2.0)** : [`src/lsp.ts`](../packages/vscode-mtrx/src/lsp.ts) (`yarn lsp`), offrant diagnostics temps réel, autocomplétion des 37 `<m3-*>` et helpers stdlib, ainsi que la documentation au survol (*hover*).

---

## 5. Modes `ssg` (Prerender statique) et `ssr` (Serveur Edge / Node)

Dans `mtrx.config.json` ou en CLI :

```bash
yarn build:ssg    # Pré-rend index.html + 1 page HTML statique par vue [V/route] (SEO & LCP instantané)
yarn build:ssr    # Génère dist-ssr/server.mjs (compatible Cloudflare Workers, Deno, Bun et Node) + api.mjs
```

---

## 6. Routes API Backend co-localisées (`api GET/POST/PUT/PATCH/DELETE`)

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

- Vérifiées avec les mêmes types `T` que le frontend (zéro désynchronisation client/serveur).
- Exécutées en direct avec hot-reload dans `yarn dev` (`dev:v3`) et compilées dans `dist/api.mjs` + `dist/server.mjs` en production SSR.
- **Jamais exposées** dans le bundle client `app.js`.
