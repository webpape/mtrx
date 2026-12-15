# Configuration SPA / PWA & Serveur HMR Ultra-Rapide

## 1. Fichier `mtrx.config.json`

Un seul fichier JSON à la racine pilote le serveur de développement et le build de production :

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
    "description": "Application mobile ultra-rapide écrite en MTRX",
    "themeColor": "#6366f1",
    "backgroundColor": "#090d16",
    "display": "standalone",
    "orientation": "portrait",
    "cacheStrategy": "stale-while-revalidate"
  }
}
```

### Configuration propre à une application

Avec `--entry chemin/app.mtrx`, le `mtrx.config.json` placé à côté de ce fichier complète celui de la racine (titre, identité PWA, mode...). Ses champs `entry` et `port` sont ignorés, et les options de la CLI restent prioritaires.

## 2. Mode `spa` vs Mode `pwa`

| Artefact généré | `"mode": "spa"` | `"mode": "pwa"` |
| :--- | :---: | :---: |
| `index.html` + `app.js` + `app.css` + `app.d.ts` | ✅ | ✅ |
| `404.html` (fallback SPA pour hébergement statique) | ✅ | ✅ |
| `manifest.webmanifest` (installable iOS / Android / Desktop) | ❌ | ✅ |
| `sw.js` (Service Worker précaché + mode hors-ligne) | ❌ | ✅ |
| `icon-192.svg` & `icon-512.svg` (icônes vectorielles maskable) | ❌ | ✅ |
| Balises `<meta apple-mobile-web-app-*>` & enregistrement SW | ❌ | ✅ |

Options CLI rapides :

```bash
yarn build:spa              # Compile en SPA
yarn build:pwa              # Compile en PWA
yarn build --inline         # Empaquette tout dans un unique index.html autonome
```

## 3. Pourquoi `yarn dev` est plus rapide que Vite

Vite doit résoudre un graphe ES modules, pré-bundler `node_modules` via esbuild et traverser plusieurs plugins par fichier.
Le serveur `mtrx dev` supprime toute cette couche :

1. **Démarrage à froid < 20 ms** (serveur HTTP Node natif + compilation en mémoire).
2. **Recompilation sub-milliseconde à quelques millisecondes** (`0.055 ms` pour `pulse.mtrx`, `2.88 ms` pour l'application mobile complète).
3. **HMR Stateful via SSE** : à chaque sauvegarde, seul le module `/__mtrx_app.js` est réimporté et le CSS mis à jour en place, tout en **conservant tous les signaux en mémoire** (`window.__MTRX_STATE__`) — votre onglet actif, vos filtres, vos champs saisis et vos items ajoutés restent intacts.
4. **Type-checking asynchrone non-bloquant** : la vérification TypeScript stricte s'exécute immédiatement après l'envoi du patch HMR et affiche un overlay d'erreur uniquement si un défaut de type est détecté.

## 4. Intégration dans un projet Vite existant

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
