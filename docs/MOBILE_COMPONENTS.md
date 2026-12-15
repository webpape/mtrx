# Primitives Mobiles & SPA MTRX

MTRX v2.0 embarque des primitives mobiles natives compilées vers les standards HTML/CSS les plus récents (`<dialog>`, Top Layer, CSS Scroll Snap, Scroll-Driven Animations, `IntersectionObserver`, `overscroll-behavior`, `env(safe-area-inset-*)`), sans aucune dépendance externe.

## 1. Vues SPA (`[V/<route>]`) & Barre de navigation basse (`[N]`)

```mtrx
[V/home   .title"Accueil"  ...]
[V/budget .title"Budget"   ...]
[N >/home"⌂ Accueil" >/budget"◈ Budget"]
```

- Synchronisation bidirectionnelle avec `location.hash` (le bouton Retour natif mobile fonctionne automatiquement).
- Gestion automatique de `aria-current="page"` et des zones sûres iOS/Android (`env(safe-area-inset-bottom)`).

## 2. Navigation Drawer glissable (`[D~<sig>"<Titre>" ...]`)

```mtrx
[H ⚡.icon.ghost~2(1)"☰" L"MTRX Flow"]
[D~2"MTRX Flow"
  >/home"⌂ Accueil"
  >/settings"⚙ Paramètres"
]
```

- Compilé en `<dialog class="mtrx-drawer">` avec conteneur horizontal `scroll-snap-type: x mandatory` pour une fermeture au doigt (swipe-to-dismiss) fluide avec inertie native.
- Opacité du backdrop synchronisée au geste via `animation-timeline: scroll()` (+ fallback JS `scroll` automatique sur les navigateurs sans support).
- Clic extérieur, touche `Esc` et clic sur un lien `>/route` ferment automatiquement le Drawer et synchronisent `~2 = false`.

## 3. Bottom Sheet tactile (`[B~<sig>"<Titre>" ...]`)

```mtrx
[B~3"Nouvelle opération"
  ⌨$8:"Description"
  ⌨$9#num:"Montant ($)"
  ⚡.primary(addTx(-1))"Ajouter"
]
```

- Compilé en `<dialog class="mtrx-sheet">` ancré en bas du viewport (`100dvh`).
- Poignée `.mtrx-sheet-handle` interactive (glisser vers le bas > 80 px pour fermer), light-dismiss sur le backdrop, touche `Esc` et `overscroll-behavior: contain`.

## 4. Modal Dialog (`[O~<sig>"<Titre>" ...]`)

```mtrx
[O~6"Réinitialiser ?"
  .muted"Action irréversible."
  [G.grid2 ⚡~6(0)"Annuler" ⚡.danger(resetDemo())"Confirmer"]
]
```

- Utilise `<dialog closedby="any">` avec fallback automatique de détection de clic extérieur (pointerdown + pointerup).

## 5. Contrôles mobiles intégrés

- **Floating Action Button (FAB)** : `[G ⚡.fab~3(1)"+"]`
- **Interrupteur (Switch)** : `⏻~7"Notifications"` (ou `S~7"..."`)
- **Puces de filtre (Chips)** : `◫$5["Tous","Food","Tech"]` (ou `C$5[...]`)
- **Curseur (Slider)** : `↔$7(300..3000,50)"Plafond ($)"` (ou `R$7(...)`)
- **Barre de progression** : `▬($11,$7)"Budget utilisé"` (ou `P(...)`)
- **Toast / Snackbar** : `[K$14]` + appel `toast("Enregistré !")`

## 6. Responsiveness Largeur (`@w`) & Hauteur (`@h`) + Viewport Réactif (`$vw`, `$vh`, `$bp`)

MTRX gère nativement les deux axes d'écran :

