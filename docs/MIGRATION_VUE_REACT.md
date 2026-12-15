# Migration Automatique Vue 3 (TS) & React (TSX) → MTRX

Le package `@mtrx/converter` convertit automatiquement des composants **Vue 3 (`<script setup lang="ts">`)** et **React (`TSX/JSX` + CSS)** vers du code **MTRX** dense, strictement typé, vérifié à la compilation et prêt à être buildé en **SPA ou PWA sans Virtual DOM**.

---

## Commandes CLI

```bash
# Convertir un composant Vue 3 + TypeScript
yarn convert:vue examples/vue3-demo/TaskApp.vue

# Convertir un composant React + TypeScript (+ CSS importé automatiquement)
yarn convert:react examples/react-demo/TaskApp.tsx

# Convertir ET compiler directement en PWA ou SPA autonome
yarn convert examples/vue3-demo/TaskApp.vue -o out/app.mtrx --build --mode pwa
yarn convert examples/react-demo/TaskApp.tsx -o out/app.mtrx --build --mode spa
```

---

## Correspondances

| Vue 3 (TS) | React (TSX) | MTRX produit |
| :--- | :--- | :--- |
| `interface` / `type` | idem | `T Nom{…}`, `T Nom="a"\|"b"` |
| `ref` / `reactive` | `useState` | `$nom=…` ou `~nom=0\|1`, le nom d'origine est gardé |
| tableau d'objets initial | idem | lignes `Type[[1,"A",true],…]` |
| `computed` | `useMemo`, valeur calculée au rendu | `=$nom=(…)` |
| `watch` / `watchEffect` / `onMounted` | `useEffect` | `ts{ eff(…) }`, ou une fois au montage |
| sauvegarde `localStorage` dans un effet | idem | `$x@local("clé")` |
| `.map(t => t.id===id ? {...t,…} : t)` · `.filter(t => t.id!==id)` | idem | `up(liste,id,…)` · `rm(liste,id)` |
| `.filter(…).length` · `.reduce((a,x)=>a+…,0)` · recherche par `includes` | idem | `cnt` · `sum` · `has` |
| `v-if` / `v-else-if` / `v-else` / `v-show` | `&&`, ternaires | `?(a){…}:?(b){…}:{…}` |
| `v-for` et son message de liste vide | `.map` | `source\|*{emmet}:"vide"` |
| `<table>` avec `v-for` / `.map` | idem | `source\|*T{"Titre":.champ}` (triable) |
| `v-model` | `value` + `onChange` | `I$x:"…"`, `S~x"…"` |
| groupe de boutons qui règlent un filtre | idem | `C$x["valeur":"Libellé"]` |
| `@submit.prevent` | `onSubmit` | action du bouton, et sur Entrée dans les champs `I$x:"…"@(…)` |
| bouton de thème et son effet | idem | `!~isDark->:root"◑"` |
| balisage sans équivalent court | idem | `html{…}` (aucun `innerHTML`) |
| `<style>` | `import './App.css'` | `@1{…}` `@0{…}` `css{…}` `@w` `@h` |

## Ce qui reste à reprendre à la main

Le convertisseur **affiche un avertissement** pour chaque élément qu'il ne reprend pas :

- composants enfants, `props`, `emit`, `useContext`, `useReducer` et hooks personnels (seul le composant principal est converti) ;
- objets modifiés sur place (`t.ok = true` sur un élément de liste) : écrire `$l=up($l,id,{ok:true})` ;
- listes dans une liste dont les éléments ont leurs propres événements particuliers ;
- `ref` vers un élément, `v-html`, `dangerouslySetInnerHTML`, attributs `{...props}` ;
- fonction de nettoyage d'un `useEffect`.

## Mesures sur les démos incluses (`o200k`)

| Source | Avant | MTRX | Écart |
| :--- | ---: | ---: | ---: |
| `examples/vue3-demo/TaskApp.vue` | 1 235 | 628 | **−49 %** |
| `examples/react-demo/TaskApp.tsx` (sans compter son CSS) | 1 056 | 626 | **−41 %** |

Le fichier MTRX contient aussi le style, alors que la mesure React laisse de côté `App.css`.

Les tests (`packages/converter/tests/converter.test.ts`) exécutent le résultat dans un DOM : les deux démos passent les mêmes assertions, et deux composants plus complets (`tests/fixtures/`) couvrent formulaires, tableaux, conditions enchaînées, sauvegarde et recherche.
