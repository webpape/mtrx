/**
 * MTRX Language — Token Definitions, Diagnostics & AST Interfaces
 * Supports MTRX v1.0 specification (100% compliant) + v2.0 TypeScript & Mobile/SPA/PWA extensions.
 */

export interface SourceLocation {
  line: number;
  column: number;
  offset: number;
  /** Absolute path of the imported module it belongs to; unset for the entry file. */
  file?: string;
}

export interface SourceSpan {
  start: SourceLocation;
  end: SourceLocation;
}

export type DiagnosticSeverity = 'error' | 'warning';

export interface MtrxDiagnostic {
  code: string;
  severity: DiagnosticSeverity;
  message: string;
  location: SourceLocation;
  hint?: string;
}

export enum TokenType {
  // Structural punctuation
  AT = 'AT',                 // @
  LBRACE = 'LBRACE',         // {
  RBRACE = 'RBRACE',         // }
  LBRACKET = 'LBRACKET',     // [
  RBRACKET = 'RBRACKET',     // ]
  LPAREN = 'LPAREN',         // (
  RPAREN = 'RPAREN',         // )
  COLON = 'COLON',           // :
  COMMA = 'COMMA',           // ,
  DOT = 'DOT',               // .
  PIPE = 'PIPE',             // |
  QUESTION = 'QUESTION',     // ?
  STAR = 'STAR',             // *
  GT = 'GT',                 // >
  PLUS = 'PLUS',             // +
  EQUALS = 'EQUALS',         // =
  SLASH = 'SLASH',           // /
  HASH = 'HASH',             // #
  DOLLAR = 'DOLLAR',         // $
  TILDE = 'TILDE',           // ~
  CARET = 'CARET',           // ^
  BANG = 'BANG',             // !
  LT = 'LT',                 // <
  RANGE = 'RANGE',           // ..

  // Unicode & ASCII semantic glyphs (MTRX v1.0 + v2.0)
  KEYBOARD = 'KEYBOARD',     // ⌨
  BOLT = 'BOLT',             // ⚡
  THEME_ARROW = 'THEME_ARROW', // ↗ or ->
  CLOCK = 'CLOCK',           // ⏱
  FETCH = 'FETCH',           // ⇢ or >>
  FILTER = 'FILTER',         // ƒ
  HOURGLASS = 'HOURGLASS',   // ⏳
  SKELETON = 'SKELETON',     // ◌
  WARN = 'WARN',             // ⚠
  RETRY = 'RETRY',           // ↻
  CHECK = 'CHECK',           // ✓
  SECTION = 'SECTION',       // §
  SWITCH_ICON = 'SWITCH_ICON', // ⏻
  CHIPS_ICON = 'CHIPS_ICON', // ◫
  SLIDER_ICON = 'SLIDER_ICON', // ↔
  PROGRESS_ICON = 'PROGRESS_ICON', // ▬

  // Literals & Identifiers
  IDENT = 'IDENT',
  NUMBER = 'NUMBER',
  STRING = 'STRING',
  RAW_EXPR = 'RAW_EXPR',
  EOF = 'EOF',
}

export interface Token {
  type: TokenType;
  value: string;
  loc: SourceLocation;
}

// ============================================================================
// AST Definitions
// ============================================================================

export type SignalKind = 'val' | 'bool';

export interface SignalRef {
  kind: SignalKind;
  id: string; // Numeric positional ("0", "1") OR short named ("q", "tx", "dark", "add")
  loc: SourceLocation;
}

export interface ThemeDecl {
  type: 'ThemeDecl';
  id: number;
  props: Record<string, string>;
  loc: SourceLocation;
}

export interface TypeDecl {
  type: 'TypeDecl';
  name: string;
  typeParams?: string;
  definition: string; // Raw TS type or `{ ... }` object definition
  isInterface: boolean;
  loc: SourceLocation;
}

export type PersistTarget = 'local' | 'idb' | 'url';

export interface SignalPersist {
  target: PersistTarget;
  key?: string;
}

export interface SignalValidator {
  required?: boolean;
  min?: number;
  max?: number;
  email?: boolean;
  url?: boolean;
  pattern?: string;
}

export interface SignalInitDecl {
  type: 'SignalInitDecl';
  signal: SignalRef;
  typeAnnotation?: string;
  persist?: SignalPersist;
  validator?: SignalValidator;
  initializer: string;
  loc: SourceLocation;
}

