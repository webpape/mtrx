# Google Material 3 Expressive (M3E) for MTRX (`@mtrx/m3-expressive`)

The **`@mtrx/m3-expressive`** library provides **37 native Web Components** inspired by **Google Material 3 Expressive** (OKLCH dynamic color, tactile shape morphing, physics-based spring curves, zero Virtual DOM, zero `innerHTML`, zero external dependencies).

---

## 1-Line Activation in MTRX

```mtrx
use m3e{seed:#6750a4}
```

Run the full demo:

```bash
yarn dev:m3e      # Instant HMR server (http://127.0.0.1:4173/)
yarn build:m3e    # Full standalone PWA build
```

Change the dynamic color on the fly from any MTRX action:

```mtrx
fn theme(hex: str) => setM3Seed(hex)
```

---

## Native Tagless MTRX Syntax (`M3.*` & `[M3.* ...]`)

To cut AI token cost even further (**-35% on the full showcase**), MTRX offers a native tagless syntax that also benefits from automatic tree-shaking:

```mtrx
[M3.card.elevated
  .m3-title-lg"Quick actions"
  M3.btn.filled(toast("OK"))"✦""Confirm"
  M3.split(pub(),toast($ev.detail.value))"⚡""Publish"["Schedule","Draft"]
  M3.prog.wavy($prog)
  M3.slider$prog(0..100)"Progress"
]
[M3.side~side"Inspector" M3.sw.checked"Active" M3.btn.tonal(~side=0)"Close"]
```

---

## Catalog of the 37 M3 Expressive Web Components

| Category | Components (`<m3-*>`) | M3 Expressive Highlights |
| :--- | :--- | :--- |
| **Actions** | `m3-button`, `m3-icon-button`, `m3-button-group`, `m3-split-button`, `m3-fab`, `m3-fab-menu` | 5 variants (`filled`, `tonal`, `elevated`, `outlined`, `text`), sizes `xs`→`xl`, **press corner morphing**, Split Button, Expanding FAB Menu |
| **Loading & Progress** | `m3-loading-indicator`, `m3-progress` | **Morphing geometric loader** (circle ↔ clover ↔ squircle) and **Wavy SVG Progress** (`wavy`) |
| **Navigation** | `m3-top-app-bar`, `m3-nav-bar`, `m3-nav-rail`, `m3-nav-drawer`, `m3-floating-toolbar`, `m3-tabs` | **Floating Toolbar** (`standard` / `vibrant`), animated active pill, responsive Rail |
| **Containers & Overlays** | `m3-card`, `m3-carousel`, `m3-dialog`, `m3-bottom-sheet`, `m3-side-sheet`, `m3-divider` | `elevated`/`filled`/`outlined` cards, scroll-snap Carousel, top-layer `<dialog>` Side Sheet & Bottom Sheet |
| **Input & Selection** | `m3-text-field`, `m3-search-bar`, `m3-switch`, `m3-checkbox`, `m3-radio`, `m3-slider`, `m3-chip`, `m3-select`, `m3-date-picker`, `m3-time-picker` | `outlined`/`filled` floating label, Switch with morphed ✓ icon in thumb, Slider with live value bubble, Chips with morphed checkmark |
| **Lists, Menus & Feedback** | `m3-list`, `m3-list-item`, `m3-menu`, `m3-badge`, `m3-banner`, `m3-tooltip`, `m3-snackbar` | 1–3 line lists, dot/counter Badges, Banner, Tooltip, Snackbar, and popover Menu |

---

## Standalone Usage Outside MTRX (HTML / TS / JS)

```ts
import { initM3Expressive, setM3Seed } from '@mtrx/m3-expressive';

initM3Expressive({ seed: '#be185d' });
setM3Seed('#006a6a');
```
