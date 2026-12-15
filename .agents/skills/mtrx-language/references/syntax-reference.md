# Référence Syntaxique MTRX (v1.0 Unicode & v2.0 ASCII-Floor)

## Table de correspondance des opérateurs

| Fonction | Syntaxe v1.0 (Unicode) | Alias v2.0 (Plancher ASCII) | Code généré |
| :--- | :--- | :--- | :--- |
| Thème CSS indexé | `@1{bg:#090d16,...}` | `@1{bg:#090d16,...}` | `:root[data-theme="1"]{--bg:...}` |
| Logo | `L"PULSE"` | `L"PULSE"` | `<strong class="mtrx-logo">` |
| Texte statique | `"v2.0"` ou `.muted"Info"` | identique | `<span>` (`textContent`) |
| Texte réactif | `=$0` ou `=.kpi(fmt($10))` | identique | `<span>` mis à jour par `eff()` |
| Saisie bidirectionnelle | `⌨$0:"Rechercher..."` | `I$0:"Rechercher..."` | `<input>` (types `#num`, `#search`, `#date`, `#email`, `#pass`) |
| Bascule de thème | `⚡~1↗:root"◑"` | `!~1->:root"◑"` | `<button>` sync `dataset.theme` + `color-scheme` |
| Bouton d'action | `⚡.primary(fn())"OK"` / `⚡~2(1)"☰"` | `!.primary(fn())"OK"` / `!~2(1)"☰"` | `<button class="mtrx-btn ...">` |
| Lien de route SPA | `>/home"Accueil"` | `>/home"Accueil"` | `<button class="mtrx-nav-btn">` + `aria-current="page"` |
| Interrupteur (Switch) | `⏻~7"Notifications"` | `S~7"Notifications"` | `<label class="mtrx-switch"><input role="switch">` |
| Puces / Segments | `◫$5["Tous","Food"]` | `C$5["Tous","Food"]` | `<div role="group">` + `aria-pressed` |
| Curseur (Slider) | `↔$7(300..3000,50)"Budget"` | `R$7(300..3000,50)"Budget"` | `<input type="range">` + valeur réactive |
| Barre de progression | `▬($11,$7)"Utilisé"` | `P($11,$7)"Utilisé"` | Barre dynamique (`.over` si > 100%) |
| Bloc conditionnel | `?(expr){ ... }` | `?(expr){ ... }` | Affichage réactif |
| Debounce (d × 100ms) | `⏱3` | `^3` | `setTimeout(..., 300)` |
| Fetch + AbortController | `⇢0` | `>>0` | `fetch` + `AbortController` dédié |
| Filtre synchrone | `ƒ(it.amt<0)` | `f(it.amt<0)` | `.filter((it) => ...)` |
| Aiguillage async | `?⏳◌3⚠↻✓*§` | `?L3E*#` | 3 squelettes, erreur + bouton reprise, liste |
| Micro-template DOM | `§1:{article.card>h3:.title}` | `#1:{article.card>h3:.title}` | Impératif `createElement` + `textContent` |
| CSS natif | `css{ .box{display:grid} }` | identique | Feuille CSS compilée |
| Responsive largeur/hauteur | `@w>=768{...}` / `@h<580{...}` / `@w>=768&h>=600{...}` / `@c>=500{...}` | identique | `@media` / `@container` générés |
| Signaux viewport réactifs | `$vw`, `$vh`, `$bp` | identique | Largeur, hauteur et breakpoint live |
| HTML & SVG réactifs natifs | `html{ <div data-w="{$vw}"><svg>...</svg><button @click="fn()">OK</button></div> }` | identique | `createElement` / `createElementNS` (0 `innerHTML`) |
| JS / TS natifs | `js{ ... }` / `ts{ ... }` | identique | Code embarqué avec accès `$n`/`~n` |
| Fonctions sync & async | `fn f(x:num)=>...` / `afn load(){ await ... }` | identique | Auto-batché (`batch()`) dès 2 mutations |
| Icône intégrée | `⚡(add())"ic:plus Ajouter"` | `!(add())"ic:plus Ajouter"` | `<svg>` + texte (liste : `docs/MOBILE_COMPONENTS.md`) |
| Helpers stdlib intégrés | `sum`, `cnt`, `grp`, `pct`, `rm`, `f$`, `m$`, `has`, `clamp`, `batch`, `toast`, `nav` | identique | Micro-stdlib (~280 octets) typée TS |

Montants : `f$(n)` affiche le signe (`+3 850,00 $`), `m$(n, "€")` ne l'ajoute pas et accepte une devise. Les deux suivent la langue de la page (`<html lang>`).

## Listes et tableaux

| Écriture | Effet |
| :--- | :--- |
| `$x\|*{article.card>h3:.nom}:"Vide"` | template en place, avec état vide |
| `(["a","b"])\|*{b:.(it)}` | toute expression comme source (parenthèses obligatoires) |
| `\|s(it.date,1)` `\|p(10)` | tri (1 = décroissant), pagination |
| `\|*T[classe]@(clic){"Titre".num:.champ,…}` | tableau triable ; cartes sous 640 px |
| `?(a){…}:?(b){…}:{…}` | conditions enchaînées |

## Syntaxe Emmet des micro-templates

- Enfant : `>` (`article.card>h3:.title`)
- Frère : `+` (`h4:.title+small:.date`)
- Groupement : `(...)` (`(div>h4:.title+small:.sub)+span:.amt`)
- Propriété sécurisée : `:.prop` -> `el.textContent = it?.prop`
- Expression sécurisée : `:.(fmt(it.amt))` -> `el.textContent = fmt(it.amt)`
- Classe dynamique : `[it.amt>0?"pos":"neg"]`
- Variable CSS dynamique : `["--h:"+it.pct+"%"]` -> `style.setProperty("--h", ...)`
- Bloc avec enfants suivi d'un frère : l'entourer de parenthèses, `(div.who>span:.name)+span:.amt`. Sans elles, le frère devient un enfant de `div.who`.
- Action au clic : `@(openTx(it))`
- Remonter d'un niveau : `^` ; attribut : `[src=it.url]` ; texte mêlé : `:"{.qte} × {.nom}"`
- Propriété CSS : `["width:"+it.pct+"%"]`, sans espace dans la valeur