export interface ComputedDecl {
  type: 'ComputedDecl';
  signal: SignalRef;
  typeAnnotation?: string;
  expr: string;
  loc: SourceLocation;
}

export interface FunctionDecl {
  type: 'FunctionDecl';
  name: string;
  isAsync: boolean;
  rawTs: string; // Full TypeScript/JS function signature & body
  loc: SourceLocation;
}

export interface TsBlockDecl {
  type: 'TsBlockDecl';
  code: string;
  lang: 'ts' | 'js';
  loc: SourceLocation;
}

export interface CssBlockDecl {
  type: 'CssBlockDecl';
  css: string;
  mediaQuery?: string; // Set for responsive blocks like @w<768{...}, @h<600{...}, @w>=768&h>=600{...}
  loc: SourceLocation;
}

export interface HtmlBlockNode {
  type: 'HtmlBlockNode';
  html: string;
  loc: SourceLocation;
}

export interface EndpointDecl {
  type: 'EndpointDecl';
  id: number;
  url: string;
  responseType?: string;
  loc: SourceLocation;
}

export interface EmmetElement {
  tag: string;
  classes: string[];
  dynamicClassExpr?: string;
  bindProp?: string;      // :.title
  bindExpr?: string;      // :.(fmt(it.amt))
  staticText?: string;    // :"Label"
  onClickExpr?: string;   // @(selectTx(it))
  attrs?: Array<{ name: string; expr: string }>; // [src=it.url]
  children: EmmetElement[];
  loc: SourceLocation;
}

export interface TemplateDecl {
  type: 'TemplateDecl';
  id: number; // Default 0 when omitted (`§:{...}`)
  root: EmmetElement;
  loc: SourceLocation;
}

export type ZoneTag = 'H' | 'M' | 'A' | 'F' | 'V' | 'N' | 'D' | 'B' | 'O' | 'K' | 'G';

export interface LayoutZone {
  type: 'LayoutZone';
  tag: ZoneTag;
  route?: string;          // For V/<route>
  signal?: SignalRef;      // For D~n, B~n, O~n, K$n
  title?: string;          // For D~n"Title", B~n"Title", O~n"Title"
  classes?: string[];      // For G.card.row
  onClick?: string;        // For G.card@(open(1))
  children: NodeExpr[];
  loc: SourceLocation;
}

export interface ComponentParam {
  name: string;
  tsType?: string;
}

export interface ComponentDecl {
  type: 'ComponentDecl';
  name: string;
  params: ComponentParam[];
  body: NodeExpr[];
  loc: SourceLocation;
}

