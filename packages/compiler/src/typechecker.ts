import { MtrxLexer } from './lexer.js';
import ts from 'typescript';
import { parseSimpleHtml, SimpleHtmlNode, splitReactiveCurly } from './html.js';
import { interpolationExpr } from './interpolate.js';
import { usedHelpers } from './kit.js';
import {
  ComponentDecl,
  EmmetElement,
  MtrxDiagnostic,
  NodeExpr,
  PipelineNode,
  Program,
  SignalPersist,
  SignalRef,
  SignalValidator,
  SourceLocation,
  TypeDecl,
} from './tokens.js';

export interface SignalInfo {
  key: string; // "$0", "~1", "$tx", "~dark"
  varName: string; // "_s0", "_b1", "_s_tx", "_b_dark"
  kind: 'val' | 'bool';
  id: string;
  tsType: string;
  initializerJs: string;
  isComputed: boolean;
  computedExpr?: string;
  transpiledComputedExpr?: string;
  persist?: SignalPersist;
  validator?: SignalValidator;
}

export interface TypeCheckResult {
  signals: Map<string, SignalInfo>;
  knownSignalKeys: Set<string>;
  diagnostics: MtrxDiagnostic[];
  transpiledTsBlocks: string[];
  transpiledFunctions: string[];
  transpiledApiRoutes: Array<{ method: string; path: string; handlerJs: string }>;
  dtsOutput: string;
  virtualTsSource: string;
  /** Standard helpers the program calls, such as `csv()`. */
  helpers: Array<{ js: string; ts: string }>;
}

/**
 * Expands MTRX compact type aliases (str, num, bool, undef) to TypeScript primitives
 * while leaving identifiers inside strings or larger words untouched.
 */
export function expandMtrxType(rawType: string): string {
  const aliases: Record<string, string> = {
    str: 'string',
    num: 'number',
    bool: 'boolean',
    undef: 'undefined',
  };

  let out = '';
  let i = 0;
  let inStr: '"' | "'" | '`' | null = null;

  while (i < rawType.length) {
    const ch = rawType[i];
    if (inStr) {
      out += ch;
      if (ch === '\\' && i + 1 < rawType.length) {
        out += rawType[++i];
      } else if (ch === inStr) {
        inStr = null;
      }
      i++;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      inStr = ch;
      out += ch;
      i++;
      continue;
    }
    if (/[a-zA-Z_$]/.test(ch)) {
      const start = i;
      while (i < rawType.length && /[a-zA-Z0-9_$]/.test(rawType[i])) i++;
      const word = rawType.slice(start, i);
      // Do not replace property keys before `:` or `?:` in object types `{ str: ... }`
      let look = i;
      while (look < rawType.length && rawType[look] === ' ') look++;
      const isPropName =
        rawType[look] === ':' ||
        (rawType[look] === '?' && rawType[look + 1] === ':');
      out += !isPropName && aliases[word] ? aliases[word] : word;
      continue;
    }
    out += ch;
    i++;
  }

  return out;
}

const RESERVED_DOLLAR_NAMES = new Set(['vw', 'vh', 'bp', 'ev']);

/**
 * Expands compact typed tabular data `Tx[[1,"A",...], [2,"B",...]]` using field order from
 * declared `T Tx { id:num, title:str, ... }` interfaces into standard JS/TS object arrays.
 */
