# MTRX Mobile & SPA Primitives (v2.0)

All mobile overlays compile to the native HTML `<dialog>` top-layer element, following modern web best practices (accessibility, `Esc`, `overscroll-behavior`, native touch gestures).

## 1. SPA Views (`[V/<route> ...]`) & Bottom Bar (`[N ...]`)

```mtrx
[V/home .title"Home" ...]
[V/profile .title"Profile" ...]
[N >/home"⌂ Home" >/profile"☺ Profile"]
```

- The first `[V/...]` view defines the default route.
- Navigation automatically syncs `location.hash` and `aria-current="page"`.
- Global helper available in actions: `nav("/explore")`.

## 2. Navigation Drawer (`[D~<n>"<Title>" ...]`)

```mtrx
[D~2"Menu"
  >/home"Home"
  >/settings"Settings"
]
```

- Uses `<dialog class="mtrx-drawer">` with `scroll-snap-type: x mandatory` for smooth native swipe-to-dismiss.
- Backdrop fade driven by `animation-timeline: scroll()` with automatic JS fallback.
- Any `>/route` link inside automatically closes the Drawer (`~2 = 0`).

## 3. Bottom Sheet (`[B~<n>"<Title>" ...]`)

```mtrx
[B~3"New expense"
  ⌨$8:"Description"
  ⌨$9#num:"Amount"
  ⚡.primary(addTx(-1))"Add"
]
```

- Anchored at the bottom of the viewport (`100dvh`) with `env(safe-area-inset-bottom)`.
- Tactile `.mtrx-sheet-handle` drag handle (swipe down > 80px to dismiss), outside click, and `Esc` key.

## 4. Modal Dialog (`[O~<n>"<Title>" ...]`)

```mtrx
[O~6"Confirm?"
  .muted"This action cannot be undone."
  [G.grid2 ⚡~6(0)"Cancel" ⚡.danger(confirmFn())"Delete"]
]
```

- Uses `<dialog closedby="any">` with pointer-position fallback and `overscroll-behavior: contain` scroll containment.

## 5. Toast / Snackbar (`[K$<n>]`)

Declare `[K$14]` then call `toast("Operation succeeded")` from any `⚡(...)` action or `fn` function.
