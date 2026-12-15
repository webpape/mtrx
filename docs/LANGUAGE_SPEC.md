# MTRX — Complete Technical Specification (v1.0 + v2.0)

## 1. Philosophy

Conventional web languages spend 60% to 85% of their BPE tokens on ceremonial syntax (imports, closing tags, verbose hooks, CSS wrappers, manual `AbortController` management, loading states, modal accessibility).
**MTRX** compresses every UI intent into an unambiguous declarative stream that compiles in **4 deterministic passes**:

1. **Lexical analysis (`lexer.ts`)**: handles multi-byte Unicode glyphs (including `U+FE0F` variation selectors) and their 1-token ASCII aliases, with exact line/column tracking.
2. **Syntactic analysis (`parser.ts`)**: recursive descent validating the EBNF grammar and verifying that all referenced endpoints and templates exist.
3. **TypeScript resolution & type-checking (`typechecker.ts`)**: signal deduplication (`$n`, `~n`), dependency inference, and strict static TypeScript checking.
4. **Code generation (`codegen.ts`)**: standalone Virtual DOM-free HTML/CSS/JS output backed by a reactive micro-kernel (`sig`/`eff`, ~350 bytes) and native XSS protection (`createElement` + `textContent`).

---

## 2. Extended Formal Grammar (EBNF v2.0)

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
              | ( ClassList | /* empty: group starts with "[" or text .cls"…" */ ) [ "@(" Action ")" ] ;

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
Option        = StringLit [ ":" StringLit ] | TypeName ;   (* "value":"Label" *)
SliderNode    = ( "↔" | "R" ) ValSig "(" Number ".." Number [ "," Number ] ")" StringLit ;
ProgressNode  = ( "▬" | "P" ) "(" Expr "," Expr ")" StringLit ;
Conditional   = "?" "(" Expr ")" "{" { NodeExpr } "}" [ ":" ( Conditional | "{" { NodeExpr } "}" ) ] ;

Pipeline      = ( SignalRef | "(" Expr ")" ) "|" { PipeOp [ "|" ] } RenderBranch ;
PipeOp        = ( "⏱" | "^" ) Digit+
              | ( "⇢" | ">>" ) Digit+
              | ( "ƒ" | "f" ) "(" Expr ")"
              | "s" "(" Expr [ "," Desc ] ")"          (* sort *)
              | "p" "(" Expr ")" ;                     (* pagination *)
RenderBranch  = "?" LoadingPart ErrorPart SuccessPart
              | "*" ( TemplateRef | "{" EmmetTree "}" | Table ) [ ":" StringLit ] ;   (* StringLit = empty state *)
Table         = "T" [ "[" Expr "]" ] [ "@(" Action ")" ] "{" Column { "," Column } "}" ;
Column        = StringLit EmmetTree ;                  (* header title, then <td> cell in Emmet *)
StringLit     = '"' { Char | "{" Expr "}" } '"' ;      (* reactive interpolation in any displayed text *)

ResourceDecl  = EndpointDecl | TemplateDecl ;
EndpointDecl  = Digit+ [ "<" TypeExpr ">" ] ":" StringLit ;
TemplateDecl  = ( "§" | "#" ) [ Digit+ ] ":" "{" EmmetTree "}" ;
```

### Details

- `;` is accepted between two declarations. `$acc` in `css{}` resolves to `var(--acc)`; `$gap:4px` declares `--gap`.
- An empty or unclosed brace in text remains plain text. Inside `{…}`, use single quotes.
- Table: sorting operates on the raw value of the first `it.field` in the column. Numbers sort descending first. Below 640px, each row becomes a card.
- Pagination: resets to the first page when the leading displayed content changes.
- Emmet: `.x` = `div.x`, `^` steps up one level, `[src=it.url]` sets an attribute. `on*` and `srcdoc` attributes are rejected, `javascript:` URLs are ignored.
- Built-in classes and functions (`pill`, `av`, `kv`, `up`, `tog`, `csv`…) are only emitted if used; a definition with the same name in the file takes precedence.
- Parameters of a `C` component are reactive: `<Kpi("Total",m$($bal))>` updates whenever `$bal` changes.

---

## 3. Runtime & Security Guarantees

- **Automatic signal deduplication**: each `$n` / `~n` generates a single `sig()` instance in the compiled module.
- **Asynchronous isolation**: each `⇢<id>` / `>><id>` operator has its own `AbortController` canceling stale requests, plus a 3-state machine (`loading`, `error`, `success`) wired to the `↻` retry button.
- **Automatic URL encoding**: every `$n` variable in an endpoint URL is encoded via `encodeURIComponent(...)`.
- **Zero `innerHTML`**: all text and micro-templates are built imperatively via `document.createElement` and `node.textContent`, making XSS injection impossible by construction.
