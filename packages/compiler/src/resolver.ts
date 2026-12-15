import fs from 'node:fs';
import path from 'node:path';
import { parseMtrx } from './parser.js';
import { MtrxDiagnostic, NodeExpr, Program } from './tokens.js';

export interface ResolveResult {
  program: Program;
  diagnostics: MtrxDiagnostic[];
  importedFiles: string[];
  /** Source text by file; the entry file is under `''`. */
  sources: Map<string, string>;
}

export interface ResolveOptions {
  /** Returns the unsaved text of an imported file (open in an editor), or undefined to read it from disk. */
  readOverlay?: (file: string) => string | undefined;
}

/**
 * Recursively resolves `use "./component.mtrx"` multi-file imports relative to `baseDir`,
 * prevents circular imports, merges declarations, and runs cross-reference validation on the merged AST.
 */
export function resolveMtrxProgram(
  source: string,
  baseDir?: string,
  options: ResolveOptions = {}
): ResolveResult {
  const sources = new Map([['', source]]);
  const diagnostics: MtrxDiagnostic[] = [];
  const importedFiles: string[] = [];
  const visited = new Set<string>();

  const rootParsed = parseMtrx(source, { skipRefValidation: true });
  diagnostics.push(...rootParsed.diagnostics);
  const merged = rootParsed.program;

  const loadImports = (prog: Program, curDir: string) => {
    for (const u of [...prog.uses]) {
      if (!u.isFileImport) continue;
      const resolvedPath = path.resolve(curDir, u.lib);
      if (visited.has(resolvedPath)) continue;
      visited.add(resolvedPath);

      if (!fs.existsSync(resolvedPath)) {
        diagnostics.push({
          code: 'MTRX_IMPORT_001',
          severity: 'error',
          message: `Imported MTRX module not found: '${u.lib}' (${resolvedPath})`,
          location: u.loc,
        });
        continue;
      }

      importedFiles.push(resolvedPath);
      const childSrc = options.readOverlay?.(resolvedPath) ?? fs.readFileSync(resolvedPath, 'utf-8');
      sources.set(resolvedPath, childSrc);
      const childParsed = parseMtrx(childSrc, { skipRefValidation: true, file: resolvedPath });
      diagnostics.push(...childParsed.diagnostics);

      // Recursively resolve nested imports first
      loadImports(childParsed.program, path.dirname(resolvedPath));

      // Merge child declarations into root program (child definitions come before root so root can override)
      const cp = childParsed.program;
      for (const libUse of cp.uses) {
        if (!libUse.isFileImport && !merged.uses.some((x) => !x.isFileImport && x.lib === libUse.lib)) {
          merged.uses.push(libUse);
        }
      }
      merged.themes.unshift(...cp.themes);
      merged.cssBlocks.unshift(...cp.cssBlocks);
      merged.types.unshift(...cp.types);
      merged.signalInits.unshift(...cp.signalInits);
      merged.computeds.unshift(...cp.computeds);
      merged.functions.unshift(...cp.functions);
      merged.tsBlocks.unshift(...cp.tsBlocks);
      merged.apiRoutes.unshift(...cp.apiRoutes);
      for (const [k, v] of cp.components.entries()) {
        if (!merged.components.has(k)) merged.components.set(k, v);
      }
      for (const [k, v] of cp.endpoints.entries()) {
        if (!merged.endpoints.has(k)) merged.endpoints.set(k, v);
      }
      for (const [k, v] of cp.templates.entries()) {
        if (!merged.templates.has(k)) merged.templates.set(k, v);
      }
    }
  };

  if (baseDir) {
    loadImports(merged, baseDir);
  }

  // Validate cross-references on the final merged program
  const validateNodes = (nodes: NodeExpr[]) => {
    for (const n of nodes) {
      if (n.type === 'LayoutZone') {
        validateNodes(n.children);
      } else if (n.type === 'ConditionalNode' || n.type === 'M3Node') {
        validateNodes(n.children);
        if (n.type === 'ConditionalNode' && n.otherwise) validateNodes(n.otherwise);
      } else if (n.type === 'ComponentCallNode') {
        if (!merged.components.has(n.name)) {
          diagnostics.push({
            code: 'MTRX_PARSE_E_COMPONENT',
            severity: 'error',
            message: `Referenced component '<${n.name}>' is not declared`,
            location: n.loc,
          });
        }
      } else if (n.type === 'PipelineNode') {
        for (const op of n.ops) {
          if (op.type === 'FetchOp' && !merged.endpoints.has(op.endpointId)) {
            diagnostics.push({
              code: 'MTRX_PARSE_E_ENDPOINT',
              severity: 'error',
              message: `Referenced endpoint '${op.endpointId}' is not declared`,
              location: op.loc,
            });
          }
        }
        if (!n.branch.inline && !merged.templates.has(n.branch.templateId)) {
          const lbl = n.branch.templateId === 0 ? '§' : `§${n.branch.templateId}`;
          diagnostics.push({
            code: 'MTRX_PARSE_E_TEMPLATE',
            severity: 'error',
            message: `Referenced template '${lbl}' is not declared`,
            location: n.branch.loc,
          });
        }
      }
    }
  };

  validateNodes(merged.zones);
  for (const cmp of merged.components.values()) {
    validateNodes(cmp.body);
  }

  return { program: merged, diagnostics, importedFiles, sources };
}
