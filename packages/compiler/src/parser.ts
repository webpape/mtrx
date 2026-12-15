import { MtrxLexer, lexMtrx } from './lexer.js';
import {
  ActionBtnNode,
  ApiRouteDecl,
  ChipsNode,
  ComponentCallNode,
  ComponentDecl,
  ComponentParam,
  ComputedDecl,
  ConditionalNode,
  CssBlockDecl,
  EmmetElement,
  EndpointDecl,
  FunctionDecl,
  HtmlBlockNode,
  HttpMethod,
  InputNode,
  LayoutZone,
  LogoNode,
  M3Node,
  MtrxDiagnostic,
  NavLinkNode,
  NavReuseNode,
  NodeExpr,
  PersistTarget,
  PipeOp,
  PipelineNode,
  Program,
  ProgressNode,
  ReactiveTextNode,
  RenderBranch,
  SignalInitDecl,
  SignalPersist,
  SignalRef,
  SignalValidator,
  SliderNode,
  SourceLocation,
  SwitchNode,
  TableColumn,
  TemplateDecl,
  TextNode,
  ThemeDecl,
  ToggleThemeNode,
  Token,
  TokenType,
  TsBlockDecl,
  TypeDecl,
  UseDecl,
  ZoneTag,
} from './tokens.js';
import { interpolationExpr } from './interpolate.js';

export interface ParseResult {
  program: Program;
  diagnostics: MtrxDiagnostic[];
}

const VALID_ZONES = new Set<string>(['H', 'M', 'A', 'F', 'V', 'N', 'D', 'B', 'O', 'K', 'G']);

export class MtrxParser {
  private readonly source: string;
  private readonly tokens: Token[];
  private readonly diagnostics: MtrxDiagnostic[];
  private pos = 0;

  // References to validate after full parse (skipped for multi-file fragments until merged)
  private readonly referencedEndpoints: Array<{ id: number; loc: SourceLocation }> = [];
  private readonly referencedTemplates: Array<{ id: number; loc: SourceLocation }> = [];
  private readonly referencedComponents: Array<{ name: string; loc: SourceLocation }> = [];
  private readonly skipRefValidation: boolean;

  constructor(
    source: string,
    tokens: Token[],
    initialDiagnostics: MtrxDiagnostic[] = [],
    options: { skipRefValidation?: boolean } = {}
  ) {
    this.source = source;
    this.tokens = tokens;
    this.diagnostics = [...initialDiagnostics];
    this.skipRefValidation = options.skipRefValidation ?? false;
  }

  public parse(): ParseResult {
    const program: Program = {
      type: 'Program',
      uses: [],
      themes: [],
      cssBlocks: [],
      types: [],
      signalInits: [],
      computeds: [],
      functions: [],
      tsBlocks: [],
      components: new Map(),
      apiRoutes: [],
      zones: [],
      endpoints: new Map(),
      templates: new Map(),
    };

    while (!this.isEOF()) {
      const tok = this.peek();

      // `;` may separate any two declarations
      if (tok.type === TokenType.RAW_EXPR && tok.value === ';') {
        this.advance();
        continue;
      }

      // Theme declaration (@<id>{...}) OR Responsive CSS shorthand (@w<768{...}, @h<600{...}, @c>=500{...})
      if (tok.type === TokenType.AT) {
        const next = this.peekAt(1);
        if (next?.type === TokenType.IDENT && next.value.startsWith('__resp__:')) {
          const cssBlock = this.parseResponsiveCssDecl();
          if (cssBlock) program.cssBlocks.push(cssBlock);
        } else {
          const theme = this.parseThemeDecl();
          if (theme) program.themes.push(theme);
        }
        continue;
      }

      // Library import directive: `use m3e` or `use m3e{seed:#6750a4}`
      if (tok.type === TokenType.IDENT && tok.value === 'use') {
        const useDecl = this.parseUseDecl();
        if (useDecl) program.uses.push(useDecl);
        continue;
      }

      // Native CSS block: css{ ... }
      if (tok.type === TokenType.IDENT && tok.value === 'css') {
        const cssBlock = this.parseCssBlockDecl();
        if (cssBlock) program.cssBlocks.push(cssBlock);
        continue;
      }

      // Top-level HTML block: html{ ... } (wrapped in non-blocking display:contents group so it never overlaps grid-area: m!)
      if (tok.type === TokenType.IDENT && tok.value === 'html') {
        const htmlNode = this.parseHtmlBlockNode();
        if (htmlNode) {
          program.zones.push({
            type: 'LayoutZone',
            tag: 'G',
            classes: ['mtrx-contents'],
            children: [htmlNode],
            loc: htmlNode.loc,
          });
        }
        continue;
      }

      // Layout zone / Mobile primitive: [H ...], [V/home ...], [D~2"Menu" ...], [B~3"Add" ...], etc.
      if (tok.type === TokenType.LBRACKET) {
        const zone = this.parseLayoutZone();
        if (zone) program.zones.push(zone);
        continue;
      }

      // Template declaration: §[<id>]:{...} or #[<id>]:{...}
      if (tok.type === TokenType.SECTION || tok.type === TokenType.HASH) {
        const tpl = this.parseTemplateDecl();
        if (tpl) program.templates.set(tpl.id, tpl);
        continue;
      }

      // Endpoint declaration: <id>[<Type>]:"<url>"
      if (tok.type === TokenType.NUMBER) {
        const ep = this.parseEndpointDecl();
        if (ep) program.endpoints.set(ep.id, ep);
        continue;
      }

      // Top-level Signal declaration: $<n>[:Type]=init or ~<n>[:Type]=init
      if (tok.type === TokenType.DOLLAR || tok.type === TokenType.TILDE) {
        const init = this.parseSignalInitDecl();
        if (init) program.signalInits.push(init);
        continue;
      }

      // Top-level Computed signal: =$<n>[:Type]=(expr)
      if (tok.type === TokenType.EQUALS) {
        const comp = this.parseComputedDecl();
        if (comp) program.computeds.push(comp);
        continue;
      }

      // TypeScript Type/Interface declaration: T Name{...} or T Name=...
      if (tok.type === TokenType.IDENT && tok.value === 'T') {
        const td = this.parseTypeDecl();
        if (td) program.types.push(td);
        continue;
      }

      // Reusable typed component declaration: C Name(a:str, b:num){ ... }
      if (tok.type === TokenType.IDENT && tok.value === 'C') {
        const comp = this.parseComponentDecl();
        if (comp) program.components.set(comp.name, comp);
        continue;
      }

      // Co-located full-stack API route: api GET /api/items<Item[]> => { ... }
      if (tok.type === TokenType.IDENT && tok.value === 'api') {
        const route = this.parseApiRouteDecl();
        if (route) program.apiRoutes.push(route);
        continue;
      }

      // Embedded TypeScript or JavaScript block: ts{ ... } or js{ ... }
      if (tok.type === TokenType.IDENT && (tok.value === 'ts' || tok.value === 'js')) {
        const block = this.parseTsBlockDecl(tok.value);
        if (block) program.tsBlocks.push(block);
        continue;
      }

      // Compact typed sync or async function declaration: fn name(...) / afn name(...)
      if (tok.type === TokenType.IDENT && (tok.value === 'fn' || tok.value === 'afn')) {
        const fnDecl = this.parseFunctionDecl(tok.value === 'afn');
        if (fnDecl) program.functions.push(fnDecl);
        continue;
      }

      // Unexpected top-level token
      this.error(
        'MTRX_PARSE_001',
        `Unexpected top-level token '${tok.value || tok.type}'`,
        tok.loc
      );
      this.advance();
    }

    // Cross-reference validation (skipped on raw fragment parse when multi-file imports exist)
    if (!this.skipRefValidation && !program.uses.some((u) => u.isFileImport)) {
      for (const ref of this.referencedEndpoints) {
        if (!program.endpoints.has(ref.id)) {
          this.error(
            'MTRX_PARSE_E_ENDPOINT',
            `Referenced endpoint '${ref.id}' is not declared`,
            ref.loc,
            `Add an endpoint declaration such as: ${ref.id}:"https://api.example.com/..."`
          );
        }
      }

      for (const ref of this.referencedTemplates) {
        if (!program.templates.has(ref.id)) {
          const label = ref.id === 0 ? '§' : `§${ref.id}`;
          this.error(
            'MTRX_PARSE_E_TEMPLATE',
            `Referenced template '${label}' is not declared`,
            ref.loc,
            `Add a template declaration such as: ${label}:{article.card>h3:.title}`
          );
        }
      }

      for (const ref of this.referencedComponents) {
        if (!program.components.has(ref.name)) {
          this.error(
            'MTRX_PARSE_E_COMPONENT',
            `Referenced component '<${ref.name}>' is not declared`,
            ref.loc,
            `Declare it with C ${ref.name}(...){ ... } or import it with use "./${ref.name.toLowerCase()}.mtrx"`
          );
        }
      }
    }

    return { program, diagnostics: this.diagnostics };
  }

  // ==========================================================================
  // Top-level declarations
  // ==========================================================================

  private parseThemeDecl(): ThemeDecl | null {
    const start = this.expect(TokenType.AT);
    if (!start) return null;

    const idTok = this.expect(TokenType.NUMBER, 'Expected theme numeric id after @');
    if (!idTok) return null;

    const lbrace = this.expect(TokenType.LBRACE, 'Expected "{" to open theme properties');
    if (!lbrace) return null;

    const { content, endOffset, closed } = MtrxLexer.extractBalanced(
      this.source,
      lbrace.loc.offset,
      '{',
      '}'
    );
    if (!closed) {
      this.error('MTRX_PARSE_002', 'Unterminated theme block "{"', lbrace.loc);
      return null;
    }
    this.syncToOffset(endOffset);

    const props: Record<string, string> = {};
    // Split on top-level commas (not inside rgb()/rgba()/hsl())
    const entries = splitTopLevel(content, ',');
    for (const entry of entries) {
      const trimmed = entry.trim();
      if (!trimmed) continue;
      const colonIdx = trimmed.indexOf(':');
      if (colonIdx === -1) {
        this.error(
          'MTRX_PARSE_003',
          `Invalid theme property '${trimmed}', expected key:value`,
          lbrace.loc
        );
        continue;
      }
      const key = trimmed.slice(0, colonIdx).trim();
      const val = trimmed.slice(colonIdx + 1).trim();
      if (key && val) {
        props[key] = val;
      }
    }

    return {
      type: 'ThemeDecl',
      id: parseInt(idTok.value, 10),
      props,
      loc: start.loc,
    };
  }

