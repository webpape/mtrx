---
name: mtrx-app-builder
description: >-
  Runbook complet pour configurer, lancer en hot-reload ultra-rapide (yarn dev), compiler en SPA ou PWA (yarn build), vérifier le typage TypeScript et mesurer le gain de tokens BPE d'une application MTRX.
  À activer dès que l'utilisateur veut démarrer le serveur de dev MTRX, passer une application de SPA à PWA via mtrx.config.json, intégrer vite-plugin-mtrx ou lancer les benchmarks de tokens.
---

# MTRX App Builder — Dev HMR, SPA/PWA Build & Benchmarks

Procédure standardisée pour configurer, exécuter et livrer une application MTRX.

---

## 1. Configurer le mode SPA ou PWA (`mtrx.config.json`)

1. Créer ou éditer `mtrx.config.json` à la racine du projet (modèle disponible dans [mtrx.config.template.json](resources/mtrx.config.template.json)).
2. Choisir `"mode": "spa"` pour une Single-Page App légère ou `"mode": "pwa"` pour générer automatiquement `manifest.webmanifest`, `sw.js` (Service Worker hors-ligne) et les icônes SVG.
3. Consulter [spa-pwa-config.md](references/spa-pwa-config.md) pour les options avancées (`cacheStrategy`, `inline`, `display`, `themeColor`).

---

## 2. Démarrer le serveur de développement HMR ultra-rapide

Exécuter :

```bash
yarn dev
```

Ou sur une entrée spécifique :

```bash
yarn dev --entry examples/pulse.mtrx --port 4173
```

Fonctionnement du HMR MTRX :
- Compilation en mémoire en **< 3 ms** (0 pre-bundling, 0 graphe Rollup).
- Préservation automatique de l'état de tous les signaux (`window.__MTRX_STATE__`) lors du rechargement à chaud.
- Vérification TypeScript stricte exécutée en arrière-plan sans bloquer le patch visuel.

---

## 3. Construire pour la production (SPA ou PWA)

```bash
# Utilise le mode défini dans mtrx.config.json
yarn build

# Forcer un build SPA ou PWA en ligne de commande
yarn build:spa
yarn build:pwa
```

Pour un bundle autonome en un seul fichier HTML (`dist/index.html`) :

```bash
yarn build --inline
```

---

## 4. Vérifier la qualité et l'économie de tokens IA

```bash
# Vérification statique TypeScript + références endpoints/templates
yarn mtrx:check

# Suite de tests unitaires & intégration DOM
yarn test

# Mesure réelle BPE (o200k_base & cl100k_base) vs React + TypeScript + CSS
yarn bench

# Convertir un composant Vue 3 (.vue) ou React (.tsx) vers MTRX + build optionnel
yarn convert:vue <App.vue> [--out out.mtrx] [--build] [--mode spa|pwa]
yarn convert:react <App.tsx> [--out out.mtrx] [--build] [--mode spa|pwa]
```

---

## 5. Checklist de validation avant livraison

- [ ] `yarn mtrx:check` retourne 0 erreur.
- [ ] `yarn test` passe à 100%.
- [ ] En mode `pwa`, vérifier la présence de `dist/manifest.webmanifest`, `dist/sw.js` et `dist/icon-192.svg`.
- [ ] En mode `spa`, vérifier la présence de `dist/index.html` et `dist/404.html`.