export function expandTabularData(expr: string, types: TypeDecl[]): string {
  if (types.length === 0 || !expr.includes('[')) return expr;

  const fieldMap = new Map<string, string[]>();
  for (const td of types) {
    if (!td.isInterface) continue;
    const inner = td.definition.trim().replace(/^\{|\}$/g, '');
    const fields: string[] = [];
    for (const part of splitTopLevelSimple(inner, ',')) {
      const m = /^\s*(?:readonly\s+)?([a-zA-Z_$][\w$]*)\??\s*:/.exec(part);
      if (m) fields.push(m[1]);
    }
    if (fields.length > 0) fieldMap.set(td.name, fields);
  }
  if (fieldMap.size === 0) return expr;

  let out = '';
  let i = 0;
  let inStr: '"' | "'" | '`' | null = null;
  while (i < expr.length) {
    const ch = expr[i];
    if (inStr) {
      out += ch;
      if (ch === '\\' && i + 1 < expr.length) out += expr[++i];
      else if (ch === inStr) inStr = null;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; out += ch; i++; continue; }
    if (/[A-Z_]/.test(ch)) {
      const prev = i > 0 ? expr[i - 1] : '';
      const start = i;
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) i++;
      const name = expr.slice(start, i);
      let k = i;
      while (k < expr.length && (expr[k] === ' ' || expr[k] === '\t')) k++;
      const fields = !/[a-zA-Z0-9_$.]/.test(prev) ? fieldMap.get(name) : undefined;
      if (fields && expr[k] === '[') {
        const balanced = extractBalancedBracket(expr, k);
        if (balanced.closed) {
          const rows = splitTopLevelSimple(balanced.content, ',').map((r) => r.trim()).filter(Boolean);
          const allRowArrays = rows.length > 0 && rows.every((r) => r.startsWith('[') && r.endsWith(']'));
          if (allRowArrays) {
            const objs = rows.map((row) => {
              const vals = splitTopLevelSimple(row.slice(1, -1), ',').map((v) => v.trim());
              const pairs = fields
                .map((f, idx) => (vals[idx] !== undefined ? `${f}:${vals[idx]}` : null))
                .filter(Boolean);
              return `{${pairs.join(',')}}`;
            });
            out += `[${objs.join(',')}]`;
            i = balanced.endOffset;
            continue;
          }
        }
      }
      out += name;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function splitTopLevelSimple(input: string, sep: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inStr: '"' | "'" | '`' | null = null;
  let start = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inStr) {
      if (ch === '\\') { i++; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue; }
    if (ch === '(' || ch === '[' || ch === '{' || ch === '<') depth++;
    else if (ch === ')' || ch === ']' || ch === '}' || ch === '>') depth = Math.max(0, depth - 1);
    else if (ch === sep && depth === 0) {
      parts.push(input.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(input.slice(start));
  return parts;
}

function extractBalancedBracket(src: string, openIdx: number): { content: string; endOffset: number; closed: boolean } {
  let depth = 0;
  let i = openIdx;
  let inStr: '"' | "'" | '`' | null = null;
  while (i < src.length) {
    const ch = src[i];
    if (inStr) {
      if (ch === '\\') { i += 2; continue; }
      if (ch === inStr) inStr = null;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; i++; continue; }
    if (ch === '[') depth++;
    else if (ch === ']') {
      depth--;
      if (depth === 0) return { content: src.slice(openIdx + 1, i), endOffset: i + 1, closed: true };
    }
    i++;
  }
  return { content: src.slice(openIdx + 1), endOffset: src.length, closed: false };
}

/**
 * Rewrites MTRX signal references (`$0`, `~1`, `$tx`, `~dark`, `$vw`, `$vh`, `$bp`) inside JS/TS expressions
 * into reactive getter/setter calls (`_s0.get()`, `_b_dark.get()`, `_s_tx.set(...)`).
 * `forCheck` emits property accesses instead: TypeScript narrows `_s0.v` after `if ($0)`, never a call.
 */
export function rewriteSignalExpr(expr: string, knownSignalKeys?: Set<string>, forCheck = false): string {
  let out = '';
  let i = 0;
  let inStr: '"' | "'" | '`' | null = null;

  while (i < expr.length) {
    const ch = expr[i];

    if (inStr) {
      if (inStr === '`' && ch === '$' && expr[i + 1] === '{') {
        const hole = MtrxLexer.extractBalanced(expr, i + 1, '{', '}');
        if (hole.closed) {
          out += `\${${rewriteSignalExpr(hole.content, knownSignalKeys, forCheck)}}`;
          i = hole.endOffset;
          continue;
        }
      }
      out += ch;
      if (ch === '\\' && i + 1 < expr.length) {
        out += expr[++i];
      } else if (ch === inStr) {
        inStr = null;
      }
      i++;
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      inStr = ch;
      out += ch;
      i++;
      continue;
    }

    // Built-in responsive viewport signals: $vw (width), $vh (height), $bp (breakpoint)
    if (ch === '$') {
      const prev = i > 0 ? expr[i - 1] : '';
      if (!/[a-zA-Z0-9_$]/.test(prev)) {
        const nextTwo = expr.slice(i + 1, i + 3);
        const afterTwo = expr[i + 3] ?? '';
        if ((nextTwo === 'vw' || nextTwo === 'vh' || nextTwo === 'bp') && !/[a-zA-Z0-9_$]/.test(afterTwo)) {
          out += `_${nextTwo}.get()`;
          i += 3;
          continue;
        }
      }
    }

    // Match positional ($0, ~1) OR named ($tx, ~dark) signals
    if ((ch === '$' || ch === '~') && i + 1 < expr.length && /[a-zA-Z0-9_]/.test(expr[i + 1])) {
      const prev = i > 0 ? expr[i - 1] : '';
      if (!/[a-zA-Z0-9_$]/.test(prev)) {
        const isBool = ch === '~';
        let j = i + 1;
        if (/\d/.test(expr[j])) {
          while (j < expr.length && /\d/.test(expr[j])) j++;
        } else {
          while (j < expr.length && /[a-zA-Z0-9_]/.test(expr[j])) j++;
        }
        const id = expr.slice(i + 1, j);
        const key = `${ch}${id}`;
        const isNumeric = /^\d+$/.test(id);
        const isReserved = !isBool && RESERVED_DOLLAR_NAMES.has(id);
        const isAllowedNamed = !isNumeric && !isReserved && (!knownSignalKeys || knownSignalKeys.has(key));

        if (isNumeric || isAllowedNamed) {
          const varName = signalVarNameFromParts(isBool ? 'bool' : 'val', id);

          // Check for direct assignment `$id = val` (but NOT `==` or `===` or `=>`)
          let k = j;
          while (k < expr.length && expr[k] === ' ') k++;
          if (expr[k] === '=' && expr[k + 1] !== '=' && expr[k + 1] !== '>') {
            const rhsStart = k + 1;
            let depth = 0;
            let rInStr: '"' | "'" | '`' | null = null;
            let r = rhsStart;
            while (r < expr.length) {
              const rc = expr[r];
              if (rInStr) {
                if (rc === '\\') { r += 2; continue; }
                if (rc === rInStr) rInStr = null;
                r++;
                continue;
              }
              if (rc === '"' || rc === "'" || rc === '`') { rInStr = rc; r++; continue; }
              if (rc === '(' || rc === '[' || rc === '{') depth++;
              else if (rc === ')' || rc === ']' || rc === '}') {
                if (depth === 0) break;
                depth--;
              } else if (depth === 0 && (rc === ';' || rc === ',' || (rc === '\n' && endsStatement(expr, rhsStart, r)))) {
                break;
              }
              r++;
            }
            const rhs = rewriteSignalExpr(expr.slice(rhsStart, r).trim(), knownSignalKeys, forCheck);
            if (isBool) {
              const boolRhs = rhs === '1' ? 'true' : rhs === '0' ? 'false' : `Boolean(${rhs})`;
              out += forCheck ? (/\n\s*$/.test(out) ? `${varName}.v = ${boolRhs}` : `(${varName}.v = ${boolRhs})`) : `${varName}.set(${boolRhs})`;
            } else {
              out += forCheck ? (/\n\s*$/.test(out) ? `${varName}.v = ${rhs}` : `(${varName}.v = ${rhs})`) : `${varName}.set(${rhs})`;
            }
            i = r;
            continue;
          }

          out += forCheck ? `${varName}.v` : `${varName}.get()`;
          i = j;
          continue;
        }
      }
    }

    out += ch;
    i++;
  }

  return out;
}

/** True when JavaScript would end the statement at this line break, as no operator carries it over. */
function endsStatement(code: string, from: number, at: number): boolean {
  const before = code.slice(from, at).replace(/\/\/[^\n]*$/, '').trimEnd();
  const after = code.slice(at).replace(/^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)+/, '');
  return before !== '' && !/(?:[=+\-*/%&|?:<>,!~^]|\b(?:in|instanceof|as|await|typeof|new))$/.test(before) && !/^(?:[.?:+\-*/%&|=<>,([`^]|(?:in|instanceof|as)\b)/.test(after);
}

export function signalKey(sig: SignalRef): string {
  return `${sig.kind === 'val' ? '$' : '~'}${sig.id}`;
}

export function signalVarNameFromParts(kind: 'val' | 'bool', id: string): string {
  const prefix = kind === 'val' ? '_s' : '_b';
  return /^\d+$/.test(id) ? `${prefix}${id}` : `${prefix}_${id}`;
}

export function signalVarName(sig: SignalRef): string {
  return signalVarNameFromParts(sig.kind, sig.id);
}

// ============================================================================
// Collect & Deduplicate all Signals across the AST (PDF Section 5 requirement)
// ============================================================================

export function collectSignals(program: Program): Map<string, SignalInfo> {
  const map = new Map<string, SignalInfo>();

  const ensure = (sig: SignalRef, defaultType?: string, defaultInit?: string) => {
    const key = signalKey(sig);
    if (!map.has(key)) {
      map.set(key, {
        key,
        varName: signalVarName(sig),
        kind: sig.kind,
        id: sig.id,
        tsType: defaultType ?? (sig.kind === 'bool' ? 'boolean' : 'any'),
        initializerJs: defaultInit ?? (sig.kind === 'bool' ? 'false' : '""'),
        isComputed: false,
      });
    }
    return map.get(key)!;
  };

  // 1. Explicit top-level signal initializers
  for (const decl of program.signalInits) {
    const info = ensure(decl.signal);
    if (decl.typeAnnotation) {
      info.tsType = expandMtrxType(decl.typeAnnotation);
    } else if (decl.signal.kind === 'bool') {
      info.tsType = 'boolean';
    } else {
      info.tsType = inferLiteralType(decl.initializer);
    }
    if (decl.persist) info.persist = decl.persist;
    if (decl.validator) info.validator = decl.validator;
    info.initializerJs =
      decl.signal.kind === 'bool' && (decl.initializer === '1' || decl.initializer === '0')
        ? decl.initializer === '1'
          ? 'true'
          : 'false'
        : expandTabularData(decl.initializer, program.types);
  }

  // 2. Computed signals
  for (const comp of program.computeds) {
    const info = ensure(comp.signal);
    info.isComputed = true;
    info.computedExpr = expandTabularData(comp.expr, program.types);
    if (comp.typeAnnotation) {
      info.tsType = expandMtrxType(comp.typeAnnotation);
    }
    info.initializerJs = 'undefined as any';
  }

  // 3. Scan expressions & endpoints for any implicit `$n` / `~n` / `$name` / `~name` references
  const scanExpr = (expr: string) => {
    const regex = /(?<![a-zA-Z0-9_$])([$~])(\d+|[a-zA-Z_][a-zA-Z0-9_]*)/g;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(expr)) !== null) {
      const kind = m[1] === '$' ? 'val' : 'bool';
      const id = m[2];
      if (kind === 'val' && RESERVED_DOLLAR_NAMES.has(id)) continue;
      // Only auto-create implicit named signals for explicit numeric signals or ~bool signals,
      // unless already declared via signalInit / UI control / assignment!
      if (/^\d+$/.test(id) || kind === 'bool') {
        ensure({ kind, id, loc: { line: 1, column: 1, offset: 0 } });
      }
    }
  };

  for (const ep of program.endpoints.values()) {
    scanExpr(ep.url);
  }
  for (const comp of program.computeds) {
    scanExpr(comp.expr);
  }
  for (const fn of program.functions) {
    scanExpr(fn.rawTs);
  }
  for (const blk of program.tsBlocks) {
    scanExpr(blk.code);
  }

  // Only the `{expr}` parts of a label are code: "Moins de 5 $" declares nothing
  const scanText = (text: string) => scanExpr(interpolationExpr(text) ?? '');

  const walkEmmet = (el: EmmetElement) => {
    if (el.staticText) scanText(el.staticText);
    for (const a of el.attrs ?? []) scanExpr(a.expr);
    if (el.bindExpr) scanExpr(el.bindExpr);
    if (el.dynamicClassExpr) scanExpr(el.dynamicClassExpr);
    if (el.onClickExpr) scanExpr(el.onClickExpr);
    for (const c of el.children) walkEmmet(c);
  };
  for (const tpl of program.templates.values()) {
    walkEmmet(tpl.root);
  }

  const walkNode = (node: NodeExpr) => {
    switch (node.type) {
      case 'LayoutZone':
        if (node.signal) ensure(node.signal);
        if (node.onClick) scanExpr(node.onClick);
        for (const c of node.children) walkNode(c);
        break;
      case 'TextNode':
      case 'LogoNode':
        scanText(node.text);
        break;
      case 'NavLinkNode':
        scanText(node.label);
        break;
      case 'InputNode':
        ensure(node.signal, node.inputType === 'number' ? 'number' : 'string', node.inputType === 'number' ? '0' : '""');
        if (node.onEnter) scanExpr(node.onEnter);
        break;
      case 'ToggleThemeNode':
        ensure(node.signal, 'boolean', 'false');
        break;
      case 'ActionBtnNode':
        if (node.signal) ensure(node.signal);
        scanExpr(node.expr);
        scanText(node.label);
        break;
      case 'SwitchNode':
        ensure(node.signal, 'boolean', 'false');
        break;
      case 'ChipsNode':
        ensure(node.signal, 'string', JSON.stringify(node.options[0] ?? ''));
        break;
      case 'SliderNode':
        ensure(node.signal, 'number', String(node.min));
        break;
      case 'ProgressNode':
        scanExpr(node.expr);
        scanExpr(node.maxExpr);
        scanText(node.label);
        break;
      case 'ReactiveTextNode':
        scanExpr(node.expr);
        break;
      case 'ConditionalNode':
        scanExpr(node.condition);
        for (const c of node.children) walkNode(c);
        for (const c of node.otherwise ?? []) walkNode(c);
        break;
      case 'HtmlBlockNode':
        scanExpr(node.html);
        break;
      case 'ComponentCallNode':
        for (const arg of node.args) scanExpr(arg);
        break;
      case 'M3Node':
        if (node.signal) {
          const defType = node.signal.kind === 'bool' ? 'boolean' : node.comp === 'slider' ? 'number' : 'string';
          const defInit = node.signal.kind === 'bool' ? 'false' : node.comp === 'slider' ? String(node.range?.min ?? 0) : '""';
          ensure(node.signal, defType, defInit);
        }
        for (const arg of node.args) scanExpr(arg);
        for (const text of node.strings) scanText(text);
        for (const c of node.children) walkNode(c);
        break;
      case 'PipelineNode':
        if (node.source) ensure(node.source);
        if (node.sourceExpr) scanExpr(node.sourceExpr);
        for (const op of node.ops) {
          if ('expr' in op) scanExpr(op.expr);
          if (op.type === 'SortOp' && op.descExpr) scanExpr(op.descExpr);
        }
        if (node.empty) scanText(node.empty);
        if (node.branch.inline) walkEmmet(node.branch.inline);
        break;
    }
  };

  for (const zone of program.zones) {
    walkNode(zone);
  }
  for (const cmp of program.components.values()) {
    for (const c of cmp.body) walkNode(c);
  }

  return map;
}

function inferLiteralType(init: string): string {
  const s = init.trim();
  if (s === 'true' || s === 'false') return 'boolean';
  if (/^-?\d+(\.\d+)?$/.test(s)) return 'number';
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) return 'string';
  return 'any';
}

// ============================================================================
// TypeScript Transpilation & Full Static Type Checking
// ============================================================================

const libSourceFileCache = new Map<string, ts.SourceFile>();

function getCachedLibSourceFile(
  fileName: string,
  languageVersion: ts.ScriptTarget | ts.CreateSourceFileOptions
): ts.SourceFile | undefined {
  const cached = libSourceFileCache.get(fileName);
  if (cached) return cached;
  const content = ts.sys.readFile(fileName);
  if (content === undefined) return undefined;
  const sf = ts.createSourceFile(fileName, content, languageVersion);
  libSourceFileCache.set(fileName, sf);
  return sf;
}

/** Names a js{} block adds to the app, typed `any`: its code is emitted as is, never checked. */
function declareJsSymbols(code: string): string[] {
  const out: string[] = [];
  const bind = (name: ts.BindingName) => {
    if (ts.isIdentifier(name)) out.push(`declare let ${name.text}: any;`);
    else for (const el of name.elements) if (ts.isBindingElement(el)) bind(el.name);
  };
  for (const st of ts.createSourceFile('js-block.js', code, ts.ScriptTarget.ES2022).statements) {
    if (ts.isVariableStatement(st)) st.declarationList.declarations.forEach((d) => bind(d.name));
    else if (ts.isFunctionDeclaration(st) && st.name) out.push(`declare function ${st.name.text}(...args: any[]): any;`);
    else if (ts.isClassDeclaration(st) && st.name) out.push(`declare const ${st.name.text}: any;`);
  }
  return out;
}

function transpileTsSnippet(tsCode: string): string {
  const result = ts.transpileModule(tsCode, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      removeComments: true,
    },
  });
  return result.outputText.trim();
}

/**
 * Generates a compact, fully typed TypeScript representation of the MTRX program
 * and runs TypeScript's static type-checker when `strictTypeCheck` is enabled.
 */
export function typeCheckProgram(
  program: Program,
  options: { strictTypeCheck?: boolean; sources?: Map<string, string> } = {}
): TypeCheckResult {
  const signals = collectSignals(program);
  const knownSignalKeys = new Set(signals.keys());
  const diagnostics: MtrxDiagnostic[] = [];
  const strictTypeCheck = options.strictTypeCheck ?? true;
  const rw = (expr: string) => rewriteSignalExpr(expandTabularData(expr, program.types), knownSignalKeys);
  const rwCheck = (expr: string) => rewriteSignalExpr(expandTabularData(expr, program.types), knownSignalKeys, true);

  // Build declaration lines (.d.ts & virtual .ts header)
  const typeLines: string[] = [];
  for (const td of program.types) {
    const expanded = expandMtrxType(td.definition);
    const params = td.typeParams ? `<${expandMtrxType(td.typeParams)}>` : '';
    if (td.isInterface) {
      typeLines.push(`interface ${td.name}${params} ${expanded}`);
    } else {
      typeLines.push(`type ${td.name}${params} = ${expanded};`);
    }
  }

  for (const s of signals.values()) {
    if (s.isComputed && s.computedExpr) {
      s.transpiledComputedExpr = transpileTsSnippet(`(${rw(s.computedExpr)})`).replace(/;\s*$/, '');
    }
  }

  // Transpile compact `fn` / `afn` declarations and `ts{ ... }` / `js{ ... }` blocks to JS
  const tsFnSources: string[] = [];
  const transpiledFunctions: string[] = [];
  for (const fn of program.functions) {
    const rawExpanded = convertCompactFnToTs(fn.rawTs, fn.isAsync);
    const rewritten = rw(rawExpanded);
    const batched = !fn.isAsync ? maybeWrapBodyInBatch(rewritten) : rewritten;
    tsFnSources.push(rwCheck(rawExpanded));
    transpiledFunctions.push(transpileTsSnippet(batched));
  }

  const tsBlockSources: string[] = [];
  const jsDeclaredSymbols: string[] = [];
  const transpiledTsBlocks: string[] = [];
  for (const blk of program.tsBlocks) {
    const rewritten = rw(blk.code);
    if (blk.lang === 'ts') {
      tsBlockSources.push(rwCheck(blk.code));
      transpiledTsBlocks.push(transpileTsSnippet(rewritten));
    } else {
      // Raw js{} block: signal rewriting applied, emitted directly without TS type-error friction
      transpiledTsBlocks.push(rewritten.trim());
      // Auto-declare JS functions/vars in the virtual TS unit so TS `fn` can call them cleanly
      jsDeclaredSymbols.push(...declareJsSymbols(rewritten));
    }
  }

  const sourceText = JSON.stringify(program, (_k, v) => (v instanceof Map ? Array.from(v.values()) : v));
  const helpers = usedHelpers(sourceText, [
    ...program.functions.map((f) => /^\s*([\w$]+)/.exec(f.rawTs)?.[1] ?? ''),
    ...program.tsBlocks.flatMap((b) => declareJsSymbols(b.code).map((d) => /(?:let|function|const) ([\w$]+)/.exec(d)![1])),
  ]);

  // Build virtual TS program for full TypeScript checking
  // Where each virtual entry comes from, to report TypeScript errors at their place in the .mtrx source
  const origins = new Map<number, Origin>();
  const pushFrom = (code: string, loc: SourceLocation, raw?: string, guard?: string) => {
    origins.set(virtualLines.length, { loc, raw, skip: guard ? code.lastIndexOf(guard) + guard.length : 0 });
    virtualLines.push(code);
  };
  const virtualLines: string[] = [
    '// MTRX Virtual TypeScript Verification Unit',
    'type str = string; type num = number; type bool = boolean; type undef = undefined;',
    'interface MtrxSignal<T> { v: T; get(): T; set(nv: T): void; }',
    'declare function sig<T>(v: T): MtrxSignal<T>;',
    'declare function eff(fn: () => void): void;',
    'declare function batch<T>(fn: () => T): T;',
    'declare function toast(msg: string): void;',
    'declare function nav(route: string): void;',
    'declare function setM3Seed(hex: string): void;',
    'declare function err(sigKey: string): string;',
    'declare function valid(sigKey: string): boolean;',
    'declare function validAll(): boolean;',
    'interface MtrxApiRequest { method: string; path: string; query: Record<string, string>; params: Record<string, string>; body: any; headers: Record<string, string>; }',
    'declare function sum<T>(arr: readonly T[], pick?: (x: T) => number): number;',
    'declare function cnt<T>(arr: readonly T[], pred?: (x: T) => unknown): number;',
    'declare function grp<T>(arr: readonly T[], key: (x: T) => string, val: (x: T) => number): Record<string, number>;',
    'declare function pct(val: number, max: number): number;',
    'declare function rm<T extends { id: unknown }>(arr: readonly T[], id: unknown): T[];',
    'declare function f$(n: number): string;',
    'declare function m$(n: number, currency?: string): string;',
    'declare function has(text: unknown, query: unknown): boolean;',
    'declare function clamp(v: number, min: number, max: number): number;',
    'declare function _str(v: unknown): string;',
    'declare const $ev: any;',
    'declare const _route: MtrxSignal<string>;',
    'declare const _vw: MtrxSignal<number>;',
    'declare const _vh: MtrxSignal<number>;',
    'declare const _bp: MtrxSignal<"xs" | "sm" | "md" | "lg" | "xl">;',
    ...helpers.map((h) => h.ts),
    ...jsDeclaredSymbols,
  ];
  typeLines.forEach((line, i) => pushFrom(line, program.types[i].loc, program.types[i].definition));

  const signalDecls = new Map(program.signalInits.map((d) => [signalKey(d.signal), d]));
  for (const info of signals.values()) {
    if (info.isComputed) {
      virtualLines.push(`declare const ${info.varName}: MtrxSignal<${info.tsType}>;`);
    } else {
      const initCode = rwCheck(info.initializerJs);
      const line = `const ${info.varName}: MtrxSignal<${info.tsType}> = sig<${info.tsType}>(${initCode});`;
      const decl = signalDecls.get(info.key);
      if (decl) pushFrom(line, decl.loc, decl.initializer);
      else virtualLines.push(line);
    }
  }

  tsFnSources.forEach((src, i) => pushFrom(src, program.functions[i].loc, program.functions[i].rawTs));
  const typedBlocks = program.tsBlocks.filter((b) => b.lang === 'ts');
  tsBlockSources.forEach((src, i) => pushFrom(src, typedBlocks[i].loc, typedBlocks[i].code));

  // Validate computed expressions
  for (const comp of program.computeds) {
    const info = signals.get(signalKey(comp.signal))!;
    const exprJs = rwCheck(comp.expr);
    pushFrom(`const __comp_${info.varName}: ${info.tsType} = (${exprJs});`, comp.loc, comp.expr);
  }

  const paramList = (cmp: ComponentDecl) =>
    cmp.params.map((p) => `${p.name}: ${p.tsType ? expandMtrxType(p.tsType) : 'any'}`).join(', ');
  for (const cmp of program.components.values()) {
    pushFrom(`function __cmp_${cmp.name}(${paramList(cmp)}): void {}`, cmp.loc);
  }

  // Validate every expression of the interface. `scope`: parameters of the enclosing component.
  let checkIdx = 0;
  // `guard`: conditions of the enclosing `?(…){…}` branches, so TypeScript narrows types inside them
  const checkNodes = (nodes: NodeExpr[], scope: string, guard = '') => {
    const push = (code: string, loc: SourceLocation, raw?: string) =>
      pushFrom(`const __check_${checkIdx++} = (${scope}) => { ${guard}{ ${code} } };`, loc, raw, guard);
    const value = (expr: string, loc: SourceLocation) => push(`void (${rwCheck(expr)});`, loc, expr);
    // A bare name such as `save` is a forgotten call, but only its spelling is checked here
    const action = (code: string, loc: SourceLocation) => push(`${rwCheck(code)};`, loc, code);
    const text = (label: string | undefined, loc: SourceLocation) => {
      const expr = label && interpolationExpr(label);
      if (expr) push(`void (${rwCheck(expr)});`, loc);
    };

    const pipeline = (pipe: PipelineNode) => {
      let itemType = 'any';
      let before = '';
      const fetchOp = pipe.ops.find((o) => o.type === 'FetchOp');
      const itemOf = (t: string) => `(${t}) extends ReadonlyArray<infer _U> ? _U : ${t}`;
      if (pipe.sourceExpr) value(pipe.sourceExpr, pipe.loc);
      if (fetchOp) {
        const ep = program.endpoints.get(fetchOp.endpointId);
        if (ep?.responseType) itemType = itemOf(expandMtrxType(ep.responseType));
      } else if (pipe.sourceExpr) {
        before = `const __src = (${rwCheck(pipe.sourceExpr)}); `;
        itemType = itemOf('typeof __src');
      } else if (pipe.source) {
        const srcInfo = signals.get(signalKey(pipe.source));
        if (srcInfo && srcInfo.tsType !== 'any') itemType = itemOf(srcInfo.tsType);
      }
      const onItem = (code: string, loc: SourceLocation, raw?: string) =>
        push(`${before}((it: ${itemType}) => { ${guard}{ ${code} } });`, loc, raw);

      for (const op of pipe.ops) {
        if (op.type === 'FilterOp' || op.type === 'SortOp') onItem(`void (${rwCheck(op.expr)});`, op.loc, op.expr);
        if (op.type === 'SortOp' && op.descExpr) value(op.descExpr, op.loc);
        if (op.type === 'PageOp') value(op.expr, op.loc);
      }
      text(pipe.empty, pipe.loc);

      const checks: string[] = [];
      const element = (el: EmmetElement) => {
        const label = el.staticText !== undefined && interpolationExpr(el.staticText);
        if (el.bindProp) checks.push(`void (it.${el.bindProp});`);
        if (label) checks.push(`void (${rwCheck(label)});`);
        if (el.bindExpr) checks.push(`void (${rwCheck(el.bindExpr)});`);
        if (el.dynamicClassExpr) checks.push(`void (${rwCheck(el.dynamicClassExpr)});`);
        for (const a of el.attrs ?? []) checks.push(`void (${rwCheck(a.expr)});`);
        if (el.onClickExpr) checks.push(`${rwCheck(el.onClickExpr)};`);
        el.children.forEach(element);
      };
      const tpl = program.templates.get(pipe.branch.templateId);
      const root = pipe.branch.inline ?? tpl?.root;
      if (root) element(root);
      if (checks.length) onItem(checks.join(' '), pipe.branch.inline ? pipe.branch.loc : tpl!.loc);
    };

    const html = (node: SimpleHtmlNode, loc: SourceLocation) => {
      const values = (raw: string) => {
        for (const seg of splitReactiveCurly(raw)) if (seg.isExpr && seg.value) value(seg.value, loc);
      };
      if (node.kind === 'text') return values(node.text);
      for (const attr of node.attrs) {
        if (attr.name.startsWith('@')) action(attr.value, loc);
        else values(attr.value);
      }
      node.children.forEach((c) => html(c, loc));
    };

    for (const n of nodes) {
      switch (n.type) {
        case 'LayoutZone':
          if (n.onClick) action(n.onClick, n.loc);
          checkNodes(n.children, scope, guard);
          break;
        case 'InputNode':
          if (n.onEnter) action(n.onEnter, n.loc);
          break;
        case 'TextNode':
        case 'LogoNode':
          text(n.text, n.loc);
          break;
        case 'NavLinkNode':
        case 'SwitchNode':
        case 'SliderNode':
          text(n.label, n.loc);
          break;
        case 'ReactiveTextNode':
          value(n.expr, n.loc);
          break;
        case 'ActionBtnNode':
          if (n.signal) value(n.expr, n.loc);
          else action(n.expr, n.loc);
          text(n.label, n.loc);
          break;
        case 'ProgressNode':
          value(n.expr, n.loc);
          value(n.maxExpr, n.loc);
          text(n.label, n.loc);
          break;
        case 'ConditionalNode':
          value(n.condition, n.loc);
          checkNodes(n.children, scope, `${guard}if (${rwCheck(n.condition)}) `);
          if (n.otherwise) checkNodes(n.otherwise, scope, `${guard}if (!(${rwCheck(n.condition)})) `);
          break;
        case 'M3Node':
          for (const arg of n.args) action(arg, n.loc);
          for (const label of n.strings) text(label, n.loc);
          checkNodes(n.children, scope, guard);
          break;
        case 'HtmlBlockNode':
          for (const child of parseSimpleHtml(n.html)) html(child, n.loc);
          break;
        case 'ComponentCallNode':
          push(`__cmp_${n.name}(${n.args.map((a) => rwCheck(a)).join(', ')});`, n.loc);
          break;
        case 'PipelineNode':
          pipeline(n);
          break;
      }
    }
  };
  checkNodes(program.zones, '');
  for (const cmp of program.components.values()) checkNodes(cmp.body, paramList(cmp));

  // Transpile & TypeScript-verify co-located `api GET/POST ...` routes
  const transpiledApiRoutes: Array<{ method: string; path: string; handlerJs: string }> = [];
  program.apiRoutes.forEach((route, idx) => {
    const retType = route.responseType
      ? `: Promise<${expandMtrxType(route.responseType)}>`
      : '';
    const tsHandler = `async function __api_${idx}(req: MtrxApiRequest)${retType} ${route.handlerCode}`;
    pushFrom(tsHandler, route.loc, route.handlerCode);
    const jsHandler = transpileTsSnippet(`async function handler(req: any) ${route.handlerCode}`);
    transpiledApiRoutes.push({
      method: route.method,
      path: route.path,
      handlerJs: jsHandler,
    });
  });

  const virtualTsSource = virtualLines.join('\n');

  // Run full TypeScript semantic check if requested and program has TS annotations / blocks / types
  const hasTypeFeatures =
    program.types.length > 0 ||
    program.functions.length > 0 ||
    program.components.size > 0 ||
    program.apiRoutes.length > 0 ||
    program.tsBlocks.some((b) => b.lang === 'ts') ||
    program.signalInits.some((s) => Boolean(s.typeAnnotation)) ||
    Array.from(program.endpoints.values()).some((e) => Boolean(e.responseType));

  if (strictTypeCheck && hasTypeFeatures) {
    const tsDiags = runVirtualTsCheck(virtualTsSource);
    const starts: number[] = [];
    virtualLines.reduce((at, entry, i) => ((starts[i] = at), at + entry.length + 1), 0);
    for (const d of tsDiags) {
      let i = starts.length - 1;
      while (i > 0 && starts[i] > d.location.offset) i--;
      const origin = origins.get(i);
      // The conditions repeated in front of a check are verified once, on their own
      if (origin?.skip && d.location.offset - starts[i] < origin.skip) continue;
      diagnostics.push({
        ...d,
        message: d.message.replace(/\b_([sb])(?:_([a-zA-Z_]\w*)|(\d+))(?:\.v\b)?/g, (_, k, name, num) => (k === 's' ? '$' : '~') + (name ?? num)),
        location: origin
          ? locateInSource(virtualLines[i].slice(origin.skip ?? 0), d.location.offset - starts[i] - (origin.skip ?? 0), origin, options.sources)
          : { line: 1, column: 1, offset: 0 },
      });
    }
  }

  // Generate .d.ts output for consumers importing `.mtrx` in TypeScript projects
  const dtsLines: string[] = [
    '// Auto-generated by MTRX Compiler v2.0',
    ...typeLines.map((l) => `export ${l}`),
    'export interface MtrxMountedApp {',
    '  unmount(): void;',
    '  signals: Record<string, { get(): unknown; set(v: unknown): void }>;',
    '}',
    'export declare function mount(target: HTMLElement | string): MtrxMountedApp;',
    'export default mount;',
  ];

  return {
    signals,
    knownSignalKeys,
    diagnostics,
    transpiledTsBlocks,
    transpiledFunctions,
    transpiledApiRoutes,
    dtsOutput: dtsLines.join('\n') + '\n',
    virtualTsSource,
    helpers,
  };
}

interface Origin {
  loc: SourceLocation;
  /** Source text the entry was generated from, when it is copied verbatim from the .mtrx file. */
  raw?: string;
  /** Length of the added conditions, which come from elsewhere in the source */
  skip?: number;
}

/** Maps a position in generated TypeScript back to the .mtrx code it was generated from. */
function locateInSource(code: string, at: number, origin: Origin, sources?: Map<string, string>): SourceLocation {
  const { loc, raw } = origin;
  const source = sources?.get(loc.file ?? '');
  if (source === undefined) return loc;

  const rawAt = raw ? source.indexOf(raw, loc.offset) : -1;
  const from = rawAt === -1 ? loc.offset : rawAt;
  const text = rawAt === -1 ? source.slice(from, from + 2000) : raw!;

  // Generated code only adds text around the original, so lines are matched from the end.
  const lineFromEnd = code.slice(at).split('\n').length;
  const lines = text.split('\n');
  const lineIdx = rawAt === -1 ? -1 : lines.length - lineFromEnd;
  const lineStart = lineIdx >= 0 ? lines.slice(0, lineIdx).join('\n').length + (lineIdx ? 1 : 0) : 0;

  const word = /^[\w$]+/.exec(code.slice(at))?.[0] ?? '';
  let hit = -1;
  if (word) {
    const toSource = (w: string) => w.replace(/^_([sb])_?(\w+)$/, (_, k, id) => (k === 's' ? '$' : '~') + id);
    const occurrences = (hay: string, w: string) =>
      [...hay.matchAll(new RegExp(`(?<![\\w$])${w.replace(/[$~]/g, '\\$&')}(?![\\w$])`, 'g'))].map((m) => m.index!);
    const all = occurrences(text, toSource(word));
    const codeLineStart = code.lastIndexOf('\n', at - 1) + 1;
    if (lineIdx >= 0) {
      const lineEnd = lineStart + lines[lineIdx].length;
      const onLine = all.filter((p) => p >= lineStart && p < lineEnd);
      const before = occurrences(code.slice(codeLineStart, at), word).length;
      hit = onLine[Math.min(before, onLine.length - 1)] ?? -1;
    }
    if (hit === -1 && all.length) hit = all[Math.min(occurrences(code.slice(0, at), word).length, all.length - 1)];
  }
  const literal = /^(["'`]).*?\1/.exec(code.slice(at))?.[0];
  if (hit === -1 && literal) hit = text.indexOf(literal, lineStart);
  if (hit === -1 && rawAt === -1) return loc;
  if (hit === -1) hit = lineStart + /^\s*/.exec(text.slice(lineStart))![0].length;

  const offset = from + hit;
  const before = source.slice(0, offset);
  const out: SourceLocation = {
    line: before.split('\n').length,
    column: offset - before.lastIndexOf('\n'),
    offset,
  };
  if (loc.file) out.file = loc.file;
  return out;
}

function convertCompactFnToTs(raw: string, isAsync = false): string {
  const kw = isAsync ? 'async function' : 'function';
  // Find parameter list start `(` skipping optional generic `<T, K extends string>`
  let angleDepth = 0;
  let parenIdx = -1;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '<') angleDepth++;
    else if (raw[i] === '>' && angleDepth > 0) angleDepth--;
    else if (raw[i] === '(' && angleDepth === 0) {
      parenIdx = i;
      break;
    }
  }
  if (parenIdx === -1) return `${kw} ${raw}`;

  const headerRaw = raw.slice(0, parenIdx).trim();
  // Expand short type aliases inside generic constraints `<T, K extends str>` -> `<T, K extends string>`
  const ltIdx = headerRaw.indexOf('<');
  const headerExpanded =
    ltIdx === -1
      ? headerRaw
      : headerRaw.slice(0, ltIdx) + expandMtrxType(headerRaw.slice(ltIdx));

  // Walk matching `)`
  let depth = 0;
  let closeParen = parenIdx;
  for (let i = parenIdx; i < raw.length; i++) {
    if (raw[i] === '(') depth++;
    else if (raw[i] === ')') {
      depth--;
      if (depth === 0) {
        closeParen = i;
        break;
      }
    }
  }

  const paramsRaw = raw.slice(parenIdx + 1, closeParen);
  const paramsExpanded = expandParamListTypes(paramsRaw);
  const afterParen = raw.slice(closeParen + 1).trim();

  // Check if arrow `=>` or block `{`
  const arrowIdx = findTopLevelArrow(afterParen);
  if (arrowIdx !== -1) {
    const retType = expandMtrxType(afterParen.slice(0, arrowIdx).trim());
    const body = afterParen.slice(arrowIdx + 2).trim();
    const fnBody = body.startsWith('{') ? body : `{ return ${body}; }`;
    return `${kw} ${headerExpanded}(${paramsExpanded})${retType} ${fnBody}`;
  }

  const braceIdx = afterParen.indexOf('{');
  if (braceIdx !== -1) {
    const retType = expandMtrxType(afterParen.slice(0, braceIdx).trim());
    const body = afterParen.slice(braceIdx);
    return `${kw} ${headerExpanded}(${paramsExpanded})${retType} ${body}`;
  }

  return `${kw} ${headerExpanded}(${paramsExpanded}) { ${afterParen} }`;
}

/**
 * Automatically wraps synchronous multi-signal mutation functions in `batch(() => { ... })`
 * so complex state updates trigger a single coalesced reactive DOM update without boilerplate.
 */
function maybeWrapBodyInBatch(fnTs: string): string {
  const setMatches = fnTs.match(/_[sb](?:_[a-zA-Z0-9_]+|\d+)\.set\(/g);
  if (!setMatches || setMatches.length < 2) return fnTs;
  const openBrace = fnTs.indexOf('{');
  const closeBrace = fnTs.lastIndexOf('}');
  if (openBrace === -1 || closeBrace <= openBrace) return fnTs;
  const head = fnTs.slice(0, openBrace + 1);
  const inner = fnTs.slice(openBrace + 1, closeBrace);
  return `${head} return batch(() => {${inner}}); }`;
}

function expandParamListTypes(paramsRaw: string): string {
  if (!paramsRaw.trim()) return '';
  // Split parameters at top-level commas and expand each `: Type` annotation
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < paramsRaw.length; i++) {
    const ch = paramsRaw[i];
    if (ch === '(' || ch === '[' || ch === '{' || ch === '<') depth++;
    else if (ch === ')' || ch === ']' || ch === '}' || ch === '>') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      parts.push(paramsRaw.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(paramsRaw.slice(start));

  return parts
    .map((p) => {
      const colonIdx = p.indexOf(':');
      if (colonIdx === -1) return p;
      const head = p.slice(0, colonIdx + 1);
      const rest = p.slice(colonIdx + 1);
      const eqIdx = rest.indexOf('=');
      if (eqIdx === -1) return head + expandMtrxType(rest);
      return head + expandMtrxType(rest.slice(0, eqIdx)) + rest.slice(eqIdx);
    })
    .join(',');
}

function findTopLevelArrow(s: string): number {
  let depth = 0;
  for (let i = 0; i < s.length - 1; i++) {
    const ch = s[i];
    if (ch === '(' || ch === '<' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === '>' || ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
    if (depth === 0 && ch === '=' && s[i + 1] === '>') return i;
  }
  return -1;
}

function runVirtualTsCheck(virtualSource: string): MtrxDiagnostic[] {
  const virtualFile = '__mtrx_virtual__.ts';
  const compilerOptions: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    strict: true,
    noImplicitAny: false, // Untyped v1.0 signals default to any
    skipLibCheck: true,
    noEmit: true,
    lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
  };

  const defaultHost = ts.createCompilerHost(compilerOptions);
  const virtualSf = ts.createSourceFile(virtualFile, virtualSource, ts.ScriptTarget.ES2022);

  const customHost: ts.CompilerHost = {
    ...defaultHost,
    getSourceFile(fileName, languageVersion) {
      if (fileName === virtualFile) return virtualSf;
      return getCachedLibSourceFile(fileName, languageVersion);
    },
    fileExists(fileName) {
      if (fileName === virtualFile) return true;
      return defaultHost.fileExists(fileName);
    },
    readFile(fileName) {
      if (fileName === virtualFile) return virtualSource;
      return defaultHost.readFile(fileName);
    },
    writeFile: () => {},
  };

  const program = ts.createProgram([virtualFile], compilerOptions, customHost);
  const rawDiags = ts.getPreEmitDiagnostics(program, virtualSf);

  return rawDiags.map((d) => {
    const message = ts.flattenDiagnosticMessageText(d.messageText, '\n');
    let line = 1;
    let column = 1;
    if (d.file && d.start !== undefined) {
      const pos = d.file.getLineAndCharacterOfPosition(d.start);
      line = pos.line + 1;
      column = pos.character + 1;
    }
    return {
      code: `MTRX_TS_${d.code}`,
      severity: d.category === ts.DiagnosticCategory.Warning ? 'warning' : 'error',
      message,
      location: { line, column, offset: d.start ?? 0 },
    };
  });
}
