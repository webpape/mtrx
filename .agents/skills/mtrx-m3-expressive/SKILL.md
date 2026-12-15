---
name: mtrx-m3-expressive
description: >-
  Guide expert pour concevoir des interfaces Google Material 3 Expressive (M3E) en MTRX avec les 37 Web Components natifs de @mtrx/m3-expressive (use m3e, couleur dynamique OKLCH setM3Seed, shape morphing, wavy progress, loading indicator, split button, fab menu, floating toolbar, side sheet, bottom sheet, carousel, pickers).
  À activer dès que l'utilisateur demande une interface Material 3, Material 3 Expressive, M3E, des composants Google Material en MTRX ou un changement de palette dynamique.
---

# MTRX + Google Material 3 Expressive (`use m3e`)

Runbook pour activer et assembler des interfaces riches Material 3 Expressive en un minimum de tokens IA.

---

## 1. Activer la bibliothèque en 1 ligne

Ajouter en tête du fichier `.mtrx` :

```mtrx
use m3e{seed:#6750a4}
```

Le compilateur injecte automatiquement les jetons dynamiques OKLCH (clair + sombre `@1`), les courbes à ressorts (`--md-spring-fast`, `--md-spring-default`), le CSS des composants et l'enregistrement des 37 custom elements `<m3-*>`.

---

## 2. Syntaxe native MTRX sans balises fermantes (Recommandée pour l'IA — -35 % de tokens !)

Au lieu d'écrire `html{<m3-button variant="filled" label="OK" @click="go()"></m3-button>}`, utiliser directement la syntaxe native `M3.*` / `[M3.* ...]` (tree-shaken automatiquement) :

1. **Couleur dynamique live** : `setM3Seed("#be185d")`.
2. **Conteneurs M3E (sans balise fermante)** :
   - `[M3.card.elevated ...]` / `[M3.card.filled ...]` / `[M3.card.outlined ...]` / `[M3.card.hero ...]`
   - `[M3.carousel ...]`, `[M3.list ...]`, `[M3.toolbar.vibrant ...]`, `[M3.group(onSelect) ...]`, `[M3.side~side"Titre" ...]`
3. **Actions & progression** :
   - `M3.btn.filled(go())"Label"` (variantes `.tonal`, `.elevated`, `.outlined`, `.text`, tailles `.xs`..`.xl`)
   - `M3.ibtn.tonal.toggle.selected(onToggle)"♥""Favori"`
   - `M3.split(onAct,onSel)"⚡""Publier"["Planifier","Brouillon"]`
   - `M3.fab.primary(~sheet=1)"+""Bottom Sheet"`, `M3.fabm(onSel)"✦"["Item 1","Item 2"]`
   - `M3.load`, `M3.prog.wavy($prog)`, `M3.prog($prog)`, `M3.slider$prog(0..100)"Progression"`
4. **Champs, sélections, listes & feedback** :
   - `M3.tf.outlined$name"Label""Support"`, `M3.search$q"Rechercher..."`
   - `M3.sw~flag"Label"`, `M3.cb.checked"Label"`, `M3.radio.checked("grp","val")"Label"`, `M3.chip.selected"Tag"`
   - `M3.sel(onChange)["A","B"]"Label"`, `M3.date$dt"Date"`, `M3.time$tm"Heure"`, `M3.tabs$tab["Tab 1","Tab 2"]`
   - `M3.li("✦","Titre","Sous-titre","Fin")`, `M3.badge"99+"`, `M3.badge.dot`, `M3.banner(expr,onAct)"Action"`, `M3.menu(onSel)"Plus ▾"["A","B"]`, `M3.div`

*(La syntaxe `html{<m3-*>...</m3-*>}` reste 100 % compatible si un contrôle HTML fin est nécessaire.)*

---

## 3. Vérification déterministe

```bash
yarn mtrx:check --entry <fichier.mtrx>
yarn test
yarn dev:m3e
```

Référence complète : [docs/M3_EXPRESSIVE.md](../../../docs/M3_EXPRESSIVE.md) et démo [examples/m3e-showcase/app.mtrx](../../../examples/m3e-showcase/app.mtrx).
