# MTRX — Minimal Token Reactive eXpression

**MTRX** (*Minimal Token Reactive eXpression*) est un langage de compilation UI **IA-natif**, ultra-dense et **sans Virtual DOM**, conçu pour maximiser l’efficacité en tokens des LLMs tout en offrant **TypeScript strict**, **37 Web Components Google Material 3 Expressive**, un **serveur HMR sub-milliseconde**, des **routes API co-localisées** et une **compilation SPA / PWA / SSG / SSR** en 1 ligne de config.

> Dépôt officiel : [github.com/webpape/mtrx](https://github.com/webpape/mtrx) · Démo live (GitHub Pages) : [webpape.github.io/mtrx](https://webpape.github.io/mtrx/) · Index IA : [`llms.txt`](./llms.txt)

---

## Points forts

- **Économie massive de tokens IA (mesurée en BPE réel `o200k_base`)** :
  - **-88.6% à -90.0% de tokens** (**9.98× plus compact**) sur l'application de référence `pulse.mtrx` vs React + TypeScript + CSS.
  - **-65.7% à -66.6% de tokens** (**3.00× plus compact**) sur une application mobile PWA complète (4 vues SPA, Navigation Drawer glissable, 3 Bottom Sheets, Modal, Budget, API Live avec debounce & reprise `↻`, Toast) — sans même compter le code de physique tactile, Service Worker et Manifest que MTRX génère gratuitement.
- **Compilation & HMR plus rapides que Vite** :
  - **0.055 ms** par compilation pour `pulse.mtrx`, **2.88 ms** pour l'application mobile complète.
  - Zéro pré-bundling, zéro graphe Rollup en dev : `yarn dev` démarre en **< 20 ms** et applique un **HMR stateful** (préserve les signaux en cours) via SSE.
- **TypeScript complet intégré** :
  - Interfaces, types unions/littéraux, génériques, intersections, types utilitaires (`Pick`, `Omit`, `Partial`, `Record`), fonctions typées `fn`, blocs `ts{ ... }`, vérification statique de bout en bout des signaux, endpoints et champs de templates, et génération automatique de `.d.ts`.
- **Zéro Virtual DOM & Sécurité XSS native** :
  - Micro-noyau réactif à grains fins (`sig` / `eff`, ~350 octets) compilant vers `document.createElement` et `textContent` purs (aucun `innerHTML`).
- **SPA ou PWA en 1 ligne** :
  - Changer `"mode": "spa"` ou `"mode": "pwa"` dans [`mtrx.config.json`](./mtrx.config.json) génère ou non le Manifest Web App, le Service Worker hors-ligne (`sw.js`) et les icônes.

---

## Démarrage rapide

```bash
# 1. Installer les dépendances
yarn install

# 2. Lancer l'application boilerplate complète Material 3 Expressive (Mobile / Tablette / Desktop)
yarn dev:m3e-app

# Ou lancer l'application mobile PWA en HMR ultra-rapide
yarn dev

# Ou lancer la vitrine Google Material 3 Expressive (37 Web Components)
yarn dev:m3e

# Ou lancer l'exemple minimal 5 lignes du PDF (pulse.mtrx)
yarn dev:pulse

# Ou lancer l'app Full-Stack v3 (multi-fichiers, @local/@url/@idb, validation, API co-localisée)
yarn dev:v3

# 3. Compiler pour la production (SPA, PWA, SSG pré-rendu ou SSR Edge/Node)
yarn build
yarn build:m3e-app # Build PWA de l'application boilerplate complète
yarn build:spa     # Force un build SPA
yarn build:pwa     # Force un build PWA
yarn build:ssg     # Prerender statique par vue (SEO/LCP)
yarn build:ssr     # Serveur Edge/Node (server.mjs + api.mjs)

# 4. Vérifier le typage TypeScript, les outils IA-first du CLI, les tests et benchmarks
yarn mtrx:check examples/m3e-application/app.mtrx --json   # Diagnostics JSON structurés pour agents IA
yarn mtrx:spec m3e                                          # Aide-mémoire compact directement dans le terminal
yarn mtrx:init mon-app --template m3e                       # Crée un projet + installe les skills IA & llms.txt
yarn mtrx:skills install                                    # Installe les skills IA dans un projet existant
yarn fmt examples                                           # Formate les .mtrx (3 espaces) ; --check pour vérifier
yarn test
yarn bench

# 5. Convertir automatiquement une app Vue 3 (TS) ou React (TSX) en MTRX + build PWA/SPA
yarn convert:vue examples/vue3-demo/TaskApp.vue --build
yarn convert:react examples/react-demo/TaskApp.tsx --build
```

---

## Utiliser MTRX dans un projet externe

MTRX peut être utilisé dans n’importe quel dossier en dehors de ce dépôt :

### 1. Installer le CLI localement (une seule fois)

```bash
git clone https://github.com/webpape/mtrx.git ~/.mtrx
cd ~/.mtrx && yarn install

# Ajouter un alias `mtrx` dans ~/.zshrc ou ~/.bashrc :
echo 'alias mtrx="npx --prefix ~/.mtrx tsx ~/.mtrx/packages/cli/src/index.ts"' >> ~/.zshrc
source ~/.zshrc
```

### 2. Créer un nouveau projet externe (avec skills IA incluses)

```bash
# Génère app.mtrx, mtrx.config.json, llms.txt et .agents/skills/
mtrx init mon-app --template m3e        # Templates : m3e | minimal | fullstack
cd mon-app

mtrx dev                                # Serveur HMR sub-ms sur http://127.0.0.1:4173
mtrx check app.mtrx --json              # Vérification TypeScript stricte (format agent IA)
mtrx build --mode pwa --outDir dist     # Build PWA statique prêt pour GitHub Pages / Vercel / Netlify
```

### 3. Ajouter les skills IA dans un projet déjà existant

```bash
cd mon-projet-existant
mtrx skills install                     # Copie .agents/skills/ + llms.txt
mtrx spec m3e                           # Affiche l'aide-mémoire compact dans le terminal
```

### 4. Partir du boilerplate complet `m3e-application`

```bash
cp -R ~/.mtrx/examples/m3e-application mon-saas
cd mon-saas && mtrx dev
```

### 5. Intégration dans un projet Vite existant

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import mtrx from 'vite-plugin-mtrx';

export default defineConfig({
  plugins: [mtrx({ mode: 'pwa', strictTypeCheck: true })],
});
```

---

## Exemple minimal (5 lignes — Spécification v1.0)

```mtrx
@1{bg:#090d16,fg:#f1f5f9,c:#1e293b}@0{bg:#f8fafc,fg:#0f172a,c:#fff}
[H L"PULSE" ⌨$0:"Rechercher..." ⚡~1↗:root"◑"]
[M $0|⏱3⇢0|?⏳◌3⚠↻✓*§]
[F "v2.0"]
0:"https://api.example.com/items?q=$0" §:{article.card>h3:.title}
```

Équivalent en mode **Plancher ASCII v2.0** (111 tokens BPE contre 1 108 en React + TS + CSS = **-90.0%**):

```mtrx
@1{bg:#090d16,fg:#f1f5f9,c:#1e293b}@0{bg:#f8fafc,fg:#0f172a,c:#fff}
[H L"PULSE" I$0:"Rechercher..." !~1->:root"◑"]
[M $0|^3>>0|?L3E*#]
[F "v2.0"]
0:"https://api.example.com/items?q=$0" #:{article.card>h3:.title}
```

---

## Moins de code à générer

Les tâches courantes tiennent en une ligne, plutôt qu'en CSS et fonctions répétés :

```mtrx
$orders|s(it.date,1)|p(10)|*T@(open(it)){"Client">.nowrap>.av[hue(it.client)]:.(ini(it.client))+b:.client,"Montant".num:.(m$(it.amt)),"Statut">.pill:.status}:"Aucune commande pour « {$q} »."
```

Cette ligne donne un tableau triable et paginé, avec avatars, pastilles et état vide, affiché en cartes sur mobile. L'aide-mémoire complet : [`SKILL.md`](.agents/skills/mtrx-language/SKILL.md).

---

## Architecture du monorepo

```text
language-mtrx/
├── mtrx.config.json                    # Configuration SPA / PWA simple
├── packages/
│   ├── compiler/
│   │   ├── src/
│   │   │   ├── tokens.ts               # Jetons Unicode/ASCII & AST
│   │   │   ├── lexer.ts                # Lexer multi-octets (ligne/colonne exactes)
│   │   │   ├── parser.ts               # Parseur EBNF + validation endpoints/templates
│   │   │   ├── typechecker.ts          # Vérificateur TypeScript statique + .d.ts
│   │   │   ├── codegen.ts              # Générateur HTML/CSS/JS sans Virtual DOM
│   │   │   ├── benchmark.ts            # Benchmark BPE réel (o200k_base & cl100k_base)
│   │   │   └── index.ts                # Pipeline compileMtrx()
│   │   └── tests/compiler.test.ts      # Suite Vitest (unitaire + DOM JSDOM)
│   ├── cli/src/
│   │   ├── config.ts                   # Lecture mtrx.config.json
│   │   ├── dev-server.ts               # Serveur HMR sub-ms + SSE stateful
│   │   ├── builder.ts                  # Compilateur production SPA & PWA
│   │   └── index.ts                    # CLI mtrx (dev, build, check)
│   └── vite-plugin/src/index.ts        # Plugin Vite (vite-plugin-mtrx)
├── examples/
│   ├── pulse.mtrx                      # App de référence 5 lignes (v1.0)
│   ├── pulse-ascii.mtrx                # Variante plancher ASCII (v2.0)
│   ├── mobile-app/app.mtrx             # Application mobile PWA complète (MTRX Flow)
│   ├── m3e-showcase/                   # Vitrine des 37 composants Material 3 Expressive
│   ├── m3e-application/                # Application de gestion complète (commandes, CRM, rapports)
│   ├── fullstack-v3/                   # Notes multi-fichiers avec API co-localisée
│   └── react-demo/, vue3-demo/         # Sources React / Vue et leur conversion MTRX
├── benchmarks/react-ts/                # Équivalents idiomatiques React+TS+CSS
├── benchmarks/mtrx/                    # Version figée de l'app mobile, à périmètre égal avec React
├── docs/                               # Documentation complète du langage
└── .agents/skills/                     # Skills Antigravity prêts à l'emploi
    ├── mtrx-language/                  # Skill d'écriture & optimisation MTRX
    └── mtrx-app-builder/               # Skill dev/build/SPA/PWA/bench
```

---

## Documentation détaillée

- [Spécification complète du langage (`docs/LANGUAGE_SPEC.md`)](docs/LANGUAGE_SPEC.md)
- [Système de types TypeScript (`docs/TYPE_SYSTEM.md`)](docs/TYPE_SYSTEM.md)
- [Composants Mobiles : Drawer, Bottom Sheet, Modal, SPA (`docs/MOBILE_COMPONENTS.md`)](docs/MOBILE_COMPONENTS.md)
- [Configuration SPA & PWA et HMR (`docs/SPA_PWA_CONFIG.md`)](docs/SPA_PWA_CONFIG.md)
- [Guide MTRX v3.0 : Multi-fichiers, Persistance, Validation, SSR/SSG, API & LSP (`docs/V3_FULLSTACK_GUIDE.md`)](docs/V3_FULLSTACK_GUIDE.md)
- [Bibliothèque Google Material 3 Expressive (`docs/M3_EXPRESSIVE.md`)](docs/M3_EXPRESSIVE.md)
- [Migration automatique Vue 3 & React → MTRX (`docs/MIGRATION_VUE_REACT.md`)](docs/MIGRATION_VUE_REACT.md)
- [Rapport complet d'optimisation des tokens IA (`docs/TOKEN_BENCHMARK.md`)](docs/TOKEN_BENCHMARK.md)
- [Skill Antigravity : Langage MTRX (`.agents/skills/mtrx-language/SKILL.md`)](.agents/skills/mtrx-language/SKILL.md)
- [Skill Antigravity : Material 3 Expressive (`.agents/skills/mtrx-m3-expressive/SKILL.md`)](.agents/skills/mtrx-m3-expressive/SKILL.md)
- [Skill Antigravity : Builder SPA/PWA (`.agents/skills/mtrx-app-builder/SKILL.md`)](.agents/skills/mtrx-app-builder/SKILL.md)
