# Primitives Mobiles & SPA MTRX (v2.0)

Toutes les superpositions mobiles compilent vers l'élément natif HTML `<dialog>` en top-layer, respectant les bonnes pratiques modernes du Web (accessibilité, `Esc`, `overscroll-behavior`, gestes tactiles natifs).

## 1. Vues SPA (`[V/<route> ...]`) & Barre basse (`[N ...]`)

```mtrx
[V/home .title"Accueil" ...]
[V/profile .title"Profil" ...]
[N >/home"⌂ Accueil" >/profile"☺ Profil"]
```

- La première vue `[V/...]` définit la route par défaut.
- La navigation synchronise automatiquement `location.hash` et `aria-current="page"`.
- Fonction globale disponible dans les actions : `nav("/explore")`.

## 2. Navigation Drawer (`[D~<n>"<Titre>" ...]`)

```mtrx
[D~2"Menu"
  >/home"Accueil"
  >/settings"Paramètres"
]
```

- Utilise `<dialog class="mtrx-drawer">` avec `scroll-snap-type: x mandatory` pour un swipe-to-dismiss fluide natif au doigt.
- Fondu du backdrop piloté par `animation-timeline: scroll()` avec fallback JS automatique.
- Tout lien `>/route` à l'intérieur ferme automatiquement le Drawer (`~2 = 0`).

## 3. Bottom Sheet (`[B~<n>"<Titre>" ...]`)

```mtrx
[B~3"Nouvelle dépense"
  ⌨$8:"Description"
  ⌨$9#num:"Montant"
  ⚡.primary(addTx(-1))"Ajouter"
]
```

- Ancré en bas du viewport (`100dvh`) avec `env(safe-area-inset-bottom)`.
- Poignée tactile `.mtrx-sheet-handle` glissable vers le bas (fermeture au-delà de 80 px), clic extérieur et touche `Esc`.

## 4. Modal Dialog (`[O~<n>"<Titre>" ...]`)

```mtrx
[O~6"Confirmer ?"
  .muted"Action irréversible."
  [G.grid2 ⚡~6(0)"Annuler" ⚡.danger(confirmFn())"Supprimer"]
]
```

- Utilise `<dialog closedby="any">` avec fallback pointer-position et confinement du scroll `overscroll-behavior: contain`.

## 5. Toast / Snackbar (`[K$<n>]`)

Déclarer `[K$14]` puis appeler `toast("Opération réussie")` depuis n'importe quelle action `⚡(...)` ou fonction `fn`.
