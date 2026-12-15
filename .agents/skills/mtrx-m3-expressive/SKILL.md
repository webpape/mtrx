---
name: mtrx-m3-expressive
description: >-
  Expert guide for designing Google Material 3 Expressive (M3E) interfaces in MTRX with the 37 native Web Components of @mtrx/m3-expressive (use m3e, OKLCH dynamic color setM3Seed, shape morphing, wavy progress, loading indicator, split button, fab menu, floating toolbar, side sheet, bottom sheet, carousel, pickers).
  Activate whenever the user requests a Material 3, Material 3 Expressive, or M3E interface, Google Material components in MTRX, or dynamic palette switching.
---

# MTRX + Google Material 3 Expressive (`use m3e`)

Runbook for enabling and assembling rich Material 3 Expressive interfaces in minimal AI tokens.

---

## 1. Enable the Library in 1 Line

Add at the top of the `.mtrx` file:

```mtrx
use m3e{seed:#6750a4}
```

The compiler automatically injects OKLCH dynamic tokens (light + dark `@1`), spring curves (`--md-spring-fast`, `--md-spring-default`), component CSS, and registration of the 37 `<m3-*>` custom elements.

---

## 2. Native Tagless MTRX Syntax (Recommended for AI — -35% tokens!)

Instead of writing `html{<m3-button variant="filled" label="OK" @click="go()"></m3-button>}`, use the native `M3.*` / `[M3.* ...]` syntax directly (automatically tree-shaken):

1. **Live dynamic color**: `setM3Seed("#be185d")`.
2. **M3E containers (no closing tags)**:
   - `[M3.card.elevated ...]` / `[M3.card.filled ...]` / `[M3.card.outlined ...]` / `[M3.card.hero ...]`
   - `[M3.carousel ...]`, `[M3.list ...]`, `[M3.toolbar.vibrant ...]`, `[M3.group(onSelect) ...]`, `[M3.side~side"Title" ...]`
3. **Actions & progress**:
   - `M3.btn.filled(go())"Label"` (variants `.tonal`, `.elevated`, `.outlined`, `.text`, sizes `.xs`..`.xl`)
   - `M3.ibtn.tonal.toggle.selected(onToggle)"♥""Favorite"`
   - `M3.split(onAct,onSel)"⚡""Publish"["Schedule","Draft"]`
   - `M3.fab.primary(~sheet=1)"+""Bottom Sheet"`, `M3.fabm(onSel)"✦"["Item 1","Item 2"]`
   - `M3.load`, `M3.prog.wavy($prog)`, `M3.prog($prog)`, `M3.slider$prog(0..100)"Progress"`
4. **Inputs, selections, lists & feedback**:
   - `M3.tf.outlined$name"Label""Supporting"`, `M3.search$q"Search..."`
   - `M3.sw~flag"Label"`, `M3.cb.checked"Label"`, `M3.radio.checked("grp","val")"Label"`, `M3.chip.selected"Tag"`
   - `M3.sel(onChange)["A","B"]"Label"`, `M3.date$dt"Date"`, `M3.time$tm"Time"`, `M3.tabs$tab["Tab 1","Tab 2"]`
   - `M3.li("✦","Title","Subtitle","Trailing")`, `M3.badge"99+"`, `M3.badge.dot`, `M3.banner(expr,onAct)"Action"`, `M3.menu(onSel)"More ▾"["A","B"]`, `M3.div`

*(The `html{<m3-*>...</m3-*>}` syntax remains 100% compatible if fine-grained HTML control is needed.)*

---

## 3. Deterministic Verification

```bash
yarn mtrx:check --entry <file.mtrx>
yarn test
yarn dev:m3e
```

Full reference: [docs/M3_EXPRESSIVE.md](../../../docs/M3_EXPRESSIVE.md) and demo [examples/m3e-showcase/app.mtrx](../../../examples/m3e-showcase/app.mtrx).
