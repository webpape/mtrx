# Automatic Migration: Vue 3 (TS) & React (TSX) → MTRX

The `@mtrx/converter` package automatically converts **Vue 3 (`<script setup lang="ts">`)** and **React (`TSX/JSX` + CSS)** components into dense, strictly typed **MTRX** code, verified at compile time and ready to build as a **Virtual DOM-free SPA or PWA**.

---

## CLI Commands

```bash
# Convert a Vue 3 + TypeScript component
yarn convert:vue examples/vue3-demo/TaskApp.vue

# Convert a React + TypeScript component (+ automatically imported CSS)
yarn convert:react examples/react-demo/TaskApp.tsx

# Convert AND compile directly into a standalone PWA or SPA
yarn convert examples/vue3-demo/TaskApp.vue -o out/app.mtrx --build --mode pwa
yarn convert examples/react-demo/TaskApp.tsx -o out/app.mtrx --build --mode spa
```

---

## Mappings

| Vue 3 (TS) | React (TSX) | Generated MTRX |
| :--- | :--- | :--- |
| `interface` / `type` | same | `T Name{…}`, `T Name="a"\|"b"` |
| `ref` / `reactive` | `useState` | `$name=…` or `~name=0\|1`, original name preserved |
| initial array of objects | same | rows `Type[[1,"A",true],…]` |
| `computed` | `useMemo`, derived value at render | `=$name=(…)` |
| `watch` / `watchEffect` / `onMounted` | `useEffect` | `ts{ eff(…) }`, or once on mount |
| `localStorage` save in an effect | same | `$x@local("key")` |
| `.map(t => t.id===id ? {...t,…} : t)` · `.filter(t => t.id!==id)` | same | `up(list,id,…)` · `rm(list,id)` |
| `.filter(…).length` · `.reduce((a,x)=>a+…,0)` · `includes` search | same | `cnt` · `sum` · `has` |
| `v-if` / `v-else-if` / `v-else` / `v-show` | `&&`, ternaries | `?(a){…}:?(b){…}:{…}` |
| `v-for` and its empty-list message | `.map` | `source\|*{emmet}:"empty"` |
| `<table>` with `v-for` / `.map` | same | `source\|*T{"Title":.field}` (sortable) |
| `v-model` | `value` + `onChange` | `I$x:"…"`, `S~x"…"` |
| button group setting a filter | same | `C$x["value":"Label"]` |
| `@submit.prevent` | `onSubmit` | button action, and on Enter in inputs `I$x:"…"@(…)` |
| theme toggle button and its effect | same | `!~isDark->:root"◑"` |
| markup with no short equivalent | same | `html{…}` (zero `innerHTML`) |
| `<style>` | `import './App.css'` | `@1{…}` `@0{…}` `css{…}` `@w` `@h` |

## What Remains Manual

The converter **prints a warning** for every construct it does not migrate automatically:

- child components, `props`, `emit`, `useContext`, `useReducer`, and custom hooks (only the main component is converted);
- in-place object mutations (`t.ok = true` on a list item): write `$l=up($l,id,{ok:true})`;
- nested lists, and events other than click on list items;
- element `ref`, `v-html`, `dangerouslySetInnerHTML`, `{...props}` spread attributes;
- cleanup function returned from `useEffect`.

## Measurements on Included Demos (`o200k`)

| Source | Before | MTRX | Diff |
| :--- | ---: | ---: | ---: |
| `examples/vue3-demo/TaskApp.vue` | 1,235 | 628 | **−49%** |
| `examples/react-demo/TaskApp.tsx` (excluding its CSS) | 1,056 | 626 | **−41%** |

The MTRX file also includes the styles, whereas the React measurement leaves out `App.css`.

The tests (`packages/converter/tests/converter.test.ts`) execute the output in a DOM: both demos pass the same assertions, and two fuller components (`tests/fixtures/`) cover forms, tables, chained conditions, persistence, and search.
