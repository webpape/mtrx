# Google Material 3 Expressive (M3E) pour MTRX (`@mtrx/m3-expressive`)

La bibliothèque **`@mtrx/m3-expressive`** fournit **37 Web Components natifs** inspirés de **Google Material 3 Expressive** (couleur dynamique OKLCH, shape morphing tactile, courbes à ressorts physiques, zéro Virtual DOM, zéro `innerHTML`, zéro dépendance externe).

---

## Activation en 1 ligne dans MTRX

```mtrx
use m3e{seed:#6750a4}
```

Lancer la démo complète :

```bash
yarn dev:m3e      # Serveur HMR instantané (http://127.0.0.1:4173/)
yarn build:m3e    # Build PWA autonome complet
```

Changer la couleur dynamique à la volée depuis n'importe quelle action MTRX :

```mtrx
fn theme(hex: str) => setM3Seed(hex)
```

---

## Syntaxe native MTRX sans balises fermantes (`M3.*` & `[M3.* ...]`)

Pour diviser encore le coût en tokens IA (**-35 % sur la vitrine complète**), MTRX offre une syntaxe native sans balises fermantes qui bénéficie aussi du tree-shaking automatique :

```mtrx
[M3.card.elevated
  .m3-title-lg"Actions rapides"
  M3.btn.filled(toast("OK"))"✦""Valider"
  M3.split(pub(),toast($ev.detail.value))"⚡""Publier"["Planifier","Brouillon"]
  M3.prog.wavy($prog)
  M3.slider$prog(0..100)"Progression"
]
[M3.side~side"Inspecteur" M3.sw.checked"Actif" M3.btn.tonal(~side=0)"Fermer"]
```

---

## Catalogue des 37 composants Web M3 Expressive

| Catégorie | Composants (`<m3-*>`) | Particularités M3 Expressive |
| :--- | :--- | :--- |
| **Actions** | `m3-button`, `m3-icon-button`, `m3-button-group`, `m3-split-button`, `m3-fab`, `m3-fab-menu` | 5 variantes (`filled`, `tonal`, `elevated`, `outlined`, `text`), tailles `xs`→`xl`, **morphing de coins sur pression**, Split Button, Expanding FAB Menu |
| **Chargement & Progrès** | `m3-loading-indicator`, `m3-progress` | **Loader géométrique morphant** (cercle ↔ trèfle ↔ squircle) et **Wavy Progress SVG** (`wavy`) |
| **Navigation** | `m3-top-app-bar`, `m3-nav-bar`, `m3-nav-rail`, `m3-nav-drawer`, `m3-floating-toolbar`, `m3-tabs` | **Floating Toolbar** (`standard` / `vibrant`), pill actif animé, Rail responsive |
| **Conteneurs & Overlays** | `m3-card`, `m3-carousel`, `m3-dialog`, `m3-bottom-sheet`, `m3-side-sheet`, `m3-divider` | Cartes `elevated`/`filled`/`outlined`, Carousel scroll-snap, Side Sheet & Bottom Sheet `<dialog>` top-layer |
| **Saisie & Sélection** | `m3-text-field`, `m3-search-bar`, `m3-switch`, `m3-checkbox`, `m3-radio`, `m3-slider`, `m3-chip`, `m3-select`, `m3-date-picker`, `m3-time-picker` | Label flottant `outlined`/`filled`, Switch avec icône ✓ morphée dans le pouce, Slider avec bulle live, Chips avec coche morphée |
| **Listes, Menus & Feedback** | `m3-list`, `m3-list-item`, `m3-menu`, `m3-badge`, `m3-banner`, `m3-tooltip`, `m3-snackbar` | Listes 1-3 lignes, Badges dot/compteur, Banner, Tooltip, Snackbar et Menu popover |

---

## Utilisation autonome hors MTRX (HTML / TS / JS)

```ts
import { initM3Expressive, setM3Seed } from '@mtrx/m3-expressive';

initM3Expressive({ seed: '#be185d' });
setM3Seed('#006a6a');
```
