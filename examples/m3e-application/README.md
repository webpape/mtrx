# `m3e-application` — Boilerplate Complet MTRX + Material 3 Expressive

Application SaaS / CRM complète prête à servir de **boilerplate de production** en **MTRX v3.1** + **Google Material 3 Expressive (`@mtrx/m3-expressive`)**, 100 % responsive (**Mobile**, **Tablette** et **Desktop**), avec zéro Virtual DOM et zéro `innerHTML`.

## Architecture Modulaire

| Fichier | Rôle |
| --- | --- |
| `app.mtrx` | Shell adaptatif 3 modes (Mobile Bottom Nav + Drawer, Tablette Nav Rail, Desktop Sidebar), 5 vues routées, DataGrids, graphiques interactifs, overlays natifs `<dialog>`. |
| `models.mtrx` | Types TypeScript stricts (`Order`, `Customer`, `ApiLog`, `ChartPoint`, `Activity`), composants réutilisables `C` (`PageHead`, `EmptyBox`), données mock tabulaires (`Order[[...]]`). |
| `mock-api.mtrx` | Routes backend co-localisées (`api GET/POST /api/...`) + moteur Mock REST API client (latence configurable, simulation erreur HTTP 500 + Retry, journal live). |
| `mtrx.config.json` | Configuration PWA/SPA prête à builder. |

## Fonctionnalités incluses

- **Navigation adaptative (Mobile / Tablette / Desktop)** via une source unique `*N` :
  - `< 768px` (Mobile) : Top App Bar, Bottom Nav flottante `[N]`, Drawer swipeable `[D]`
  - `768px – 1023px` (Tablette) : Navigation Rail latéral compact (`86px`)
  - `>= 1024px` (Desktop) : Sidebar permanente (`252px`) avec widget d'objectif mensuel
- **5 vues SPA routées** :
  1. `/dashboard` : Hero + Studio OKLCH, 4 KPI calculés en direct, graphique revenus par période (`7j | 30j | 12m`), objectif `M3.prog.wavy`, activité live, commandes récentes, Floating Toolbar & FAB Menu.
  2. `/orders` : **DataGrid complet** — recherche synchronisée dans l'URL (`?q=`), filtres statut, tri multi-colonnes (`▲`/`▼`), sélection multi-lignes + actions groupées (`Marquer payées`, `Supprimer`), pagination (`5 | 10 | 25`), export CSV, inspecteur latéral `[M3.side]`, création validée via Bottom Sheet `[B]`.
  3. `/customers` : **CRM** avec bascule `Tableau / Cartes`, filtres par plan (`Enterprise | Pro | Starter`), tri, inspecteur client + upgrade en 1 clic, modal de création `[O]` validé.
  4. `/analytics` : **Simulateur ARR** interactif (`M3.slider`, `M3.sel`, `M3.date`, `M3.prog.wavy`), répartition par produit, et **Console Mock API Live** (historique HTTP `GET/POST/PATCH/DELETE`, statuts `200/201/500`, latence en ms).
  5. `/settings` : Studio de thème M3E (6 couleurs OKLCH + mode sombre + densité Confortable/Compact persistés en `@local`), formulaire profil validé, simulateur de latence & panne API 500, réinitialisation démo avec modal de confirmation `[O]`.

## Commandes

```bash
# Lancer en développement (HMR sub-milliseconde + routes API co-localisées)
yarn dev:m3e-app

# Vérifier les types TypeScript stricts
yarn mtrx:check --entry examples/m3e-application/app.mtrx

# Compiler en PWA installable de production
yarn build:m3e-app
```

## Adapter en projet réel

Pour remplacer la couche Mock API par votre propre backend, éditez uniquement `mockApi(...)` dans `mock-api.mtrx` pour appeler `fetch(endpoint, ...)` (ou utilisez directement les routes `api GET/POST` co-localisées en mode SSR/Edge).