export interface ComponentCallNode {
  type: 'ComponentCallNode';
  name: string;
  args: string[];
  loc: SourceLocation;
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface ApiRouteDecl {
  type: 'ApiRouteDecl';
  method: HttpMethod;
  path: string;
  responseType?: string;
  handlerCode: string;
  loc: SourceLocation;
}

export interface NavReuseNode {
  type: 'NavReuseNode';
  loc: SourceLocation;
}

export interface M3Node {
  type: 'M3Node';
  comp: string; // btn, ibtn, fab, fabm, split, load, prog, slider, tf, search, sw, cb, radio, chip, sel, date, time, tabs, li, badge, banner, menu, div, card, carousel, list, toolbar, group, side
  modifiers: string[];
  signal?: SignalRef;
  args: string[];       // Expressions in (...) e.g. onClick, onSelect, progress value
  strings: string[];    // String literals e.g. label, icon, action
  options?: string[];   // Array options e.g. ["A","B","C"]
  optionRefs?: number[];
  range?: { min: number; max: number; step?: number };
  children: NodeExpr[]; // For container syntax `[M3.card.elevated ...]`
  loc: SourceLocation;
}

export type NodeExpr =
  | LayoutZone
  | LogoNode
  | TextNode
  | ReactiveTextNode
  | InputNode
  | ToggleThemeNode
  | ActionBtnNode
  | NavLinkNode
  | NavReuseNode
  | SwitchNode
  | ChipsNode
  | SliderNode
  | ProgressNode
  | ConditionalNode
  | PipelineNode
  | HtmlBlockNode
  | ComponentCallNode
  | M3Node;

export interface LogoNode {
  type: 'LogoNode';
  text: string;
  loc: SourceLocation;
}

export interface TextNode {
  type: 'TextNode';
  text: string;
  classes?: string[];
  loc: SourceLocation;
}

export interface ReactiveTextNode {
  type: 'ReactiveTextNode';
  expr: string;
  classes?: string[];
  loc: SourceLocation;
}

export interface InputNode {
  type: 'InputNode';
  signal: SignalRef;
  inputType: string; // text, search, number, email, date, password
  placeholder: string;
  onEnter?: string; // `I$x:"Nom"@(add())`: runs when Enter is pressed
  loc: SourceLocation;
}

export interface ToggleThemeNode {
  type: 'ToggleThemeNode';
  signal: SignalRef;
  label: string;
  loc: SourceLocation;
}

export interface ActionBtnNode {
  type: 'ActionBtnNode';
  signal?: SignalRef; // Optional when executing a general action expr `⚡(addTx())"Add"`
  expr: string;
  label: string;
  classes: string[];
  loc: SourceLocation;
}

export interface NavLinkNode {
  type: 'NavLinkNode';
  route: string;
  label: string;
  loc: SourceLocation;
}

export interface SwitchNode {
  type: 'SwitchNode';
  signal: SignalRef;
  label: string;
  loc: SourceLocation;
}

export interface ChipsNode {
  type: 'ChipsNode';
  signal: SignalRef;
  options: string[];
  optionRefs?: number[]; // Options written as bare identifiers: they may name a string union type
  labels?: Record<string, string>; // `C$f["all":"Toutes"]`: text shown for a value
  loc: SourceLocation;
}

export interface SliderNode {
  type: 'SliderNode';
  signal: SignalRef;
  min: number;
  max: number;
  step?: number;
  label: string;
  loc: SourceLocation;
}

export interface ProgressNode {
  type: 'ProgressNode';
  expr: string;
  maxExpr: string;
  label: string;
  loc: SourceLocation;
}

export interface ConditionalNode {
  type: 'ConditionalNode';
  condition: string;
  children: NodeExpr[];
  otherwise?: NodeExpr[]; // ?(c){...}:{...}
  loc: SourceLocation;
}

export type PipeOp = DebounceOp | FetchOp | FilterOp | SortOp | PageOp;

export interface PageOp {
  type: 'PageOp';
  expr: string; // Rows per page
  loc: SourceLocation;
}

export interface SortOp {
  type: 'SortOp';
  expr: string; // Sort key of `it`
  descExpr?: string; // Truthy: descending
  loc: SourceLocation;
}

export interface DebounceOp {
  type: 'DebounceOp';
  delayTenths: number; // d * 100ms
  loc: SourceLocation;
}

export interface FetchOp {
  type: 'FetchOp';
  endpointId: number;
  loc: SourceLocation;
}

export interface FilterOp {
  type: 'FilterOp';
  expr: string;
  loc: SourceLocation;
}

export interface AsyncRenderBranch {
  type: 'AsyncRenderBranch';
  skeletonCount: number;
  hasRetry: boolean;
  templateId: number; // -1 when `inline` is set
  inline?: EmmetElement; // *{...}
  columns?: TableColumn[]; // *T{"Nom":.name}, the row being `inline`
  loc: SourceLocation;
}

export interface TableColumn {
  header: string;
  sortKey?: string; // Expression of `it`
}

export interface SyncRenderBranch {
  type: 'SyncRenderBranch';
  templateId: number; // -1 when `inline` is set
  inline?: EmmetElement; // *{...}
  columns?: TableColumn[];
  loc: SourceLocation;
}

export type RenderBranch = AsyncRenderBranch | SyncRenderBranch;

export interface PipelineNode {
  type: 'PipelineNode';
  source?: SignalRef;
  sourceExpr?: string; // (expr)|*{...}
  empty?: string; // Text shown when the list is empty
  ops: PipeOp[];
  branch: RenderBranch;
  loc: SourceLocation;
}

export interface UseDecl {
  type: 'UseDecl';
  lib: string; // e.g. "m3e" or "./components/card.mtrx"
  isFileImport: boolean;
  options: Record<string, string>; // e.g. { seed: "#6750a4", all: "true" }
  loc: SourceLocation;
}

export interface Program {
  type: 'Program';
  uses: UseDecl[];
  themes: ThemeDecl[];
  cssBlocks: CssBlockDecl[];
  types: TypeDecl[];
  signalInits: SignalInitDecl[];
  computeds: ComputedDecl[];
  functions: FunctionDecl[];
  tsBlocks: TsBlockDecl[];
  components: Map<string, ComponentDecl>;
  apiRoutes: ApiRouteDecl[];
  zones: LayoutZone[];
  endpoints: Map<number, EndpointDecl>;
  templates: Map<number, TemplateDecl>;
}
