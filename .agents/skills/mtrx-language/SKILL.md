---
name: mtrx-language
description: >-
  Write, type, slim down, and debug MTRX (.mtrx), an ultra-dense UI language compiled to JS without a Virtual DOM.
  Activate when creating or editing a .mtrx file: signals ($x, ~x), lists and tables (|*, |*T), Emmet templates,
  mobile zones ([V] [N] [D] [B] [O] [K]), M3 Expressive components, and co-located APIs.
---

# MTRX: Quick Reference

Golden rule: **never write what the language already provides** (sorting, pagination, empty states, avatars, pills, CSV, drawer). Cost comes from repetition, not symbols.

## All in One Example

```mtrx
@1{bg:#0c1210,fg:#eef4f0,c:#141d19,acc:#c8f169}
@0{bg:#f3f5ef,fg:#14201a,c:#fff,acc:#1f6b45}
css{.hero{$gap:8px;padding:$gap;color:$acc}}
@w>=768{.hero{padding:24px}}

T Status="Paid"|"Pending"
T Order{id:num,client:str,amt:num,status:Status}

~dark@local("dark")=1; $q@url("q")=""; $st="All"; $msg="";
$name:str[req,min=2]=""; $amt=10;
$orders@local("orders"):Order[]=Order[[1,"Ana Roy",120,"Paid"],[2,"Leo Cyr",80,"Pending"]]
=$list:Order[]=($orders.filter(o=>($st==="All"||o.status===$st)&&has(o.client,$q)))

fn add(){if(!valid("$name"))return toast("Name required");$orders=[{id:Date.now(),client:$name,amt:+$amt,status:"Pending"},...$orders];$name="";~new=0}
C Kpi(label:str,val:str){[.kpi .muted"{label}" .kpi-val"{val}"]}

[H L"Sales" !.icon.primary~new(1)"ic:plus Add" !~dark->:root"◑"]
[V/home
   [.grid2 <Kpi("Total",m$(sum($orders,o=>o.amt)))> <Kpi("Orders",String($orders.length))>]
   [.row I$q#search:"Search" !(csv("sales.csv",$list))"ic:download CSV"]
   C$st["All",Status]
   $list|p(10)|*T{
      "Client">.nowrap>.av[hue(it.client)]:.(ini(it.client))+b:.client,
      "Amount".num:.(m$(it.amt)),
      "Status">.pill[it.status==="Paid"?"ok":"warn"]:.status,
      "">button.mtrx-btn.icon.ghost@($orders=rm($orders,it.id)):"ic:trash Delete"
   }:"No orders for \"{$q}\"."
]
[V/cards [.tiles $orders|s(it.amt,1)|*{article.card>h3:.client+p:"{m$(it.amt)} • {.status}"}:"Nothing here."]]
[N >/home"ic:home Home" >/cards"ic:layers Cards"]
[B~new"New order" I$name:"Client" .mtrx-field-err"{err('$name')}" I$amt#num:"Amount" !.primary.block(add())"Save"]
[K$msg]
```

## Symbols

| Syntax | Meaning |
|---|---|
| `$x` `~x` `=$x=(…)` | signal, boolean, computed. Declare only if ≠ `""`/`0`. `@local` `@idb` `@url` to persist |
| `str[req,email,min=3]` | validation → `valid("$x")` `err("$x")` `validAll()` |
| `.cls"text {$x}"` | text block; `{expr}` in **any** text or label, single quotes inside |
| `[.cls …]` `[.cls@(act) …]` `[[…] …]` | group, clickable group, classless group |
| `!.primary(act)"ic:name Label"` `!~x(1)"…"` | button, button that sets a boolean |
| `I$x#search:"…"@(action on Enter)` `C$x["All",Type]` `C$x["value":"Label",…]` `S~x"…"` `R$x(0..9)"…"` `P(v,max)"…"` | input, chips (from a union, or value and label), switch, slider, progress |
| `?(a){…}:?(b){…}:{…}` | if / else if / else; content evaluated only when shown, narrowed types: `?($user){"{$user.name}"}` |
| `<Comp(a,b)>` | `C` component, reactive to its arguments |
| `[H] [M] [A] [F]` · `[V/route] [N] [D~x"T"] [B~x"T"] [O~x"T"] [K$x]` | header, main, aside, footer · view, navigation, drawer, sheet, dialog, toast. `*N` reuses navigation |
| `html{…}` `css{…}` `fn` `afn` `ts{…}` `use "./x.mtrx"` | reactive HTML fallback, styles (`$acc` = `var(--acc)`), logic, modules |

## Lists: `source|steps|*render:"empty state"`

- Source: `$x`, `$x>>0` or `(expression)`, parentheses required: `(["a","b"])|*{b:.(it)}`.
- Steps: `|f(cond)` filter, `|s(key,1)` sort (1 = descending), `|p(10)` pages.
- Render: `*{emmet}`, `*#1` (reused template, `#1:{…}`), `*T[class]@(click){"Title".cls>children:.field,…}` sortable table, cards on mobile.
- API: `$q|^3>>0|?L3E*#1` with `0<Item[]>:"/api/x?q=$q"` (debounce, abort, skeletons, error, retry).

## Emmet

`article.card[dynamic class]@(action)>(.a>b:.name)+span:.(expr)`; `^` steps up; `.x` = `div.x`.
Content: `:.field`, `:.(expr)`, `:"text {.field}"`. Attribute: `[src=it.url]`. Style: `["--h:"+it.n+"%"]` or `["width:"+it.n+"%"]`, no spaces in the value.
**Parenthesize sibling blocks**: `(.a>b)+.c`, otherwise `.c` goes inside `.a`.

## Built-in Helpers (emitted only if used)

- Functions: `sum cnt grp pct clamp has f$ m$ toast nav batch` · `rm(l,id|ids)` `up(l,id|ids,{…})` `tog(l,x)` `ini(name)` `hue(text)` `csv(file,rows)` `wait(ms)`.
- Classes: `card row between grid2 tiles split inset kpi kpi-val hero title section-title muted badge` · `nowrap grow push two kv num av pill(.ok .warn .err .acc)`.
- Signals: `$vw` `$vh` `$bp`. Icons: `ic:home menu plus search trash check edit sync download settings user users bell wallet chart…`
- M3: `use m3e{seed:#6750a4}` then `M3.btn.filled(act)"…"`, `M3.tf.outlined$x"…"`, `[M3.card.elevated …]`, `M3.shape.cookie`. See the `mtrx-m3-expressive` skill.

## Verify

```bash
yarn fmt file.mtrx
yarn mtrx:check --entry file.mtrx
```

Details: [syntax](references/syntax-reference.md), [types](references/type-system.md), [mobile](references/mobile-primitives.md).
