import path from 'node:path';
import { lexMtrx, MtrxLexer } from './lexer.js';
import { parseMtrx, MtrxParser } from './parser.js';
import { resolveMtrxProgram, ResolveOptions } from './resolver.js';
import { typeCheckProgram, expandMtrxType, rewriteSignalExpr, collectSignals } from './typechecker.js';
import { generateMtrxCode, CodegenOptions, CodegenOutput } from './codegen.js';
import { expandOptionTypes } from './lower.js';
import { renderProgramToHtml, SsrOptions } from './ssr.js';
import { MtrxDiagnostic, Program } from './tokens.js';

export * from './tokens.js';
export { lexMtrx, MtrxLexer } from './lexer.js';
export { parseMtrx, MtrxParser } from './parser.js';
export { resolveMtrxProgram } from './resolver.js';
export { typeCheckProgram, expandMtrxType, rewriteSignalExpr, collectSignals } from './typechecker.js';
export { generateMtrxCode, MtrxCodegen } from './codegen.js';
export { formatMtrx, DEFAULT_INDENT } from './formatter.js';
export type { FormatOptions, FormatResult } from './formatter.js';
export { renderProgramToHtml } from './ssr.js';
export type { CodegenOptions, CodegenOutput } from './codegen.js';
export type { SsrOptions } from './ssr.js';

export interface CompileOptions extends CodegenOptions {
  /** Enable full TypeScript semantic type-checking (default: true). Set false for sub-ms HMR fast path. */
  strictTypeCheck?: boolean;
  /** Base directory for resolving multi-file `use "./component.mtrx"` imports. */
  baseDir?: string;
  /** Unsaved text of imported files, for editors. */
  readOverlay?: ResolveOptions['readOverlay'];
}

export interface CompileResult {
  ok: boolean;
  program: Program;
  diagnostics: MtrxDiagnostic[];
  output: CodegenOutput | null;
  importedFiles: string[];
  compileTimeMs: number;
}

/**
 * Full MTRX v3.0 compilation pipeline:
 * 1. Lexer (Unicode/ASCII multi-byte glyphs + exact line/col)
 * 2. Parser & Multi-File Resolver (`use "./comp.mtrx"`, `C`, `api`, `@local/@idb/@url`, validation)
 * 3. Type Checker & Dependency Graph (Deduplicated signals + TypeScript strict verification)
 * 4. Codegen (Zero-VDOM standalone HTML/CSS/JS + M3E tree-shaking + Server API module + SSR/SSG)
 */
export function compileMtrx(source: string, options: CompileOptions = {}): CompileResult {
  const t0 = performance.now();

  const { program, diagnostics: parseDiags, importedFiles, sources } = resolveMtrxProgram(
    source,
    options.baseDir,
    { readOverlay: options.readOverlay }
  );
  expandOptionTypes(program);
  const hasParseErrors = parseDiags.some((d) => d.severity === 'error');
  if (hasParseErrors) {
    return {
      ok: false,
      program,
      diagnostics: parseDiags,
      output: null,
      importedFiles,
      compileTimeMs: performance.now() - t0,
    };
  }

  const tc = typeCheckProgram(program, {
    strictTypeCheck: options.strictTypeCheck ?? true,
    sources,
  });

  const allDiags = [...parseDiags, ...tc.diagnostics];
  const hasErrors = allDiags.some((d) => d.severity === 'error');

  const prerenderHtml =
    options.prerenderHtml ??
    (options.mode === 'ssg' || options.mode === 'ssr'
      ? renderProgramToHtml(program)
      : undefined);

  const output = generateMtrxCode(program, tc, { ...options, prerenderHtml });

  return {
    ok: !hasErrors,
    program,
    diagnostics: allDiags,
    output,
    importedFiles,
    compileTimeMs: performance.now() - t0,
  };
}

export function renderMtrxToString(source: string, options: SsrOptions & { baseDir?: string } = {}): string {
  const { program } = resolveMtrxProgram(source, options.baseDir);
  expandOptionTypes(program);
  return renderProgramToHtml(program, options);
}

export function formatDiagnostics(diagnostics: MtrxDiagnostic[], filePath = '<input>.mtrx'): string {
  return diagnostics
    .map((d) => {
      const icon = d.severity === 'error' ? '✖' : '⚠';
      const hint = d.hint ? `\n    ↳ Hint: ${d.hint}` : '';
      return `${icon} [${d.code}] ${d.location.file ? path.relative(process.cwd(), d.location.file) : filePath}:${d.location.line}:${d.location.column} — ${d.message}${hint}`;
    })
    .join('\n');
}