  private parseTypeDecl(): TypeDecl | null {
    const start = this.advance(); // 'T'
    const nameTok = this.expect(TokenType.IDENT, 'Expected type name after T');
    if (!nameTok) return null;

    let typeParams: string | undefined;
    if (this.check(TokenType.LT)) {
      const ltTok = this.peek();
      const { content, endOffset, closed } = extractBalancedAngles(
        this.source,
        ltTok.loc.offset
      );
      if (!closed) {
        this.error('MTRX_PARSE_010', 'Unterminated generic type parameters "<...>"', ltTok.loc);
        return null;
      }
      typeParams = content.trim();
      this.syncToOffset(endOffset);
    }

    if (this.check(TokenType.LBRACE)) {
      const braceTok = this.peek();
      const { content, endOffset, closed } = MtrxLexer.extractBalanced(
        this.source,
        braceTok.loc.offset,
        '{',
        '}'
      );
      if (!closed) {
        this.error('MTRX_PARSE_011', `Unterminated type body for '${nameTok.value}'`, braceTok.loc);
        return null;
      }
      this.syncToOffset(endOffset);
      return {
        type: 'TypeDecl',
        name: nameTok.value,
        typeParams,
        definition: `{${content}}`,
        isInterface: true,
        loc: start.loc,
      };
    }

    if (this.check(TokenType.EQUALS)) {
      const eqTok = this.advance();
      const { expr, endOffset } = scanTypeOrValueExpr(this.source, eqTok.loc.offset + 1);
      this.syncToOffset(endOffset);
      return {
        type: 'TypeDecl',
        name: nameTok.value,
        typeParams,
        definition: expr.trim(),
        isInterface: false,
        loc: start.loc,
      };
    }

    this.error(
      'MTRX_PARSE_012',
      `Expected "{" or "=" in type declaration '${nameTok.value}'`,
      this.peek().loc
    );
    return null;
  }

  private parseResponsiveCssDecl(): CssBlockDecl | null {
    const start = this.advance(); // '@'
    const specTok = this.advance(); // '__resp__:w<768&h<600'
    const rawExpr = specTok.value.slice('__resp__:'.length);
    const bodyTok = this.expect(TokenType.RAW_EXPR, 'Expected "{ ... }" body for responsive block');
    if (!bodyTok) return null;

    const mediaQuery = compileResponsiveQuery(rawExpr);
    if (!mediaQuery) {
      this.error(
        'MTRX_PARSE_031',
        `Invalid responsive viewport condition '@${rawExpr}'`,
        specTok.loc,
        'Examples: @w<768{...}, @w>=1024{...}, @h<600{...}, @w>=768&h>=600{...}, @c>=500{...}'
      );
      return null;
    }

    return {
      type: 'CssBlockDecl',
      mediaQuery,
      css: bodyTok.value.trim(),
      loc: start.loc,
    };
  }