```mtrx
// Media queries & Container queries ultra-denses (Largeur + Hauteur)
@w>=768{ .mtrx-list { display: grid; grid-template-columns: 1fr 1fr; } }
@h<580{ header.mtrx-h { padding: 6px 12px; } }
@w>=768&h>=600{ .mtrx-app { max-width: 1080px; } }
@c>=500{ .card { padding: 20px; } }

// Adaptation logique temps réel sur resize / visualViewport
[V/settings
  html{<span class="vp-pill">{$bp.toUpperCase()} • {$vw}×{$vh}px</span>}
  ?($vh < 580){ .muted"Mode hauteur compacte (paysage / clavier mobile)" }
]
```

## 7. HTML, CSS & JS Natifs + Fonctions Complexes sans Flafla

- **`css{ ... }`** : CSS arbitraire compilé directement dans la feuille de style.
- **`html{ ... }`** : HTML et SVG complets avec interpolations réactives `{expr}`, attributs réactifs (`stroke-dashoffset="{ringOff($11,$7)}"`) et événements (`@click="..."`), compilés en appels DOM impératifs sans `innerHTML`.
- **`js{ ... }` & `ts{ ... }`** : JavaScript ou TypeScript complet avec accès direct aux signaux (`$n`, `~n`, `$vw`, `$vh`).
- **`fn` & `afn`** : fonctions synchrones (auto-batchées par `batch()` dès 2 mutations de signaux) et asynchrones (`afn`), avec inférence de retour, génériques `<A>` et stdlib intégrée (`sum`, `cnt`, `grp`, `pct`, `rm`, `f$`, `has`, `clamp`).

- **Floating Action Button (FAB)** : `[G ⚡.fab~3(1)"+"]`
- **Interrupteur (Switch)** : `⏻~7"Notifications"` (ou `S~7"..."`)
- **Puces de filtre (Chips)** : `◫$5["Tous","Food","Tech"]` (ou `C$5[...]`)
- **Curseur (Slider)** : `↔$7(300..3000,50)"Plafond ($)"` (ou `R$7(...)`)
- **Barre de progression** : `▬($11,$7)"Budget utilisé"` (ou `P(...)`)
- **Toast / Snackbar** : `[K$14]` + appel `toast("Enregistré !")`

## Icônes intégrées (`ic:<nom>`)

Préfixer un libellé par `ic:<nom>` affiche l'icône correspondante. Cela marche dans les boutons, le logo, les textes, la navigation et les micro-templates :

```mtrx
[H L"ic:wallet MTRX Flow" !.primary~3(1)"ic:plus Ajouter"]
[N >/home"ic:home Accueil" >/stats"ic:chart Budget"]
```

- Le texte qui suit l'icône reste le nom accessible. Pour un bouton sans texte visible, utiliser la classe `.icon` : `!.icon(del())"ic:trash Supprimer"`.
- Seules les icônes écrites en toutes lettres dans la source sont livrées. Un nom assemblé à l'exécution (`"ic:" + x`) ne sera donc pas trouvé.

Noms disponibles : `home`, `dashboard`, `menu`, `compass`, `layers`, `sidebar`, `search`, `sliders`, `settings`, `plus`, `minus`, `close`, `check`, `arrow`, `up`, `down`, `chevron`, `sync`, `reset`, `download`, `edit`, `copy`, `share`, `send`, `trash`, `chart`, `trend`, `wallet`, `orders`, `briefcase`, `users`, `user`, `userplus`, `note`, `tag`, `mail`, `server`, `bell`, `bolt`, `sparkles`, `heart`, `info`, `lock`, `shield`, `toggle`, `coffee`, `cart`, `cpu`, `plane`.

## Mise en page

| Helper | Effet |
| :--- | :--- |
| `[G.split ...]` | Deux colonnes sur grand écran, une seule sur mobile |
| `[G.tiles $items\|*§1]` | Liste affichée en grille de cartes qui s'adapte à la largeur |
| `[G.inset ...]` | Une seule carte, avec des lignes séparées par un filet |

À partir de 768 px, les Bottom Sheets s'ouvrent au centre. À partir de 1024 px, une app avec des vues `[V]`, une navigation `[N]` et sans zone `[A]` affiche sa navigation dans un rail latéral.
