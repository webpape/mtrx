# MTRX Syntax Reference (v1.0 Unicode & v2.0 ASCII-Floor)

## Operator Mapping Table

| Feature | v1.0 Syntax (Unicode) | v2.0 Alias (ASCII-Floor) | Generated Code |
| :--- | :--- | :--- | :--- |
| Indexed CSS theme | `@1{bg:#090d16,...}` | `@1{bg:#090d16,...}` | `:root[data-theme="1"]{--bg:...}` |
| Logo | `L"PULSE"` | `L"PULSE"` | `<strong class="mtrx-logo">` |
| Static text | `"v2.0"` or `.muted"Info"` | same | `<span>` (`textContent`) |
| Reactive text | `=$0` or `=.kpi(fmt($10))` | same | `<span>` updated by `eff()` |
| Two-way input | `⌨$0:"Search..."` | `I$0:"Search..."` | `<input>` (types `#num`, `#search`, `#date`, `#email`, `#pass`) |
| Theme toggle | `⚡~1↗:root"◑"` | `!~1->:root"◑"` | `<button>` syncs `dataset.theme` + `color-scheme` |
| Action button | `⚡.primary(fn())"OK"` / `⚡~2(1)"☰"` | `!.primary(fn())"OK"` / `!~2(1)"☰"` | `<button class="mtrx-btn ...">` |
| SPA route link | `>/home"Home"` | `>/home"Home"` | `<button class="mtrx-nav-btn">` + `aria-current="page"` |
| Switch | `⏻~7"Notifications"` | `S~7"Notifications"` | `<label class="mtrx-switch"><input role="switch">` |
| Chips / Segments | `◫$5["All","Food"]` | `C$5["All","Food"]` | `<div role="group">` + `aria-pressed` |
| Slider | `↔$7(300..3000,50)"Budget"` | `R$7(300..3000,50)"Budget"` | `<input type="range">` + reactive value |
| Progress bar | `▬($11,$7)"Used"` | `P($11,$7)"Used"` | Dynamic bar (`.over` if > 100%) |
| Conditional block | `?(expr){ ... }` | `?(expr){ ... }` | Reactive rendering |
| Debounce (d × 100ms) | `⏱3` | `^3` | `setTimeout(..., 300)` |
| Fetch + AbortController | `⇢0` | `>>0` | Dedicated `fetch` + `AbortController` |
| Synchronous filter | `ƒ(it.amt<0)` | `f(it.amt<0)` | `.filter((it) => ...)` |
| Async branching | `?⏳◌3⚠↻✓*§` | `?L3E*#` | 3 skeletons, error + retry button, list |
| DOM micro-template | `§1:{article.card>h3:.title}` | `#1:{article.card>h3:.title}` | Imperative `createElement` + `textContent` |
| Native CSS | `css{ .box{display:grid} }` | same | Compiled CSS stylesheet |
| Width/height responsive | `@w>=768{...}` / `@h<580{...}` / `@w>=768&h>=600{...}` / `@c>=500{...}` | same | Generated `@media` / `@container` |
| Reactive viewport signals | `$vw`, `$vh`, `$bp` | same | Live width, height, and breakpoint |
| Native reactive HTML & SVG | `html{ <div data-w="{$vw}"><svg>...</svg><button @click="fn()">OK</button></div> }` | same | `createElement` / `createElementNS` (0 `innerHTML`) |
| Native JS / TS | `js{ ... }` / `ts{ ... }` | same | Embedded code with `$n`/`~n` access |
| Sync & async functions | `fn f(x:num)=>...` / `afn load(){ await ... }` | same | Auto-batched (`batch()`) on 2+ mutations |
| Built-in icon | `⚡(add())"ic:plus Add"` | `!(add())"ic:plus Add"` | `<svg>` + text (list: `docs/MOBILE_COMPONENTS.md`) |
| Built-in stdlib helpers | `sum`, `cnt`, `grp`, `pct`, `rm`, `f$`, `m$`, `has`, `clamp`, `batch`, `toast`, `nav` | same | TS-typed micro-stdlib (~280 bytes) |

Amounts: `f$(n)` shows the sign (`+$3,850.00`), `m$(n, "€")` omits it and accepts a currency. Both follow the page language (`<html lang>`).

## Lists and Tables

| Syntax | Effect |
| :--- | :--- |
| `$x\|*{article.card>h3:.name}:"Empty"` | inline template, with empty state |
| `(["a","b"])\|*{b:.(it)}` | any expression as source (parentheses required) |
| `\|s(it.date,1)` `\|p(10)` | sort (1 = descending), pagination |
| `\|*T[class]@(click){"Title".num:.field,…}` | sortable table; cards below 640px |
| `?(a){…}:?(b){…}:{…}` | chained conditions |

## Micro-Template Emmet Syntax

- Child: `>` (`article.card>h3:.title`)
- Sibling: `+` (`h4:.title+small:.date`)
- Grouping: `(...)` (`(div>h4:.title+small:.sub)+span:.amt`)
- Safe property: `:.prop` -> `el.textContent = it?.prop`
- Safe expression: `:.(fmt(it.amt))` -> `el.textContent = fmt(it.amt)`
- Dynamic class: `[it.amt>0?"pos":"neg"]`
- Dynamic CSS variable: `["--h:"+it.pct+"%"]` -> `style.setProperty("--h", ...)`
- Block with children followed by a sibling: wrap in parentheses, `(div.who>span:.name)+span:.amt`. Without them, the sibling becomes a child of `div.who`.
- Click action: `@(openTx(it))`
- Step up one level: `^`; attribute: `[src=it.url]`; mixed text: `:"{.qty} × {.name}"`
- CSS property: `["width:"+it.pct+"%"]`, no spaces in the value