  private parseUseDecl(): UseDecl | null {
    const start = this.advance(); // 'use'

    // File import: `use "./components/card.mtrx"`
    if (this.check(TokenType.STRING)) {
      const pathTok = this.advance();
      return {
        type: 'UseDecl',
        lib: pathTok.value,
        isFileImport: true,
        options: {},
        loc: start.loc,
      };
    }

    const libTok = this.expect(TokenType.IDENT, 'Expected library name or file path after use (e.g. use m3e or use "./card.mtrx")');
    if (!libTok) return null;

    const options: Record<string, string> = {};
    if (this.check(TokenType.LBRACE)) {
      const lbrace = this.advance();
      const { content, endOffset, closed } = MtrxLexer.extractBalanced(
        this.source,
        lbrace.loc.offset,
        '{',
        '}'
      );
      if (!closed) {
        this.error('MTRX_PARSE_032', 'Unterminated options block in use directive', lbrace.loc);
        return null;
      }
      this.syncToOffset(endOffset);
      for (const entry of splitTopLevel(content, ',')) {
        const t = entry.trim();
        const ci = t.indexOf(':');
        if (ci !== -1) {
          options[t.slice(0, ci).trim()] = t.slice(ci + 1).trim().replace(/^["']|["']$/g, '');
        }
      }
    }

    return { type: 'UseDecl', lib: libTok.value, isFileImport: false, options, loc: start.loc };
  }

  private parseComponentDecl(): ComponentDecl | null {
    const start = this.advance(); // 'C'
    const nameTok = this.expect(TokenType.IDENT, 'Expected component name after C');
    if (!nameTok) return null;

    const params: ComponentParam[] = [];
    if (this.check(TokenType.LPAREN)) {
      const lp = this.peek();
      const { content, endOffset, closed } = MtrxLexer.extractBalanced(
        this.source,
        lp.loc.offset,
        '(',
        ')'
      );
      if (!closed) {
        this.error('MTRX_PARSE_033', `Unterminated parameter list for component '${nameTok.value}'`, lp.loc);
        return null;
      }
      this.syncToOffset(endOffset);
      for (const rawParam of splitTopLevel(content, ',')) {
        const t = rawParam.trim();
        if (!t) continue;
        const ci = t.indexOf(':');
        if (ci === -1) {
          params.push({ name: t });
        } else {
          params.push({ name: t.slice(0, ci).trim(), tsType: t.slice(ci + 1).trim() });
        }
      }
    }

    if (!this.expect(TokenType.LBRACE, `Expected "{" to open component '${nameTok.value}' body`)) return null;
    const body: NodeExpr[] = [];
    while (!this.isEOF() && !this.check(TokenType.RBRACE)) {
      const child = this.parseNodeExpr();
      if (child) body.push(child);
      else if (!this.check(TokenType.RBRACE)) this.advance();
    }
    this.expect(TokenType.RBRACE, `Expected "}" to close component '${nameTok.value}'`);

    return {
      type: 'ComponentDecl',
      name: nameTok.value,
      params,
      body,
      loc: start.loc,
    };
  }

  private parseApiRouteDecl(): ApiRouteDecl | null {
    const start = this.advance(); // 'api'
    const methodTok = this.expect(TokenType.IDENT, 'Expected HTTP method (GET, POST, PUT, PATCH, DELETE) after api');
    if (!methodTok) return null;
    const method = methodTok.value.toUpperCase() as HttpMethod;
    if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      this.error('MTRX_PARSE_034', `Invalid HTTP method '${methodTok.value}' in api route`, methodTok.loc);
      return null;
    }

    // Read route path: either string `"/api/items"` or bare `/api/items/:id`
    let routePath = '';
    if (this.check(TokenType.STRING)) {
      routePath = this.advance().value;
    } else if (this.check(TokenType.SLASH)) {
      const pStart = this.peek().loc.offset;
      let i = pStart;
      while (i < this.source.length && !/[\s<={]/.test(this.source[i])) i++;
      routePath = this.source.slice(pStart, i);
      this.syncToOffset(i);
    } else {
      this.error('MTRX_PARSE_035', 'Expected route path starting with "/" after HTTP method', this.peek().loc);
      return null;
    }

    let responseType: string | undefined;
    if (this.check(TokenType.LT)) {
      const ltTok = this.peek();
      const { content, endOffset, closed } = extractBalancedAngles(this.source, ltTok.loc.offset);
      if (!closed) {
        this.error('MTRX_PARSE_036', 'Unterminated response type "<...>" on api route', ltTok.loc);
        return null;
      }
      responseType = content.trim();
      this.syncToOffset(endOffset);
    }

    // Expect `=>`
    if (!this.expect(TokenType.EQUALS, 'Expected "=>" before api route handler')) return null;
    if (!this.expect(TokenType.GT, 'Expected ">" to complete "=>" on api route')) return null;

    let handlerCode = '';
    if (this.check(TokenType.LBRACE)) {
      const lb = this.peek();
      const { content, endOffset, closed } = MtrxLexer.extractBalanced(this.source, lb.loc.offset, '{', '}');
      if (!closed) {
        this.error('MTRX_PARSE_037', 'Unterminated "{ ... }" handler in api route', lb.loc);
        return null;
      }
      handlerCode = `{${content}}`;
      this.syncToOffset(endOffset);
    } else {
      const curOff = this.peek().loc.offset;
      const res = scanTypeOrValueExpr(this.source, curOff);
      handlerCode = `{ return (${res.expr.trim()}); }`;
      this.syncToOffset(res.endOffset);
    }

    return {
      type: 'ApiRouteDecl',
      method,
      path: routePath,
      responseType,
      handlerCode,
      loc: start.loc,
    };
  }

  private parseCssBlockDecl(): CssBlockDecl | null {
    const start = this.advance(); // 'css'
    const bodyTok = this.expect(TokenType.RAW_EXPR, 'Expected "{ ... }" after css');
    if (!bodyTok) return null;
    return {
      type: 'CssBlockDecl',
      css: bodyTok.value.trim(),
      loc: start.loc,
    };
  }

  private parseHtmlBlockNode(): HtmlBlockNode | null {
    const start = this.advance(); // 'html'
    const bodyTok = this.expect(TokenType.RAW_EXPR, 'Expected "{ ... }" after html');
    if (!bodyTok) return null;
    return {
      type: 'HtmlBlockNode',
      html: bodyTok.value.trim(),
      loc: start.loc,
    };
  }

  private parseTsBlockDecl(lang: 'ts' | 'js' = 'ts'): TsBlockDecl | null {
    const start = this.advance(); // 'ts' or 'js'
    if (this.check(TokenType.RAW_EXPR)) {
      const bodyTok = this.advance();
      return {
        type: 'TsBlockDecl',
        code: bodyTok.value,
        lang,
        loc: start.loc,
      };
    }
    const lbrace = this.expect(TokenType.LBRACE, `Expected "{" after ${lang}`);
    if (!lbrace) return null;

    const { content, endOffset, closed } = MtrxLexer.extractBalanced(
      this.source,
      lbrace.loc.offset,
      '{',
      '}'
    );
    if (!closed) {
      this.error('MTRX_PARSE_013', `Unterminated ${lang}{ ... } block`, lbrace.loc);
      return null;
    }
    this.syncToOffset(endOffset);
    return {
      type: 'TsBlockDecl',
      code: content,
      lang,
      loc: start.loc,
    };
  }

  private parseFunctionDecl(isAsync = false): FunctionDecl | null {
    const start = this.advance(); // 'fn' or 'afn'
    const nameTok = this.expect(TokenType.IDENT, `Expected function name after ${isAsync ? 'afn' : 'fn'}`);
    if (!nameTok) return null;

    // Read from nameTok to end of function (supports generics <T>, balanced `{...}` body or `=> expr`)
    const { raw, endOffset } = scanFunctionBody(this.source, nameTok.loc.offset);
    this.syncToOffset(endOffset);
    return {
      type: 'FunctionDecl',
      name: nameTok.value,
      isAsync,
      rawTs: raw.trim(),
      loc: start.loc,
    };
  }

  private parseSignalInitDecl(): SignalInitDecl | null {
    const sig = this.parseSignalRef();
    if (!sig) return null;

    // Optional 1-operator persistence: `$4@local`, `$4@local("key")`, `$4@idb`, `~1@url("dark")`
    let persist: SignalPersist | undefined;
    if (this.check(TokenType.AT)) {
      this.advance();
      const targetTok = this.expect(TokenType.IDENT, 'Expected persistence target (local, idb, url) after @');
      if (targetTok && (targetTok.value === 'local' || targetTok.value === 'idb' || targetTok.value === 'url')) {
        let key: string | undefined;
        if (this.check(TokenType.LPAREN)) {
          this.advance();
          const keyTok = this.expect(TokenType.STRING, 'Expected string key inside @persist("key")');
          if (keyTok) key = keyTok.value;
          this.expect(TokenType.RPAREN, 'Expected ")" after persistence key');
        }
        persist = { target: targetTok.value as PersistTarget, key };
      } else if (targetTok) {
        this.error('MTRX_PARSE_038', `Unknown persistence target '@${targetTok.value}' (use local, idb, or url)`, targetTok.loc);
      }
    }

    let typeAnnotation: string | undefined;
    let validator: SignalValidator | undefined;

    if (this.check(TokenType.COLON)) {
      const colonTok = this.advance();
      const eqPos = findTopLevelChar(this.source, colonTok.loc.offset + 1, '=');
      if (eqPos === -1) {
        this.error('MTRX_PARSE_014', 'Expected "=" after signal type annotation', colonTok.loc);
        return null;
      }
      const rawTypeSpec = this.source.slice(colonTok.loc.offset + 1, eqPos).trim();
      const extracted = extractTypeAndValidator(rawTypeSpec);
      typeAnnotation = extracted.tsType || undefined;
      validator = extracted.validator;
      this.syncToOffset(eqPos);
    } else if (this.check(TokenType.LT)) {
      const ltTok = this.peek();
      const { content, endOffset, closed } = extractBalancedAngles(
        this.source,
        ltTok.loc.offset
      );
      if (!closed) {
        this.error('MTRX_PARSE_015', 'Unterminated signal generic type "<...>"', ltTok.loc);
        return null;
      }
      typeAnnotation = content.trim();
      this.syncToOffset(endOffset);
    }

    // Also allow standalone validation brackets without explicit type: `$8[min=3,req]=""`
    if (this.check(TokenType.LBRACKET)) {
      const lb = this.peek();
      const { content, endOffset, closed } = MtrxLexer.extractBalanced(this.source, lb.loc.offset, '[', ']');
      if (closed) {
        validator = parseValidatorSpec(content);
        this.syncToOffset(endOffset);
      }
    }

    const eqTok = this.expect(TokenType.EQUALS, 'Expected "=" in signal initialization');
    if (!eqTok) return null;

    const { expr, endOffset } = scanInitializerExpr(this.source, eqTok.loc.offset + 1);
    this.syncToOffset(endOffset);
    return {
      type: 'SignalInitDecl',
      signal: sig,
      typeAnnotation,
      persist,
      validator,
      initializer: expr.trim(),
      loc: sig.loc,
    };
  }

  private parseComputedDecl(): ComputedDecl | null {
    const start = this.advance(); // '='
    const sig = this.parseSignalRef();
    if (!sig) return null;

    let typeAnnotation: string | undefined;
    if (this.check(TokenType.COLON)) {
      const colonTok = this.advance();
      const eqPos = findTopLevelChar(this.source, colonTok.loc.offset + 1, '=');
      if (eqPos === -1) {
        this.error('MTRX_PARSE_016', 'Expected "=" in computed signal declaration', colonTok.loc);
        return null;
      }
      typeAnnotation = this.source.slice(colonTok.loc.offset + 1, eqPos).trim();
      this.syncToOffset(eqPos);
    }

    const eqTok = this.expect(TokenType.EQUALS, 'Expected "=" in computed signal');
    if (!eqTok) return null;

    if (this.check(TokenType.LPAREN)) {
      const lp = this.peek();
      const { content, endOffset, closed } = MtrxLexer.extractBalanced(
        this.source,
        lp.loc.offset,
        '(',
        ')'
      );
      if (!closed) {
        this.error('MTRX_PARSE_017', 'Unterminated computed expression "(...)"', lp.loc);
        return null;
      }
      this.syncToOffset(endOffset);
      return {
        type: 'ComputedDecl',
        signal: sig,
        typeAnnotation,
        expr: content.trim(),
        loc: start.loc,
      };
    }

    const { expr, endOffset } = scanInitializerExpr(this.source, eqTok.loc.offset + 1);
    this.syncToOffset(endOffset);
    return {
      type: 'ComputedDecl',
      signal: sig,
      typeAnnotation,
      expr: expr.trim(),
      loc: start.loc,
    };
  }

  private parseEndpointDecl(): EndpointDecl | null {
    const idTok = this.advance(); // NUMBER
    let responseType: string | undefined;

    // Optional typed endpoint: 0<Item[]>:"https://..."
    if (this.check(TokenType.LT)) {
      const ltTok = this.peek();
      const { content, endOffset, closed } = extractBalancedAngles(
        this.source,
        ltTok.loc.offset
      );
      if (!closed) {
        this.error('MTRX_PARSE_018', 'Unterminated endpoint response type "<...>"', ltTok.loc);
        return null;
      }
      responseType = content.trim();
      this.syncToOffset(endOffset);
    }

    if (!this.expect(TokenType.COLON, 'Expected ":" after endpoint id')) return null;
    const urlTok = this.expect(TokenType.STRING, 'Expected endpoint URL string');
    if (!urlTok) return null;

    return {
      type: 'EndpointDecl',
      id: parseInt(idTok.value, 10),
      url: urlTok.value,
      responseType,
      loc: idTok.loc,
    };
  }

  private parseTemplateDecl(): TemplateDecl | null {
    const start = this.advance(); // § or #
    let id = 0;
    if (this.check(TokenType.NUMBER)) {
      id = parseInt(this.advance().value, 10);
    }

    if (!this.expect(TokenType.COLON, 'Expected ":" after template symbol')) return null;
    const lbrace = this.expect(TokenType.LBRACE, 'Expected "{" to open template');
    if (!lbrace) return null;

    const { content, endOffset, closed } = MtrxLexer.extractBalanced(
      this.source,
      lbrace.loc.offset,
      '{',
      '}'
    );
    if (!closed) {
      this.error('MTRX_PARSE_019', 'Unterminated template block "{"', lbrace.loc);
      return null;
    }
    this.syncToOffset(endOffset);

    const root = this.parseEmmetTree(content.trim(), lbrace.loc);
    if (!root) return null;

    return {
      type: 'TemplateDecl',
      id,
      root,
      loc: start.loc,
    };
  }

  // ==========================================================================
  // Layout Zones & Mobile/SPA Primitives
  // ==========================================================================

  private parseLayoutZone(): LayoutZone | null {
    const start = this.expect(TokenType.LBRACKET);
    if (!start) return null;

    // `[.card ...]` is short for `[G.card ...]`, and `[[...] ...]` for `[G [...] ...]`
    // `[.title"x" .muted"y"]`: classes glued to a string are a text block, so the group itself is anonymous
    const anonymous = /^\[\s*(\.[\w-]+)+["']/.test(this.source.slice(start.loc.offset, start.loc.offset + 200));
    const tagTok: Token | null = this.check(TokenType.DOT) || this.check(TokenType.LBRACKET)
      ? { type: TokenType.IDENT, value: 'G', loc: start.loc }
      : this.expect(TokenType.IDENT, 'Expected zone tag (H, M, A, F, V, N, D, B, O, K, G, M3)');
    if (!tagTok) return null;

    // Native M3 Expressive container zone without closing tags: `[M3.card.elevated ...]` or `[M3.side~info"Titre" ...]`
    if (tagTok.value === 'M3') {
      const m3Container = this.parseM3ContainerZone(start.loc);
      if (!m3Container) return null;
      return {
        type: 'LayoutZone',
        tag: 'G',
        classes: ['mtrx-contents'],
        children: [m3Container],
        loc: start.loc,
      };
    }

    if (!VALID_ZONES.has(tagTok.value)) {
      this.error(
        'MTRX_PARSE_004',
        `Unknown layout zone tag '${tagTok.value}'`,
        tagTok.loc,
        'Valid zones are H, M, A, F (v1.0) and V, N, D, B, O, K, G (v2.0)'
      );
      return null;
    }

    const tag = tagTok.value as ZoneTag;
    let route: string | undefined;
    let signal: SignalRef | undefined;
    let title: string | undefined;
    let classes: string[] | undefined;

    // [V/home ...]
    if (tag === 'V') {
      if (this.check(TokenType.SLASH)) {
        this.advance();
        if (this.check(TokenType.IDENT) || this.check(TokenType.NUMBER)) {
          route = '/' + this.advance().value;
        } else {
          route = '/';
        }
      } else {
        route = '/';
      }
    }

    // [D~2"Menu" ...], [B~3"Sheet" ...], [O~4"Confirm" ...]
    if (tag === 'D' || tag === 'B' || tag === 'O') {
      signal = this.parseSignalRef() ?? undefined;
      if (this.check(TokenType.STRING)) {
        title = this.advance().value;
      }
    }

    // [K$9] (Toast bound to string signal)
    if (tag === 'K') {
      signal = this.parseSignalRef() ?? undefined;
    }

    // Optional CSS classes attached directly to the zone tag without whitespace: [G.kpi-grid ...]
    if (this.check(TokenType.DOT) && !anonymous) {
      const prevTok = this.tokens[this.pos - 1];
      const prevEnd = prevTok.loc.offset + prevTok.value.length;
      if (this.peek().loc.offset === prevEnd) {
        classes = this.parseClassList();
      }
    }

    // Clickable block: [.card@(open(1)) ...]
    let onClick: string | undefined;
    if (this.check(TokenType.AT) && this.isAdjacent()) {
      this.advance();
      const lp = this.expect(TokenType.LPAREN, 'Expected "(" after "@" for a block action');
      if (!lp) return null;
      const { content, endOffset, closed } = MtrxLexer.extractBalanced(this.source, lp.loc.offset, '(', ')');
      if (!closed) {
        this.error('MTRX_PARSE_032', 'Unterminated block action "@(...)"', lp.loc);
        return null;
      }
      this.syncToOffset(endOffset);
      onClick = content.trim();
    }

    const children: NodeExpr[] = [];
    while (!this.isEOF() && !this.check(TokenType.RBRACKET)) {
      const child = this.parseNodeExpr();
      if (child) {
        children.push(child);
      } else {
        // Error recovery: advance one token to avoid infinite loop
        if (!this.check(TokenType.RBRACKET)) this.advance();
      }
    }

    this.expect(TokenType.RBRACKET, `Expected "]" to close zone [${tag}]`);

    return {
      type: 'LayoutZone',
      tag,
      route,
      signal,
      title,
      classes,
      onClick,
      children,
      loc: start.loc,
    };
  }

  // ==========================================================================
  // Zone Child Expressions (NodeExpr)
  // ==========================================================================

  private parseNodeExpr(): NodeExpr | null {
    const tok = this.peek();

    // Nested LayoutZone / Group / [M3.card ...]: [G.row ...]
    if (tok.type === TokenType.LBRACKET) {
      if (this.peekAt(1)?.type === TokenType.IDENT && this.peekAt(1)?.value === 'M3') {
        const start = this.advance(); // '['
        this.advance(); // 'M3'
        return this.parseM3ContainerZone(start.loc);
      }
      return this.parseLayoutZone();
    }

    // Native M3 Expressive leaf component without closing tags: `M3.btn.filled(go())"OK"`
    if (tok.type === TokenType.IDENT && tok.value === 'M3' && this.peekAt(1)?.type === TokenType.DOT) {
      return this.parseM3LeafNode();
    }

    // Structural nav reuse inside Drawers/Zones: `*N`
    if (
      tok.type === TokenType.STAR &&
      this.peekAt(1)?.type === TokenType.IDENT &&
      this.peekAt(1)?.value === 'N'
    ) {
      this.advance();
      this.advance();
      return { type: 'NavReuseNode', loc: tok.loc } satisfies NavReuseNode;
    }

    // Embedded reactive HTML block: html{ <div class="...">...</div> }
    if (tok.type === TokenType.IDENT && tok.value === 'html' && this.peekAt(1)?.type === TokenType.RAW_EXPR) {
      return this.parseHtmlBlockNode();
    }

    // Reusable Component Call: `<StatCard("Revenus", f$($12))>`
    if (tok.type === TokenType.LT) {
      return this.parseComponentCallNode();
    }

    // LogoNode: L"PULSE"
    if (tok.type === TokenType.IDENT && tok.value === 'L' && this.peekAt(1)?.type === TokenType.STRING) {
      this.advance();
      const str = this.advance();
      return { type: 'LogoNode', text: str.value, loc: tok.loc } satisfies LogoNode;
    }

    // InputNode: ⌨$0:"Placeholder" or I$0#num:"Amount"
    if (
      tok.type === TokenType.KEYBOARD ||
      (tok.type === TokenType.IDENT && tok.value === 'I' && this.peekAt(1)?.type === TokenType.DOLLAR)
    ) {
      return this.parseInputNode();
    }

    // ActionBtn or ToggleTheme: ⚡... or !...
    if (tok.type === TokenType.BOLT || tok.type === TokenType.BANG) {
      return this.parseBoltNode();
    }

    // NavLink: >/home"Accueil"
    if (tok.type === TokenType.GT) {
      return this.parseNavLinkNode();
    }

    // Switch: ⏻~5"Label" or S~5"Label"
    if (
      tok.type === TokenType.SWITCH_ICON ||
      (tok.type === TokenType.IDENT && tok.value === 'S' && this.peekAt(1)?.type === TokenType.TILDE)
    ) {
      return this.parseSwitchNode();
    }

    // Chips / Segmented Control: ◫$6["A","B"] or C$6["A","B"]
    if (
      tok.type === TokenType.CHIPS_ICON ||
      (tok.type === TokenType.IDENT && tok.value === 'C' && this.peekAt(1)?.type === TokenType.DOLLAR)
    ) {
      return this.parseChipsNode();
    }

    // Slider / Range: ↔$7(0..2000)"Budget" or R$7(0..2000)"Budget"
    if (
      tok.type === TokenType.SLIDER_ICON ||
      (tok.type === TokenType.IDENT && tok.value === 'R' && this.peekAt(1)?.type === TokenType.DOLLAR)
    ) {
      return this.parseSliderNode();
    }

    // Progress bar: ▬(expr, max)"Label" or P(expr, max)"Label"
    if (
      tok.type === TokenType.PROGRESS_ICON ||
      (tok.type === TokenType.IDENT && tok.value === 'P' && this.peekAt(1)?.type === TokenType.LPAREN)
    ) {
      return this.parseProgressNode();
    }

    // ReactiveTextNode: =$0 or =($0) or =.kpi-val(fmt($10))
    if (tok.type === TokenType.EQUALS) {
      return this.parseReactiveTextNode();
    }

    // ConditionalNode: ?(expr){ ... }
    if (tok.type === TokenType.QUESTION) {
      return this.parseConditionalNode();
    }

    // PipelineNode: $0|... or ~1|...
    if (tok.type === TokenType.DOLLAR || tok.type === TokenType.TILDE || tok.type === TokenType.LPAREN) {
      return this.parsePipelineNode();
    }

    // Styled static text: .title"Bonjour"
    if (tok.type === TokenType.DOT) {
      const classes = this.parseClassList();
      const str = this.expect(TokenType.STRING, 'Expected string literal after class list');
      if (!str) return null;
      return { type: 'TextNode', text: str.value, classes, loc: tok.loc } satisfies TextNode;
    }

    // Plain static text: "v2.0"
    if (tok.type === TokenType.STRING) {
      this.advance();
      return { type: 'TextNode', text: tok.value, loc: tok.loc } satisfies TextNode;
    }

    this.error(
      'MTRX_PARSE_005',
      `Unexpected token '${tok.value || tok.type}' inside layout zone`,
      tok.loc
    );
    return null;
  }

  private parseM3ContainerZone(startLoc: SourceLocation): M3Node | null {
    // Only attach `.mod` directly adjacent to `M3` (no whitespace!) so child `.class"Text"` nodes are NEVER swallowed!
    const mods: string[] = [];
    while (this.check(TokenType.DOT)) {
      const prevTok = this.tokens[this.pos - 1];
      const prevEnd = prevTok.loc.offset + prevTok.value.length;
      if (this.peek().loc.offset !== prevEnd) break;
      this.advance(); // '.'
      const ident = this.expect(TokenType.IDENT, 'Expected M3 modifier name after "."');
      if (ident) mods.push(ident.value);
    }
    const comp = mods[0] ?? 'card';
    const modifiers = mods.slice(1);

    let signal: SignalRef | undefined;
    if (this.check(TokenType.DOLLAR) || this.check(TokenType.TILDE)) {
      const prevTok = this.tokens[this.pos - 1];
      const prevEnd = prevTok.loc.offset + prevTok.value.length;
      if (this.peek().loc.offset === prevEnd) {
        signal = this.parseSignalRef() ?? undefined;
      }
    }

    const args: string[] = [];
    if (this.check(TokenType.LPAREN)) {
      const prevTok = this.tokens[this.pos - 1];
      const prevEnd = prevTok.loc.offset + prevTok.value.length;
      if (this.peek().loc.offset === prevEnd) {
        const lp = this.peek();
        const { content, endOffset, closed } = MtrxLexer.extractBalanced(this.source, lp.loc.offset, '(', ')');
        if (closed) {
          this.syncToOffset(endOffset);
          for (const a of splitTopLevel(content, ',')) {
            if (a.trim()) args.push(a.trim());
          }
        }
      }
    }

    // Only `side` (Side Sheet title) and `tip` (Tooltip text) consume a header string literal
    const strings: string[] = [];
    if ((comp === 'side' || comp === 'tip') && this.check(TokenType.STRING)) {
      strings.push(this.advance().value);
    }

    const children: NodeExpr[] = [];
    while (!this.isEOF() && !this.check(TokenType.RBRACKET)) {
      const child = this.parseNodeExpr();
      if (child) children.push(child);
      else if (!this.check(TokenType.RBRACKET)) this.advance();
    }
    this.expect(TokenType.RBRACKET, `Expected "]" to close [M3.${comp}]`);

    return {
      type: 'M3Node',
      comp,
      modifiers,
      signal,
      args,
      strings,
      children,
      loc: startLoc,
    };
  }

  private parseM3LeafNode(): M3Node | null {
    const start = this.advance(); // 'M3'
    const mods = this.parseClassList();
    const comp = mods[0] ?? 'btn';
    const modifiers = mods.slice(1);

    let signal: SignalRef | undefined;
    if (
      (this.check(TokenType.DOLLAR) || this.check(TokenType.TILDE)) &&
      this.peek().loc.offset === this.tokens[this.pos - 1].loc.offset + this.tokens[this.pos - 1].value.length
    ) {
      signal = this.parseSignalRef() ?? undefined;
    }

    const args: string[] = [];
    let range: { min: number; max: number; step?: number } | undefined;
    if (this.check(TokenType.LPAREN) && this.isAdjacent()) {
      const lp = this.peek();
      const { content, endOffset, closed } = MtrxLexer.extractBalanced(this.source, lp.loc.offset, '(', ')');
      if (closed) {
        this.syncToOffset(endOffset);
        const rangeMatch = /^\s*(-?\d+(?:\.\d+)?)\s*\.\.\s*(-?\d+(?:\.\d+)?)(?:\s*,\s*(\d+(?:\.\d+)?))?\s*$/.exec(content);
        if (rangeMatch) {
          range = {
            min: parseFloat(rangeMatch[1]),
            max: parseFloat(rangeMatch[2]),
            step: rangeMatch[3] ? parseFloat(rangeMatch[3]) : undefined,
          };
        } else {
          for (const a of splitTopLevel(content, ',')) {
            if (a.trim()) args.push(a.trim());
          }
        }
      }
    }

    let options: string[] | undefined;
    const optionRefs: number[] = [];
    const strings: string[] = [];

    // Allow string(s) and/or [opt1, opt2] in either order (e.g. `"Publier"["A","B"]` or `["A","B"]"Mode"`)
    for (let k = 0; k < 3; k++) {
      if (this.check(TokenType.STRING)) {
        // Only consume a second string if it is immediately on the same line or directly attached
        if (strings.length === 0 || this.peek().loc.line === start.loc.line) {
          strings.push(this.advance().value);
          continue;
        }
      }
      if (!options && this.check(TokenType.LBRACKET)) {
        // Distinguish `[opt1, opt2]` from a following LayoutZone `[G ...]` or `[V/...]`
        const nextTok = this.peekAt(1);
        const afterNext = this.peekAt(2)?.type;
        const isTypeName =
          nextTok?.type === TokenType.IDENT &&
          !VALID_ZONES.has(nextTok.value) &&
          (afterNext === TokenType.RBRACKET || afterNext === TokenType.COMMA);
        if (nextTok && (nextTok.type === TokenType.STRING || nextTok.type === TokenType.NUMBER || isTypeName)) {
          this.advance(); // '['
          options = [];
          while (!this.isEOF() && !this.check(TokenType.RBRACKET)) {
            if (this.check(TokenType.STRING) || this.check(TokenType.IDENT) || this.check(TokenType.NUMBER)) {
              if (this.check(TokenType.IDENT)) optionRefs.push(options.length);
              options.push(this.advance().value);
            } else {
              this.advance();
            }
            if (this.check(TokenType.COMMA)) this.advance();
          }
          this.expect(TokenType.RBRACKET, 'Expected "]" after M3 options');
          continue;
        }
      }
      break;
    }

    // `M3.btn(...)"ic:plus Ajouter"` reads like `!(...)"ic:plus Ajouter"`
    const iconLabel = strings.length === 1 && /^(btn|ibtn|fab|split)$/.test(comp) && /^(ic:[a-z]+)\s+(.+)$/.exec(strings[0]);
    if (iconLabel) strings.splice(0, 1, iconLabel[1], iconLabel[2]);

    return {
      type: 'M3Node',
      comp,
      modifiers,
      signal,
      args,
      strings,
      options,
      optionRefs,
      range,
      children: [],
      loc: start.loc,
    };
  }

  private parseComponentCallNode(): ComponentCallNode | null {
    const start = this.advance(); // '<'
    const nameTok = this.expect(TokenType.IDENT, 'Expected component name after "<"');
    if (!nameTok) return null;

    const args: string[] = [];
    if (this.check(TokenType.LPAREN)) {
      const lp = this.peek();
      const { content, endOffset, closed } = MtrxLexer.extractBalanced(this.source, lp.loc.offset, '(', ')');
      if (!closed) {
        this.error('MTRX_PARSE_039', `Unterminated arguments in <${nameTok.value}(...)>`, lp.loc);
        return null;
      }
      this.syncToOffset(endOffset);
      for (const a of splitTopLevel(content, ',')) {
        if (a.trim()) args.push(a.trim());
      }
    }

    this.expect(TokenType.GT, `Expected ">" to close component call <${nameTok.value}>`);
    this.referencedComponents.push({ name: nameTok.value, loc: nameTok.loc });

    return {
      type: 'ComponentCallNode',
      name: nameTok.value,
      args,
      loc: start.loc,
    };
  }

  private parseInputNode(): InputNode | null {
    const start = this.advance(); // ⌨ or I
    const sig = this.parseSignalRef();
    if (!sig) return null;

    let inputType = 'text';
    if (this.check(TokenType.HASH)) {
      this.advance();
      const t = this.expect(TokenType.IDENT, 'Expected input type after # (num, search, email, date, pass, text)');
      if (t) {
        const alias: Record<string, string> = {
          num: 'number',
          pass: 'password',
          txt: 'text',
          tel: 'tel',
          url: 'url',
          date: 'date',
          email: 'email',
          search: 'search',
          text: 'text',
          number: 'number',
          password: 'password',
        };
        inputType = alias[t.value] ?? t.value;
      }
    }

    if (!this.expect(TokenType.COLON, 'Expected ":" before input placeholder')) return null;
    const ph = this.expect(TokenType.STRING, 'Expected placeholder string for input');
    if (!ph) return null;

    let onEnter: string | undefined;
    if (this.check(TokenType.AT) && this.peekAt(1)?.type === TokenType.LPAREN) {
      const res = MtrxLexer.extractBalanced(this.source, this.peekAt(1)!.loc.offset, '(', ')');
      if (!res.closed) {
        this.error('MTRX_PARSE_032', 'Unterminated action "@(...)"', this.peek().loc);
        return null;
      }
      this.syncToOffset(res.endOffset);
      onEnter = res.content.trim();
    }

    return {
      type: 'InputNode',
      onEnter,
      signal: sig,
      inputType,
      placeholder: ph.value,
      loc: start.loc,
    };
  }

  private parseBoltNode(): ToggleThemeNode | ActionBtnNode | null {
    const start = this.advance(); // ⚡ or !
    const classes = this.check(TokenType.DOT) ? this.parseClassList() : [];

    // General action without target signal: ⚡.primary(addTx())"Ajouter"
    if (this.check(TokenType.LPAREN)) {
      const lp = this.peek();
      const { content, endOffset, closed } = MtrxLexer.extractBalanced(
        this.source,
        lp.loc.offset,
        '(',
        ')'
      );
      if (!closed) {
        this.error('MTRX_PARSE_020', 'Unterminated action expression "(...)"', lp.loc);
        return null;
      }
      this.syncToOffset(endOffset);
      const lbl = this.expect(TokenType.STRING, 'Expected button label string after action expression');
      if (!lbl) return null;
      return {
        type: 'ActionBtnNode',
        expr: content.trim(),
        label: lbl.value,
        classes,
        loc: start.loc,
      };
    }

    const sig = this.parseSignalRef();
    if (!sig) return null;

    // ToggleTheme: ⚡~1↗:root"◑" or !~1->:root"◑"
    if (this.check(TokenType.THEME_ARROW)) {
      this.advance();
      if (!this.expect(TokenType.COLON, 'Expected ":root" after ↗ / ->')) return null;
      const rootIdent = this.expect(TokenType.IDENT, 'Expected "root" after ":"');
      if (!rootIdent || rootIdent.value !== 'root') {
        this.error('MTRX_PARSE_021', 'Expected ":root" target for theme toggle', start.loc);
        return null;
      }
      const lbl = this.expect(TokenType.STRING, 'Expected label string for theme toggle');
      if (!lbl) return null;
      return {
        type: 'ToggleThemeNode',
        signal: sig,
        label: lbl.value,
        loc: start.loc,
      };
    }

    // ActionBtn with target signal: ⚡$0($0+1)"+" or ⚡~2(!~2)"☰"
    const lp = this.expect(TokenType.LPAREN, 'Expected "(" for action mutation expression');
    if (!lp) return null;
    const { content, endOffset, closed } = MtrxLexer.extractBalanced(
      this.source,
      lp.loc.offset,
      '(',
      ')'
    );
    if (!closed) {
      this.error('MTRX_PARSE_022', 'Unterminated action expression "(...)"', lp.loc);
      return null;
    }
    this.syncToOffset(endOffset);

    const lbl = this.expect(TokenType.STRING, 'Expected button label string');
    if (!lbl) return null;

    return {
      type: 'ActionBtnNode',
      signal: sig,
      expr: content.trim(),
      label: lbl.value,
      classes,
      loc: start.loc,
    };
  }

  private parseNavLinkNode(): NavLinkNode | null {
    const start = this.advance(); // '>'
    if (!this.expect(TokenType.SLASH, 'Expected "/" for route in navigation link')) return null;
    let route = '/';
    if (this.check(TokenType.IDENT) || this.check(TokenType.NUMBER)) {
      route = '/' + this.advance().value;
    }
    const lbl = this.expect(TokenType.STRING, 'Expected label string for navigation link');
    if (!lbl) return null;
    return {
      type: 'NavLinkNode',
      route,
      label: lbl.value,
      loc: start.loc,
    };
  }

  private parseSwitchNode(): SwitchNode | null {
    const start = this.advance(); // ⏻ or S
    const sig = this.parseSignalRef();
    if (!sig) return null;
    const lbl = this.expect(TokenType.STRING, 'Expected label string for switch');
    if (!lbl) return null;
    return { type: 'SwitchNode', signal: sig, label: lbl.value, loc: start.loc };
  }

  private parseChipsNode(): ChipsNode | null {
    const start = this.advance(); // ◫ or C
    const sig = this.parseSignalRef();
    if (!sig) return null;
    if (!this.expect(TokenType.LBRACKET, 'Expected "[" for chip options')) return null;
    const options: string[] = [];
    const optionRefs: number[] = [];
    const labels: Record<string, string> = {};
    while (!this.isEOF() && !this.check(TokenType.RBRACKET)) {
      if (this.check(TokenType.STRING) || this.check(TokenType.IDENT) || this.check(TokenType.NUMBER)) {
        if (this.check(TokenType.IDENT)) optionRefs.push(options.length);
        const value = this.advance().value;
        options.push(value);
        if (this.check(TokenType.COLON)) {
          this.advance();
          const label = this.expect(TokenType.STRING, 'Expected a label after "value":');
          if (label) labels[value] = label.value;
        }
      } else {
        this.error('MTRX_PARSE_023', 'Expected chip option string or identifier', this.peek().loc);
        this.advance();
      }
      if (this.check(TokenType.COMMA)) this.advance();
    }
    this.expect(TokenType.RBRACKET, 'Expected "]" after chip options');
    return { type: 'ChipsNode', signal: sig, options, optionRefs, labels: Object.keys(labels).length ? labels : undefined, loc: start.loc };
  }

  private parseSliderNode(): SliderNode | null {
    const start = this.advance(); // ↔ or R
    const sig = this.parseSignalRef();
    if (!sig) return null;
    if (!this.expect(TokenType.LPAREN, 'Expected "(" for slider range (min..max)')) return null;
    const minTok = this.expect(TokenType.NUMBER, 'Expected numeric min for slider');
    if (!minTok) return null;
    if (!this.expect(TokenType.RANGE, 'Expected ".." between slider min and max')) return null;
    const maxTok = this.expect(TokenType.NUMBER, 'Expected numeric max for slider');
    if (!maxTok) return null;
    let step: number | undefined;
    if (this.check(TokenType.COMMA)) {
      this.advance();
      const stepTok = this.expect(TokenType.NUMBER, 'Expected numeric step for slider');
      if (stepTok) step = parseFloat(stepTok.value);
    }
    this.expect(TokenType.RPAREN, 'Expected ")" after slider range');
    const lbl = this.expect(TokenType.STRING, 'Expected label string for slider');
    if (!lbl) return null;
    return {
      type: 'SliderNode',
      signal: sig,
      min: parseFloat(minTok.value),
      max: parseFloat(maxTok.value),
      step,
      label: lbl.value,
      loc: start.loc,
    };
  }

  private parseProgressNode(): ProgressNode | null {
    const start = this.advance(); // ▬ or P
    const lp = this.expect(TokenType.LPAREN, 'Expected "(" for progress expression (val, max)');
    if (!lp) return null;
    const { content, endOffset, closed } = MtrxLexer.extractBalanced(
      this.source,
      lp.loc.offset,
      '(',
      ')'
    );
    if (!closed) {
      this.error('MTRX_PARSE_024', 'Unterminated progress expression', lp.loc);
      return null;
    }
    this.syncToOffset(endOffset);
    const parts = splitTopLevel(content, ',');
    const expr = (parts[0] ?? '0').trim();
    const maxExpr = (parts[1] ?? '100').trim();
    const lbl = this.expect(TokenType.STRING, 'Expected label string for progress bar');
    if (!lbl) return null;
    return { type: 'ProgressNode', expr, maxExpr, label: lbl.value, loc: start.loc };
  }

  private parseReactiveTextNode(): ReactiveTextNode | null {
    const start = this.advance(); // '='
    const classes = this.check(TokenType.DOT) ? this.parseClassList() : undefined;

    if (this.check(TokenType.LPAREN)) {
      const lp = this.peek();
      const { content, endOffset, closed } = MtrxLexer.extractBalanced(
        this.source,
        lp.loc.offset,
        '(',
        ')'
      );
      if (!closed) {
        this.error('MTRX_PARSE_025', 'Unterminated reactive expression "=(...)"', lp.loc);
        return null;
      }
      this.syncToOffset(endOffset);
      return { type: 'ReactiveTextNode', expr: content.trim(), classes, loc: start.loc };
    }

    const sig = this.parseSignalRef();
    if (!sig) return null;
    const expr = `${sig.kind === 'val' ? '$' : '~'}${sig.id}`;
    return { type: 'ReactiveTextNode', expr, classes, loc: start.loc };
  }

  private parseConditionalNode(): ConditionalNode | null {
    const start = this.advance(); // '?'
    const lp = this.expect(TokenType.LPAREN, 'Expected "(" after "?" for conditional block');
    if (!lp) return null;
    const { content, endOffset, closed } = MtrxLexer.extractBalanced(
      this.source,
      lp.loc.offset,
      '(',
      ')'
    );
    if (!closed) {
      this.error('MTRX_PARSE_026', 'Unterminated condition "(...)"', lp.loc);
      return null;
    }
    this.syncToOffset(endOffset);

    const parseBody = (): NodeExpr[] | null => {
      if (!this.expect(TokenType.LBRACE, 'Expected "{" for conditional body')) return null;
      const body: NodeExpr[] = [];
      while (!this.isEOF() && !this.check(TokenType.RBRACE)) {
        const child = this.parseNodeExpr();
        if (child) body.push(child);
        else if (!this.check(TokenType.RBRACE)) this.advance();
      }
      this.expect(TokenType.RBRACE, 'Expected "}" to close conditional block');
      return body;
    };
    const children = parseBody();
    if (!children) return null;

    // Else branch: ?(a){...}:{...} or ?(a){...}:?(b){...}
    let otherwise: NodeExpr[] | undefined;
    if (this.check(TokenType.COLON)) {
      this.advance();
      if (this.check(TokenType.QUESTION)) {
        const next = this.parseConditionalNode();
        if (next) otherwise = [next];
      } else {
        otherwise = parseBody() ?? undefined;
      }
    }

    return {
      type: 'ConditionalNode',
      condition: content.trim(),
      children,
      otherwise,
      loc: start.loc,
    };
  }

  // ==========================================================================
  // Pipelines (v1.0 & v2.0)
  // ==========================================================================

  private parsePipelineNode(): PipelineNode | null {
    const startLoc = this.peek().loc;
    let source: SignalRef | undefined;
    let sourceExpr: string | undefined;
    if (this.check(TokenType.LPAREN)) {
      // Any list expression: (["a","b"])|*{li:.(it)}
      const { content, endOffset, closed } = MtrxLexer.extractBalanced(this.source, startLoc.offset, '(', ')');
      if (!closed) {
        this.error('MTRX_PARSE_033', 'Unterminated list expression "(...)"', startLoc);
        return null;
      }
      this.syncToOffset(endOffset);
      sourceExpr = content.trim();
    } else {
      source = this.parseSignalRef() ?? undefined;
      if (!source) return null;
    }

    if (!this.expect(TokenType.PIPE, 'Expected "|" to start reactive pipeline')) return null;

    const ops: PipeOp[] = [];

    // Parse 0..N PipeOps (chaining allowed with OR without `|`, supporting both
    // PDF page 1 `$0|⏱3⇢0|?⏳◌3⚠↻✓*§` and EBNF `$0|⏱3|⇢0|?⏳◌3⚠↻✓*§`)
    while (!this.isEOF() && !this.check(TokenType.QUESTION) && !this.check(TokenType.STAR)) {
      if (this.check(TokenType.PIPE)) {
        this.advance();
        continue;
      }

      // DebounceOp: ⏱3 or ^3
      if (this.check(TokenType.CLOCK) || this.check(TokenType.CARET)) {
        const opTok = this.advance();
        const dTok = this.expect(TokenType.NUMBER, 'Expected debounce delay digits after ⏱ / ^');
        if (!dTok) return null;
        ops.push({
          type: 'DebounceOp',
          delayTenths: parseInt(dTok.value, 10),
          loc: opTok.loc,
        });
        continue;
      }

      // FetchOp: ⇢0 or >>0
      if (this.check(TokenType.FETCH)) {
        const opTok = this.advance();
        const epTok = this.expect(TokenType.NUMBER, 'Expected endpoint id after ⇢ / >>');
        if (!epTok) return null;
        const endpointId = parseInt(epTok.value, 10);
        this.referencedEndpoints.push({ id: endpointId, loc: epTok.loc });
        ops.push({
          type: 'FetchOp',
          endpointId,
          loc: opTok.loc,
        });
        continue;
      }

      // SortOp: s(key) ascending, s(key,desc) descending when `desc` is truthy. PageOp: p(size)
      if (this.check(TokenType.IDENT) && /^[sp]$/.test(this.peek().value) && this.peekAt(1)?.type === TokenType.LPAREN) {
        const opTok = this.advance();
        const lp = this.advance();
        const { content, endOffset, closed } = MtrxLexer.extractBalanced(this.source, lp.loc.offset, '(', ')');
        if (!closed) {
          this.error('MTRX_PARSE_034', `Unterminated ${opTok.value}(...)`, lp.loc);
          return null;
        }
        this.syncToOffset(endOffset);
        const [expr, descExpr] = splitTopLevel(content, ',', false).map((p) => p.trim());
        ops.push(
          opTok.value === 'p'
            ? { type: 'PageOp', expr: content.trim(), loc: opTok.loc }
            : { type: 'SortOp', expr, descExpr: descExpr || undefined, loc: opTok.loc }
        );
        continue;
      }

      // FilterOp: ƒ(expr) or f(expr)
      if (
        this.check(TokenType.FILTER) ||
        (this.check(TokenType.IDENT) && this.peek().value === 'f' && this.peekAt(1)?.type === TokenType.LPAREN)
      ) {
        const opTok = this.advance();
        const lp = this.expect(TokenType.LPAREN, 'Expected "(" after ƒ / f');
        if (!lp) return null;
        const { content, endOffset, closed } = MtrxLexer.extractBalanced(
          this.source,
          lp.loc.offset,
          '(',
          ')'
        );
        if (!closed) {
          this.error('MTRX_PARSE_027', 'Unterminated filter expression ƒ(...)', lp.loc);
          return null;
        }
        this.syncToOffset(endOffset);
        ops.push({
          type: 'FilterOp',
          expr: content.trim(),
          loc: opTok.loc,
        });
        continue;
      }

      break;
    }

    const branch = this.parseRenderBranch();
    if (!branch) return null;

    // Empty state: $xs|*#1:"Aucun résultat"
    let empty: string | undefined;
    if (this.check(TokenType.COLON) && this.peekAt(1)?.type === TokenType.STRING) {
      this.advance();
      empty = this.advance().value;
    }

    return {
      type: 'PipelineNode',
      source,
      sourceExpr,
      empty,
      ops,
      branch,
      loc: startLoc,
    };
  }

  private parseRenderBranch(): RenderBranch | null {
    const tok = this.peek();

    // AsyncRenderBranch: ?⏳◌3⚠↻✓*§ or ASCII ?L3E*#
    if (tok.type === TokenType.QUESTION) {
      this.advance();
      let skeletonCount = 3;
      let hasRetry = true;

      // LoadingPart: ⏳◌<k> or L<k>
      if (this.check(TokenType.HOURGLASS)) {
        this.advance();
        this.expect(TokenType.SKELETON, 'Expected "◌" after "⏳"');
        const kTok = this.expect(TokenType.NUMBER, 'Expected skeleton count after "◌"');
        if (kTok) skeletonCount = parseInt(kTok.value, 10);
      } else if (this.check(TokenType.IDENT) && this.peek().value.startsWith('L')) {
        const lTok = this.advance();
        const rest = lTok.value.slice(1);
        if (rest && /^\d+$/.test(rest)) {
          skeletonCount = parseInt(rest, 10);
        } else if (this.check(TokenType.NUMBER)) {
          skeletonCount = parseInt(this.advance().value, 10);
        }
      }

      // ErrorPart: ⚠↻ or E
      if (this.check(TokenType.WARN)) {
        this.advance();
        if (this.check(TokenType.RETRY)) {
          this.advance();
          hasRetry = true;
        } else {
          hasRetry = false;
        }
      } else if (this.check(TokenType.IDENT) && this.peek().value === 'E') {
        this.advance();
        hasRetry = true;
      }

      // SuccessPart: [✓] * (§ | #) [id]
      if (this.check(TokenType.CHECK)) {
        this.advance();
      }
      if (!this.expect(TokenType.STAR, 'Expected "*" before template reference')) return null;
      const tplRef = this.parseTemplateRef();
      if (tplRef === null) return null;

      return {
        type: 'AsyncRenderBranch',
        skeletonCount,
        hasRetry,
        ...tplRef,
        loc: tok.loc,
      };
    }

    // SyncRenderBranch: *§[id] or *#[id]
    if (tok.type === TokenType.STAR) {
      this.advance();
      const tplRef = this.parseTemplateRef();
      if (tplRef === null) return null;
      return {
        type: 'SyncRenderBranch',
        ...tplRef,
        loc: tok.loc,
      };
    }

    this.error(
      'MTRX_PARSE_006',
      `Expected render branch (?⏳◌... or *§) in pipeline, got '${tok.value || tok.type}'`,
      tok.loc
    );
    return null;
  }

  private parseTemplateRef(): { templateId: number; inline?: EmmetElement; columns?: TableColumn[] } | null {
    const tok = this.peek();
    if (tok.type === TokenType.IDENT && tok.value === 'T') return this.parseTable();
    // Template written in place: *{article>h3:.title}
    if (tok.type === TokenType.LBRACE) {
      const { content, endOffset, closed } = MtrxLexer.extractBalanced(this.source, tok.loc.offset, '{', '}');
      if (!closed) {
        this.error('MTRX_PARSE_035', 'Unterminated template "*{...}"', tok.loc);
        return null;
      }
      this.syncToOffset(endOffset);
      const inline = this.parseEmmetTree(content.trim(), tok.loc);
      return inline && { templateId: -1, inline };
    }
    if (tok.type !== TokenType.SECTION && tok.type !== TokenType.HASH) {
      this.error('MTRX_PARSE_007', 'Expected template symbol "§" or "#"', tok.loc);
      return null;
    }
    this.advance();
    let id = 0;
    if (this.check(TokenType.NUMBER)) {
      id = parseInt(this.advance().value, 10);
    }
    this.referencedTemplates.push({ id, loc: tok.loc });
    return { templateId: id };
  }

  /** Sortable table: *T@(open(it)){"Nom":.name,"Total".num:.(m$(it.amt))}. After its header, a column is a `td` in Emmet. */
  private parseTable(): { templateId: number; inline: EmmetElement; columns: TableColumn[] } | null {
    const start = this.advance(); // 'T'
    const from = start.loc.offset + 1;
    let open = from;
    while (open < this.source.length && this.source[open] !== '{') {
      const ch = this.source[open];
      if (ch === '(') open = MtrxLexer.extractBalanced(this.source, open, '(', ')').endOffset;
      else if (ch === '[') open = MtrxLexer.extractBalanced(this.source, open, '[', ']').endOffset;
      else open++;
    }
    const { content, endOffset, closed } = MtrxLexer.extractBalanced(this.source, open, '{', '}');
    if (!closed) {
      this.error('MTRX_PARSE_038', 'Unterminated table "*T{...}"', start.loc);
      return null;
    }
    this.syncToOffset(endOffset);
    const row = this.parseEmmetTree('tr' + this.source.slice(from, open).trim(), start.loc);
    if (!row) return null;

    const columns: TableColumn[] = [];
    for (const part of splitTopLevel(content, ',', false)) {
      if (!part.trim()) continue;
      const m = /^\s*"((?:[^"\\]|\\.)*)"([\s\S]*)$/.exec(part);
      if (!m) {
        this.error('MTRX_PARSE_039', `A table column starts with its header, got '${part.trim().slice(0, 16)}'`, start.loc, 'Example: *T{"Nom":.name,"Total".num:.amt}');
        continue;
      }
      const cell = this.parseEmmetTree('td' + m[2].trim(), start.loc);
      if (!cell) continue;
      cell.attrs = [...(cell.attrs ?? []), { name: 'data-l', expr: JSON.stringify(m[1]) }];
      row.children.push(cell);
      columns.push({ header: m[1], sortKey: m[1] ? sortKeyOf(cell) : undefined });
    }
    return { templateId: -1, inline: row, columns };
  }

  // ==========================================================================
  // Emmet Micro-Template Parser (`article.card>h3:.title+p.sub:.desc`)
  // Supports `>` (child), `+` (sibling), `(...)` grouping, `:.prop`, `:.(expr)`,
  // `:"static"`, `[dynClassExpr]`, and `@(onClickExpr)`.
  // ==========================================================================

  private parseEmmetTree(raw: string, baseLoc: SourceLocation): EmmetElement | null {
    let idx = 0;
    const len = raw.length;

    const skipWs = () => {
      while (idx < len && /\s/.test(raw[idx])) idx++;
    };

    // `^` climbs back one level, as in Emmet: `.a>.b^.c` makes `.c` a sibling of `.a`
    let climb = 0;
    const parseGroupOrSeq = (nested = false): EmmetElement[] => {
      const siblings: EmmetElement[] = [];

      while (idx < len) {
        skipWs();
        if (idx >= len || raw[idx] === ')') break;

        let nodes: EmmetElement[];
        if (raw[idx] === '(') {
          idx++; // '('
          nodes = parseGroupOrSeq();
          skipWs();
          if (raw[idx] === ')') idx++;
        } else {
          const single = parseTagSpec();
          if (!single) break;
          nodes = [single];
        }

        skipWs();
        // Child combinator `>` attaches children to the last node parsed
        if (idx < len && raw[idx] === '>') {
          idx++;
          const childNodes = parseGroupOrSeq(true);
          const parent = nodes[nodes.length - 1];
          parent.children.push(...childNodes);
        }

        siblings.push(...nodes);

        skipWs();
        if (climb > 0) {
          if (nested && --climb > 0) break;
          climb = 0;
          continue;
        }
        if (idx < len && raw[idx] === '^') {
          while (raw[idx] === '^') {
            climb++;
            idx++;
          }
          if (nested) break;
          climb = 0;
          continue;
        }
        if (idx < len && raw[idx] === '+') {
          idx++;
          continue;
        }
        break;
      }

      return siblings;
    };

    const parseTagSpec = (): EmmetElement | null => {
      skipWs();
      const startIdx = idx;
      while (idx < len && /[a-zA-Z0-9_-]/.test(raw[idx])) idx++;
      const tag = raw.slice(startIdx, idx) || (/[.[:@]/.test(raw[idx] ?? '') ? 'div' : '');
      if (!tag) {
        this.error('MTRX_PARSE_030', `Expected HTML tag name in Emmet template at '${raw.slice(idx, idx + 12)}'`, baseLoc);
        return null;
      }

      const classes: string[] = [];
      let dynamicClassExpr: string | undefined;
      let bindProp: string | undefined;
      let bindExpr: string | undefined;
      let staticText: string | undefined;
      let onClickExpr: string | undefined;
      const attrs: Array<{ name: string; expr: string }> = [];

      while (idx < len) {
        const ch = raw[idx];
        // .class
        if (ch === '.') {
          idx++;
          const cStart = idx;
          while (idx < len && /[a-zA-Z0-9_-]/.test(raw[idx])) idx++;
          const cls = raw.slice(cStart, idx);
          if (cls) classes.push(cls);
          continue;
        }
        // [dynamicClassExpr]
        if (ch === '[') {
          const res = MtrxLexer.extractBalanced(raw, idx, '[', ']');
          // [src=it.url] sets an attribute, any other expression adds classes
          const attr = /^([a-zA-Z][\w-]*)\s*=(?![=>])\s*([\s\S]+)$/.exec(res.content.trim());
          if (attr && /^(on|srcdoc$)/i.test(attr[1])) {
            this.error('MTRX_PARSE_036', `Attribute '${attr[1]}' is not allowed in a template`, baseLoc, 'Use @(action) for clicks');
          } else if (attr) {
            attrs.push({ name: attr[1], expr: attr[2].trim() });
          } else {
            dynamicClassExpr = res.content.trim();
          }
          idx = res.endOffset;
          continue;
        }
        // @(onClickExpr)
        if (ch === '@' && raw[idx + 1] === '(') {
          const res = MtrxLexer.extractBalanced(raw, idx + 1, '(', ')');
          onClickExpr = res.content.trim();
          idx = res.endOffset;
          continue;
        }
        // :.prop or :.(expr) or :"static"
        if (ch === ':') {
          idx++;
          if (raw[idx] === '.' && raw[idx + 1] === '(') {
            const res = MtrxLexer.extractBalanced(raw, idx + 1, '(', ')');
            bindExpr = res.content.trim();
            idx = res.endOffset;
          } else if (raw[idx] === '.') {
            idx++;
            const pStart = idx;
            while (idx < len && /[a-zA-Z0-9_$.]/.test(raw[idx])) idx++;
            bindProp = raw.slice(pStart, idx);
          } else if (raw[idx] === '"') {
            idx++;
            let s = '';
            while (idx < len && raw[idx] !== '"') {
              if (raw[idx] === '\\' && idx + 1 < len) {
                idx++;
              }
              s += raw[idx++];
            }
            if (raw[idx] === '"') idx++;
            staticText = s;
          }
          continue;
        }
        break;
      }

      return {
        tag,
        classes,
        dynamicClassExpr,
        bindProp,
        bindExpr,
        staticText,
        onClickExpr,
        attrs: attrs.length ? attrs : undefined,
        children: [],
        loc: baseLoc,
      };
    };

    const nodes = parseGroupOrSeq();
    if (nodes.length === 0) return null;
    skipWs();
    if (idx < len) {
      this.error(
        'MTRX_PARSE_037',
        `Unexpected '${raw.slice(idx, idx + 12)}' in template`,
        baseLoc,
        'Use > for a child, + for a sibling, ^ to go back up'
      );
    }
    if (nodes.length === 1) return nodes[0];
    // Multiple top-level siblings wrapped in a semantic div
    return {
      tag: 'div',
      classes: ['mtrx-tpl-group'],
      children: nodes,
      loc: baseLoc,
    };
  }

  // ==========================================================================
  // Helpers
  // ==========================================================================

  private parseSignalRef(): SignalRef | null {
    const tok = this.peek();
    if (tok.type !== TokenType.DOLLAR && tok.type !== TokenType.TILDE) {
      this.error(
        'MTRX_PARSE_008',
        `Expected signal reference ($<id> or ~<id>), got '${tok.value || tok.type}'`,
        tok.loc
      );
      return null;
    }
    this.advance();
    const idTok = this.peek();
    if (idTok.type === TokenType.NUMBER || idTok.type === TokenType.IDENT) {
      this.advance();
      return {
        kind: tok.type === TokenType.DOLLAR ? 'val' : 'bool',
        id: idTok.value,
        loc: tok.loc,
      };
    }
    this.error('MTRX_PARSE_009', 'Expected numeric or named signal id after $ or ~', idTok.loc);
    return null;
  }

  private parseClassList(): string[] {
    const classes: string[] = [];
    while (this.check(TokenType.DOT)) {
      if (classes.length > 0) {
        const prevTok = this.tokens[this.pos - 1];
        const prevEnd = prevTok.loc.offset + prevTok.value.length;
        if (this.peek().loc.offset !== prevEnd) break;
      }
      this.advance();
      const ident = this.expect(TokenType.IDENT, 'Expected CSS class name after "."');
      if (ident) classes.push(ident.value);
    }
    return classes;
  }

  /** True when nothing separates the current token from the previous one. */
  private isAdjacent(): boolean {
    const prev = this.tokens[this.pos - 1];
    return this.peek().loc.offset === prev.loc.offset + prev.value.length;
  }

  private syncToOffset(offset: number): void {
    while (!this.isEOF() && this.tokens[this.pos].loc.offset < offset) {
      this.pos++;
    }
  }

  private peek(): Token {
    return this.tokens[this.pos] ?? this.tokens[this.tokens.length - 1];
  }

  private peekAt(delta: number): Token | undefined {
    return this.tokens[this.pos + delta];
  }

  private advance(): Token {
    const tok = this.peek();
    if (!this.isEOF()) this.pos++;
    return tok;
  }

  private check(type: TokenType): boolean {
    return this.peek().type === type;
  }

  private isEOF(): boolean {
    return this.peek().type === TokenType.EOF;
  }

  private expect(type: TokenType, message?: string): Token | null {
    if (this.check(type)) {
      return this.advance();
    }
    const tok = this.peek();
    this.error(
      'MTRX_PARSE_009',
      message ?? `Expected ${type}, got '${tok.value || tok.type}'`,
      tok.loc
    );
    return null;
  }

  private error(code: string, message: string, location: SourceLocation, hint?: string): void {
    this.diagnostics.push({ code, severity: 'error', message, location, hint });
  }
}

// ============================================================================
// Pure Scanning Helpers for Embedded TypeScript Expressions
// ============================================================================

function splitTopLevel(input: string, sep: string, angles = true): string[] {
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
    if (ch === '(' || ch === '[' || ch === '{' || (angles && ch === '<')) depth++;
    else if (ch === ')' || ch === ']' || ch === '}' || (angles && ch === '>')) depth = Math.max(0, depth - 1);
    else if (ch === sep && depth === 0) {
      parts.push(input.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(input.slice(start));
  return parts;
}

/** First value a cell shows, unformatted: `.(m$(it.amt))` sorts on `it.amt`. */
function sortKeyOf(el: EmmetElement): string | undefined {
  if (el.onClickExpr) return undefined;
  if (el.bindProp) return `it.${el.bindProp}`;
  const path = /\bit\.[a-zA-Z_][\w.]*/.exec(el.bindExpr ?? interpolationExpr(el.staticText ?? '') ?? '')?.[0];
  if (path) return path;
  for (const c of el.children) {
    const key = sortKeyOf(c);
    if (key) return key;
  }
  return undefined;
}

function extractBalancedAngles(
  source: string,
  openOffset: number
): { content: string; endOffset: number; closed: boolean } {
  let depth = 0;
  let i = openOffset;
  let inStr: '"' | "'" | '`' | null = null;
  while (i < source.length) {
    const ch = source[i];
    if (inStr) {
      if (ch === '\\') { i += 2; continue; }
      if (ch === inStr) inStr = null;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; i++; continue; }
    if (ch === '<') depth++;
    else if (ch === '>') {
      depth--;
      if (depth === 0) {
        return { content: source.slice(openOffset + 1, i), endOffset: i + 1, closed: true };
      }
    }
    i++;
  }
  return { content: source.slice(openOffset + 1), endOffset: source.length, closed: false };
}

function findTopLevelChar(source: string, startOffset: number, target: string): number {
  let depth = 0;
  let inStr: '"' | "'" | '`' | null = null;
  for (let i = startOffset; i < source.length; i++) {
    const ch = source[i];
    if (inStr) {
      if (ch === '\\') { i++; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue; }
    if (ch === '<' || ch === '(' || ch === '{' || ch === '[') depth++;
    else if (ch === '>' || ch === ')' || ch === '}' || ch === ']') depth = Math.max(0, depth - 1);
    else if (ch === target && depth === 0) return i;
    else if (ch === '\n' && depth === 0) return -1;
  }
  return -1;
}

function scanTypeOrValueExpr(source: string, startOffset: number): { expr: string; endOffset: number } {
  let i = startOffset;
  while (i < source.length && (source[i] === ' ' || source[i] === '\t')) i++;
  const exprStart = i;
  let depth = 0;
  let inStr: '"' | "'" | '`' | null = null;

  while (i < source.length) {
    const ch = source[i];
    if (inStr) {
      if (ch === '\\') { i += 2; continue; }
      if (ch === inStr) inStr = null;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; i++; continue; }
    if (ch === '(' || ch === '[' || ch === '{' || ch === '<') { depth++; i++; continue; }
    if (ch === ')' || ch === ']' || ch === '}' || ch === '>') { depth = Math.max(0, depth - 1); i++; continue; }
    if (depth === 0 && (ch === '\n' || ch === '\r' || ch === ';')) {
      const end = ch === ';' ? i + 1 : i;
      return { expr: source.slice(exprStart, i), endOffset: end };
    }
    i++;
  }
  return { expr: source.slice(exprStart, i), endOffset: i };
}

function scanInitializerExpr(source: string, startOffset: number): { expr: string; endOffset: number } {
  let i = startOffset;
  while (i < source.length && (source[i] === ' ' || source[i] === '\t')) i++;
  const ch = source[i];

  if (ch === '[' || ch === '{' || ch === '(') {
    const close = ch === '[' ? ']' : ch === '{' ? '}' : ')';
    const res = MtrxLexer.extractBalanced(source, i, ch, close);
    return { expr: source.slice(i, res.endOffset), endOffset: res.endOffset };
  }

  // Typed tabular data syntax: `Tx[ [1,"A"], [2,"B"] ]`
  if (/[A-Z_]/.test(ch)) {
    let j = i;
    while (j < source.length && /[a-zA-Z0-9_]/.test(source[j])) j++;
    let k = j;
    while (k < source.length && (source[k] === ' ' || source[k] === '\t')) k++;
    if (source[k] === '[') {
      const res = MtrxLexer.extractBalanced(source, k, '[', ']');
      return { expr: source.slice(i, res.endOffset), endOffset: res.endOffset };
    }
  }

  return scanTypeOrValueExpr(source, i);
}

function compileResponsiveQuery(raw: string): string | null {
  const parts = raw.split('&').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return null;

  let isContainer = false;
  const conditions: string[] = [];

  for (const part of parts) {
    const m = /^([whc])(<=|>=|<|>|=)(\d+(?:\.\d+)?)(px|em|rem|vh|vw|dvh|dvw)?$/i.exec(part);
    if (!m) return null;
    const axis = m[1].toLowerCase();
    const op = m[2];
    const num = parseFloat(m[3]);
    const unit = m[4] ?? 'px';

    if (axis === 'c') isContainer = true;
    const dim = axis === 'h' ? 'height' : 'width';

    if (op === '>=') conditions.push(`(min-${dim}: ${num}${unit})`);
    else if (op === '>') conditions.push(`(min-${dim}: ${unit === 'px' ? +(num + 0.02).toFixed(2) : num}${unit})`);
    else if (op === '<=') conditions.push(`(max-${dim}: ${num}${unit})`);
    else if (op === '<') conditions.push(`(max-${dim}: ${unit === 'px' ? +(num - 0.02).toFixed(2) : num}${unit})`);
    else if (op === '=') conditions.push(`(${dim}: ${num}${unit})`);
  }

  const prefix = isContainer ? '@container' : '@media';
  return `${prefix} ${conditions.join(' and ')}`;
}

function scanFunctionBody(source: string, startOffset: number): { raw: string; endOffset: number } {
  let i = startOffset;
  let parenDepth = 0;
  let angleDepth = 0;
  let seenParen = false;
  let inStr: '"' | "'" | '`' | null = null;

  // Scan past optional generic `<T>`, parameter list `(...)`, and return type until `=>` or `{`
  while (i < source.length) {
    const ch = source[i];
    if (inStr) {
      if (ch === '\\') { i += 2; continue; }
      if (ch === inStr) inStr = null;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; i++; continue; }
    if (!seenParen && ch === '<') { angleDepth++; i++; continue; }
    if (!seenParen && ch === '>' && angleDepth > 0) { angleDepth--; i++; continue; }
    if (angleDepth === 0 && ch === '(') { seenParen = true; parenDepth++; i++; continue; }
    if (angleDepth === 0 && ch === ')') { parenDepth = Math.max(0, parenDepth - 1); i++; continue; }

    if (seenParen && parenDepth === 0 && angleDepth === 0) {
      if (ch === '=' && source[i + 1] === '>') {
        i += 2;
        while (i < source.length && (source[i] === ' ' || source[i] === '\t')) i++;
        if (source[i] === '{') {
          const res = MtrxLexer.extractBalanced(source, i, '{', '}');
          return { raw: source.slice(startOffset, res.endOffset), endOffset: res.endOffset };
        }
        const rest = scanTypeOrValueExpr(source, i);
        return { raw: source.slice(startOffset, rest.endOffset), endOffset: rest.endOffset };
      }
      if (ch === '{') {
        const res = MtrxLexer.extractBalanced(source, i, '{', '}');
        return { raw: source.slice(startOffset, res.endOffset), endOffset: res.endOffset };
      }
    }
    i++;
  }
  return { raw: source.slice(startOffset, i), endOffset: i };
}

function extractTypeAndValidator(raw: string): { tsType: string; validator?: SignalValidator } {
  // Distinguish `str[min=3,req]` from array type `Tx[]` or tuple `[str, num]`
  const m = /^(.*?)\[([^\]]+)\]$/.exec(raw.trim());
  if (!m) return { tsType: raw.trim() };
  const inner = m[2].trim();
  const isValidator = /(?:^|,)\s*(?:req|email|url|min\s*=|max\s*=|pattern\s*=)/.test(inner);
  if (!isValidator) return { tsType: raw.trim() };
  return {
    tsType: m[1].trim(),
    validator: parseValidatorSpec(inner),
  };
}

function parseValidatorSpec(spec: string): SignalValidator {
  const v: SignalValidator = {};
  for (const rawRule of splitTopLevel(spec, ',')) {
    const r = rawRule.trim();
    if (!r) continue;
    if (r === 'req' || r === 'required') v.required = true;
    else if (r === 'email') v.email = true;
    else if (r === 'url') v.url = true;
    else if (r.startsWith('min=')) v.min = parseFloat(r.slice(4));
    else if (r.startsWith('max=')) v.max = parseFloat(r.slice(4));
    else if (r.startsWith('pattern=')) v.pattern = r.slice(8).replace(/^\/|\/$/g, '');
  }
  return v;
}

export function parseMtrx(source: string, options?: { skipRefValidation?: boolean; file?: string }): ParseResult {
  const { tokens, diagnostics } = lexMtrx(source, options?.file);
  return new MtrxParser(source, tokens, diagnostics, options).parse();
}
