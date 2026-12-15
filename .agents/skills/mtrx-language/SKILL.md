---
name: mtrx-language
description: >-
  Écrire, typer, alléger et déboguer du MTRX (.mtrx), langage UI ultra-dense compilé en JS sans Virtual DOM.
  À activer pour créer ou modifier un fichier .mtrx : signaux ($x, ~x), listes et tableaux (|*, |*T), templates Emmet,
  zones mobiles ([V] [N] [D] [B] [O] [K]), composants M3 Expressive, API co-localisée.
---

# MTRX : aide-mémoire

Règle d'or : **ne rien écrire que le langage fournit déjà** (tri, pagination, état vide, avatars, pastilles, CSV, tiroir). Le coût vient des répétitions, pas des symboles.

## Tout en un exemple

```mtrx
@1{bg:#0c1210,fg:#eef4f0,c:#141d19,acc:#c8f169}
@0{bg:#f3f5ef,fg:#14201a,c:#fff,acc:#1f6b45}
css{.hero{$gap:8px;padding:$gap;color:$acc}}
@w>=768{.hero{padding:24px}}

T Status="Payée"|"En attente"
T Order{id:num,client:str,amt:num,status:Status}

~dark@local("dark")=1; $q@url("q")=""; $st="Tous"; $msg="";
$name:str[req,min=2]=""; $amt=10;
$orders@local("orders"):Order[]=Order[[1,"Ana Roy",120,"Payée"],[2,"Léo Cyr",80,"En attente"]]
=$list:Order[]=($orders.filter(o=>($st==="Tous"||o.status===$st)&&has(o.client,$q)))

fn add(){if(!valid("$name"))return toast("Nom requis");$orders=[{id:Date.now(),client:$name,amt:+$amt,status:"En attente"},...$orders];$name="";~new=0}
C Kpi(label:str,val:str){[.kpi .muted"{label}" .kpi-val"{val}"]}

[H L"Ventes" !.icon.primary~new(1)"ic:plus Ajouter" !~dark->:root"◑"]
[V/home
   [.grid2 <Kpi("Total",m$(sum($orders,o=>o.amt)))> <Kpi("Commandes",String($orders.length))>]
   [.row I$q#search:"Rechercher" !(csv("ventes.csv",$list))"ic:download CSV"]
   C$st["Tous",Status]
   $list|p(10)|*T{
      "Client">.nowrap>.av[hue(it.client)]:.(ini(it.client))+b:.client,
      "Montant".num:.(m$(it.amt)),
      "Statut">.pill[it.status==="Payée"?"ok":"warn"]:.status,
      "">button.mtrx-btn.icon.ghost@($orders=rm($orders,it.id)):"ic:trash Supprimer"
   }:"Aucune commande pour « {$q} »."
]
[V/cards [.tiles $orders|s(it.amt,1)|*{article.card>h3:.client+p:"{m$(it.amt)} • {.status}"}:"Rien ici."]]
[N >/home"ic:home Accueil" >/cards"ic:layers Cartes"]
[B~new"Nouvelle commande" I$name:"Client" .mtrx-field-err"{err('$name')}" I$amt#num:"Montant" !.primary.block(add())"Enregistrer"]
[K$msg]
```

## Symboles

| Écriture | Sens |
|---|---|
| `$x` `~x` `=$x=(…)` | signal, booléen, calculé. Déclarer seulement si ≠ `""`/`0`. `@local` `@idb` `@url` pour conserver |
| `str[req,email,min=3]` | validation → `valid("$x")` `err("$x")` `validAll()` |
| `.cls"texte {$x}"` | bloc de texte ; `{expr}` dans **tout** texte ou libellé, guillemets simples à l'intérieur |
| `[.cls …]` `[.cls@(act) …]` `[[…] …]` | groupe, groupe cliquable, groupe sans classe |
| `!.primary(act)"ic:nom Libellé"` `!~x(1)"…"` | bouton, bouton qui règle un booléen |
| `I$x#search:"…"@(action sur Entrée)` `C$x["Tous",Type]` `C$x["valeur":"Libellé",…]` `S~x"…"` `R$x(0..9)"…"` `P(v,max)"…"` | champ, puces (depuis une union, ou valeur et libellé), interrupteur, curseur, progression |
| `?(a){…}:?(b){…}:{…}` | si / sinon si / sinon ; contenu calculé seulement si affiché, types affinés : `?($user){"{$user.name}"}` |
| `<Comp(a,b)>` | composant `C`, réactif à ses arguments |
| `[H] [M] [A] [F]` · `[V/route] [N] [D~x"T"] [B~x"T"] [O~x"T"] [K$x]` | en-tête, contenu, côté, pied · vue, navigation, tiroir, feuille, dialogue, toast. `*N` réutilise la navigation |
| `html{…}` `css{…}` `fn` `afn` `ts{…}` `use "./x.mtrx"` | secours HTML réactif, style (`$acc` = `var(--acc)`), logique, modules |

## Listes : `source|étapes|*rendu:"état vide"`

- Source : `$x`, `$x>>0` ou `(expression)`, parenthèses obligatoires : `(["a","b"])|*{b:.(it)}`.
- Étapes : `|f(cond)` filtre, `|s(clé,1)` tri (1 = décroissant), `|p(10)` pages.
- Rendu : `*{emmet}`, `*#1` (template réutilisé, `#1:{…}`), `*T[classe]@(clic){"Titre".cls>enfants:.champ,…}` tableau triable, en cartes sur mobile.
- API : `$q|^3>>0|?L3E*#1` avec `0<Item[]>:"/api/x?q=$q"` (délai, annulation, squelettes, erreur, reprise).

## Emmet

`article.card[classe dynamique]@(action)>(.a>b:.nom)+span:.(expr)` ; `^` remonte ; `.x` = `div.x`.
Contenu : `:.champ`, `:.(expr)`, `:"texte {.champ}"`. Attribut : `[src=it.url]`. Style : `["--h:"+it.n+"%"]` ou `["width:"+it.n+"%"]`, sans espace dans la valeur.
**Parenthéser les blocs voisins** : `(.a>b)+.c`, sinon `.c` entre dans `.a`.

## Fourni d'office (émis seulement si utilisé)

- Fonctions : `sum cnt grp pct clamp has f$ m$ toast nav batch` · `rm(l,id|ids)` `up(l,id|ids,{…})` `tog(l,x)` `ini(nom)` `hue(texte)` `csv(fichier,lignes)` `wait(ms)`.
- Classes : `card row between grid2 tiles split inset kpi kpi-val hero title section-title muted badge` · `nowrap grow push two kv num av pill(.ok .warn .err .acc)`.
- Signaux : `$vw` `$vh` `$bp`. Icônes : `ic:home menu plus search trash check edit sync download settings user users bell wallet chart…`
- M3 : `use m3e{seed:#6750a4}` puis `M3.btn.filled(act)"…"`, `M3.tf.outlined$x"…"`, `[M3.card.elevated …]`, `M3.shape.cookie`. Voir le skill `mtrx-m3-expressive`.

## Vérifier

```bash
yarn fmt fichier.mtrx
yarn mtrx:check --entry fichier.mtrx
```

Détails : [syntaxe](references/syntax-reference.md), [types](references/type-system.md), [mobile](references/mobile-primitives.md).
