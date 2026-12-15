# MTRX — Spécification Technique Complète (v1.0 + v2.0)

## 1. Philosophie

Les langages web classiques consacrent 60 à 85% de leurs jetons BPE à la syntaxe cérémonielle (imports, balises fermantes, hooks verbeux, wrappers CSS, gestion manuelle de `AbortController`, états de chargement, accessibilité des modales).
**MTRX** compresse chaque intention d'interface en un flux déclaratif univoque qui compile en **4 passes déterministes** :

1. **Analyse lexicale (`lexer.ts`)** : gère les glyphes Unicode multi-octets (avec sélecteurs de variation `U+FE0F`) et leurs alias ASCII à 1 token, avec suivi précis ligne/colonne.
2. **Analyse syntaxique (`parser.ts`)** : descente récursive validant la grammaire EBNF et vérifiant l'existence de tous les endpoints et templates référencés.
3. **Résolution & Typage TypeScript (`typechecker.ts`)** : déduplication des signaux (`$n`, `~n`), inférence des dépendances et vérification statique TypeScript stricte.
4. **Génération de code (`codegen.ts`)** : émission HTML/CSS/JS autonome sans Virtual DOM, appuyée sur un micro-noyau réactif (`sig`/`eff`, ~350 octets) et une protection XSS native (`createElement` + `textContent`).

---

## 2. Grammaire Formelle Étendue (EBNF v2.0)

```ebnf
Program       = { ThemeDecl | CssBlock | ResponsiveCss | TypeDecl
                | SignalInit | ComputedDecl | FnDecl | ScriptBlock
                | LayoutZone | ResourceDecl } ;

ThemeDecl     = "@" Digit "{" PropList "}" ;
CssBlock      = "css" "{" RawCss "}" ;
ResponsiveCss = "@" RespCond { "&" RespCond } "{" RawCss "}" ;
RespCond      = ( "w" | "h" | "c" ) ( "<=" | ">=" | "<" | ">" | "=" ) Number [ Unit ] ;
TypeDecl      = "T" Ident [ "<" TypeParams ">" ] ( "{" TypeBody "}" | "=" TypeExpr ) ;
SignalInit    = SignalRef [ ":" TypeExpr | "<" TypeExpr ">" ] "=" InitExpr [ ";" ] ;
ComputedDecl  = "=" SignalRef [ ":" TypeExpr ] "=" "(" Expr ")" ;
FnDecl        = ( "fn" | "afn" ) Ident [ "<" TypeParams ">" ] "(" ParamList ")" [ ":" TypeExpr ] ( "=>" Expr | "{" Stmt* "}" ) ;
ScriptBlock   = ( "ts" | "js" ) "{" RawCode "}" ;
HtmlBlock     = "html" "{" ReactiveHtmlSvg "}" ;

LayoutZone    = "[" ZoneHeader { NodeExpr } "]" ;
ZoneHeader    = ( "H" | "M" | "A" | "F" | "N" | "G" ) [ ClassList ]
              | "V" "/" RouteName [ ClassList ]
              | ( "D" | "B" | "O" ) SignalRef [ StringLit ] [ ClassList ]
              | "K" SignalRef
              | ( ClassList | /* rien : le groupe commence par "[" ou par un texte .cls"…" */ ) [ "@(" Action ")" ] ;

NodeExpr      = LayoutZone | LogoNode | TextNode | ReactiveText
              | InputNode | ToggleTheme | ActionBtn | NavLink
              | SwitchNode | ChipsNode | SliderNode | ProgressNode
              | Conditional | Pipeline ;

LogoNode      = "L" StringLit ;
TextNode      = [ ClassList ] StringLit ;
ReactiveText  = "=" [ ClassList ] ( SignalRef | "(" Expr ")" ) ;
InputNode     = ( "⌨" | "I" ) ValSig [ "#" InputType ] ":" StringLit [ "@(" Expr ")" ] ;
ToggleTheme   = ( "⚡" | "!" ) BoolSig ( "↗" | "->" ) ":root" StringLit ;
ActionBtn     = ( "⚡" | "!" ) [ ClassList ] [ SignalRef ] "(" Expr ")" StringLit ;
NavLink       = ">" "/" RouteName StringLit ;
SwitchNode    = ( "⏻" | "S" ) BoolSig StringLit ;
ChipsNode     = ( "◫" | "C" ) ValSig "[" OptionList "]" ;
OptionList    = Option { "," Option } ;
Option        = StringLit [ ":" StringLit ] | TypeName ;   (* "valeur":"Libellé" *)
SliderNode    = ( "↔" | "R" ) ValSig "(" Number ".." Number [ "," Number ] ")" StringLit ;
ProgressNode  = ( "▬" | "P" ) "(" Expr "," Expr ")" StringLit ;
Conditional   = "?" "(" Expr ")" "{" { NodeExpr } "}" [ ":" ( Conditional | "{" { NodeExpr } "}" ) ] ;

Pipeline      = ( SignalRef | "(" Expr ")" ) "|" { PipeOp [ "|" ] } RenderBranch ;
PipeOp        = ( "⏱" | "^" ) Digit+
              | ( "⇢" | ">>" ) Digit+
              | ( "ƒ" | "f" ) "(" Expr ")"
              | "s" "(" Expr [ "," Desc ] ")"          (* tri *)
              | "p" "(" Expr ")" ;                     (* pagination *)
RenderBranch  = "?" LoadingPart ErrorPart SuccessPart
              | "*" ( TemplateRef | "{" EmmetTree "}" | Table ) [ ":" StringLit ] ;   (* StringLit = état vide *)
Table         = "T" [ "[" Expr "]" ] [ "@(" Action ")" ] "{" Column { "," Column } "}" ;
Column        = StringLit EmmetTree ;                  (* le titre, puis la cellule <td> en Emmet *)
StringLit     = '"' { Char | "{" Expr "}" } '"' ;      (* interpolation réactive dans tout texte affiché *)

ResourceDecl  = EndpointDecl | TemplateDecl ;
EndpointDecl  = Digit+ [ "<" TypeExpr ">" ] ":" StringLit ;
TemplateDecl  = ( "§" | "#" ) [ Digit+ ] ":" "{" EmmetTree "}" ;
```

