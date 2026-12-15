# Mobile & SPA Primitives in MTRX

MTRX v2.0 ships native mobile primitives compiled to the latest HTML/CSS standards (`<dialog>`, Top Layer, CSS Scroll Snap, Scroll-Driven Animations, `IntersectionObserver`, `overscroll-behavior`, `env(safe-area-inset-*)`), with zero external dependencies.

## 1. SPA Views (`[V/<route>]`) & Bottom Navigation Bar (`[N]`)

```mtrx
[V/home   .title"Home"    ...]
[V/budget .title"Budget"  ...]
[N >/home"⌂ Home" >/budget"◈ Budget"]
```

- Bidirectional sync with `location.hash` (the native mobile Back button works automatically).
- Automatic `aria-current="page"` and iOS/Android safe areas (`env(safe-area-inset-bottom)`).

## 2. Swipeable Navigation Drawer (`[D~<sig>"<Title>" ...]`)

```mtrx
[H ⚡.icon.ghost~2(1)"☰" L"MTRX Flow"]
[D~2"MTRX Flow"
  >/home"⌂ Home"
  >/settings"⚙ Settings"
]
```

- Compiled to `<dialog class="mtrx-drawer">` with a horizontal `scroll-snap-type: x mandatory` container for smooth swipe-to-dismiss with native inertia.
- Backdrop opacity synced to the gesture via `animation-timeline: scroll()` (+ automatic JS `scroll` fallback on browsers without support).
- Outside click, `Esc` key, and clicking a `>/route` link automatically close the Drawer and sync `~2 = false`.

## 3. Tactile Bottom Sheet (`[B~<sig>"<Title>" ...]`)

```mtrx
[B~3"New transaction"
  ⌨$8:"Description"
  ⌨$9#num:"Amount ($)"
  ⚡.primary(addTx(-1))"Add"
]
```

- Compiled to `<dialog class="mtrx-sheet">` anchored at the bottom of the viewport (`100dvh`).
- Interactive `.mtrx-sheet-handle` drag handle (swipe down > 80px to dismiss), backdrop light-dismiss, `Esc` key, and `overscroll-behavior: contain`.

## 4. Modal Dialog (`[O~<sig>"<Title>" ...]`)

```mtrx
[O~6"Reset?"
  .muted"This action cannot be undone."
  [G.grid2 ⚡~6(0)"Cancel" ⚡.danger(resetDemo())"Confirm"]
]
```

- Uses `<dialog closedby="any">` with automatic outside-click detection fallback (pointerdown + pointerup).

## 5. Built-in Mobile Controls

- **Floating Action Button (FAB)**: `[G ⚡.fab~3(1)"+"]`
- **Switch**: `⏻~7"Notifications"` (or `S~7"..."`)
- **Filter Chips**: `◫$5["All","Food","Tech"]` (or `C$5[...]`)
- **Slider**: `↔$7(300..3000,50)"Limit ($)"` (or `R$7(...)`)
- **Progress Bar**: `▬($11,$7)"Budget used"` (or `P(...)`)
- **Toast / Snackbar**: `[K$14]` + call `toast("Saved!")`

## 6. Width (`@w`) & Height (`@h`) Responsiveness + Reactive Viewport (`$vw`, `$vh`, `$bp`)

MTRX natively handles both screen axes:

```mtrx
// Ultra-dense Media queries & Container queries (Width + Height)
@w>=768{ .mtrx-list { display: grid; grid-template-columns: 1fr 1fr; } }
@h<580{ header.mtrx-h { padding: 6px 12px; } }
@w>=768&h>=600{ .mtrx-app { max-width: 1080px; } }
@c>=500{ .card { padding: 20px; } }

// Real-time logic adaptation on resize / visualViewport
[V/settings
  html{<span class="vp-pill">{$bp.toUpperCase()} • {$vw}×{$vh}px</span>}
  ?($vh < 580){ .muted"Compact height mode (landscape / mobile keyboard)" }
]
```

## 7. Native HTML, CSS & JS + Boilerplate-Free Complex Functions

- **`css{ ... }`**: arbitrary CSS compiled directly into the stylesheet.
- **`html{ ... }`**: full HTML and SVG with reactive interpolations `{expr}`, reactive attributes (`stroke-dashoffset="{ringOff($11,$7)}"`), and events (`@click="..."`), compiled to imperative DOM calls without `innerHTML`.
- **`js{ ... }` & `ts{ ... }`**: full JavaScript or TypeScript with direct access to signals (`$n`, `~n`, `$vw`, `$vh`).
- **`fn` & `afn`**: synchronous functions (auto-batched with `batch()` when mutating 2+ signals) and asynchronous functions (`afn`), with return type inference, `<A>` generics, and built-in stdlib (`sum`, `cnt`, `grp`, `pct`, `rm`, `f$`, `has`, `clamp`).

## Built-in Icons (`ic:<name>`)

Prefixing a label with `ic:<name>` renders the corresponding icon. This works in buttons, logos, text nodes, navigation, and micro-templates:

```mtrx
[H L"ic:wallet MTRX Flow" !.primary~3(1)"ic:plus Add"]
[N >/home"ic:home Home" >/stats"ic:chart Budget"]
```

- The text following the icon remains the accessible name. For an icon-only button, use the `.icon` class: `!.icon(del())"ic:trash Delete"`.
- Only icon names written literally in source are bundled. A runtime-assembled name (`"ic:" + x`) will not be found.

Available names: `home`, `dashboard`, `menu`, `compass`, `layers`, `sidebar`, `search`, `sliders`, `settings`, `plus`, `minus`, `close`, `check`, `arrow`, `up`, `down`, `chevron`, `sync`, `reset`, `download`, `edit`, `copy`, `share`, `send`, `trash`, `chart`, `trend`, `wallet`, `orders`, `briefcase`, `users`, `user`, `userplus`, `note`, `tag`, `mail`, `server`, `bell`, `bolt`, `sparkles`, `heart`, `info`, `lock`, `shield`, `toggle`, `coffee`, `cart`, `cpu`, `plane`.

## Layout Helpers

| Helper | Effect |
| :--- | :--- |
| `[G.split ...]` | Two columns on wide screens, single column on mobile |
| `[G.tiles $items\|*§1]` | List rendered as a responsive card grid |
| `[G.inset ...]` | Single card with hairline-separated rows |

From 768px up, Bottom Sheets open centered. From 1024px up, an app with `[V]` views, `[N]` navigation, and no `[A]` zone renders its navigation in a side rail.