### Précisions

- `;` est accepté entre deux déclarations. `$acc` dans `css{}` vaut `var(--acc)` ; `$gap:4px` déclare `--gap`.
- Une accolade vide ou non fermée dans un texte reste du texte. Dans `{…}`, employer des guillemets simples.
- Tableau : le tri porte sur la valeur brute du premier `it.champ` de la colonne. Les nombres commencent par le plus grand. Sous 640 px, chaque ligne devient une carte.
- Pagination : retour à la première page quand le contenu affiché en tête change.
- Emmet : `.x` = `div.x`, `^` remonte d'un niveau, `[src=it.url]` pose un attribut. Les attributs `on*` et `srcdoc` sont refusés, les URL `javascript:` ignorées.
- Les classes et fonctions fournies (`pill`, `av`, `kv`, `up`, `tog`, `csv`…) ne sont émises que si elles servent ; une définition du même nom dans le fichier a priorité.
- Les paramètres d'un composant `C` sont réactifs : `<Kpi("Total",m$($bal))>` se met à jour avec `$bal`.

---

## 3. Garanties Runtime & Sécurité

- **Déduplication automatique des signaux** : chaque `$n` / `~n` génère une seule instance `sig()` dans le module compilé.
- **Isolation asynchrone** : chaque opérateur `⇢<id>` / `>><id>` possède son propre `AbortController` annulant les requêtes obsolètes ainsi qu'une machine à 3 états (`loading`, `error`, `success`) reliée au bouton `↻`.
- **Encodage d'URL automatique** : toute variable `$n` dans une URL d'endpoint est encodée via `encodeURIComponent(...)`.
- **Zéro `innerHTML`** : tous les textes et micro-templates sont construits impérativement via `document.createElement` et `node.textContent`, rendant les injections XSS impossibles par construction.
