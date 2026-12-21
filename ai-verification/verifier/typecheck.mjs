// Type-check a candidate against the repository's real types (page objects, fixtures,
// @playwright/test), without writing it to disk. The static review uses the checker for the
// rules a syntax-only pass cannot decide reliably: "is this element-access key a number?" and
// "is this .get(...) called on a Page / API request context?".

import path from 'node:path';

import ts from 'typescript';

import { REPO_ROOT } from '../../scripts/lib/playwright-runner.mjs';

/** @type {ts.CompilerOptions | null} */
let compilerOptions = null;
/** Parsed lib / node_modules / repo files are immutable during a run: parse each once. */
/** @type {Map<string, ts.SourceFile | undefined>} */
const sourceFileCache = new Map();
/** @type {ts.Program | undefined} */
let previousProgram;

function options() {
  if (compilerOptions) {
    return compilerOptions;
  }
  const configPath = path.join(REPO_ROOT, 'tsconfig.json');
  const read = ts.readConfigFile(configPath, ts.sys.readFile);
  if (read.error) {
    throw new Error(`cannot read ${configPath}: ${ts.flattenDiagnosticMessageText(read.error.messageText, '\n')}`);
  }
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, REPO_ROOT);
  compilerOptions = { ...parsed.options, noEmit: true, incremental: false, composite: false };
  return compilerOptions;
}

const norm = (/** @type {string} */ file) => path.resolve(file).replace(/\\/g, '/').toLowerCase();

/**
 * @param {string} source
 * @param {string} fileName only the base name is used
 * @returns {{ sourceFile: ts.SourceFile, checker: ts.TypeChecker, diagnostics: ts.Diagnostic[] }}
 */
export function typeCheckCandidate(source, fileName) {
  const opts = options();
  // A virtual path inside the repo so the tsconfig path aliases resolve; nothing is written.
  const virtualPath = path.join(REPO_ROOT, 'ai-verification', '.static-review', path.basename(fileName)).replace(/\\/g, '/');
  const virtualKey = norm(virtualPath);
  const host = ts.createCompilerHost(opts, true);
  const getSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (file, languageVersion, onError, shouldCreate) => {
    const key = norm(file);
    if (key === virtualKey) {
      return ts.createSourceFile(file, source, languageVersion, true, ts.ScriptKind.TS);
    }
    if (!sourceFileCache.has(key)) {
      sourceFileCache.set(key, getSourceFile(file, languageVersion, onError, shouldCreate));
    }
    return sourceFileCache.get(key);
  };
  const fileExists = host.fileExists.bind(host);
  host.fileExists = (file) => norm(file) === virtualKey || fileExists(file);
  const readFile = host.readFile.bind(host);
  host.readFile = (file) => (norm(file) === virtualKey ? source : readFile(file));

  const program = ts.createProgram({ rootNames: [virtualPath], options: opts, host, oldProgram: previousProgram });
  previousProgram = program;
  const sourceFile = /** @type {ts.SourceFile} */ (program.getSourceFile(virtualPath));
  const diagnostics = [...program.getSyntacticDiagnostics(sourceFile), ...program.getSemanticDiagnostics(sourceFile)];
  return { sourceFile, checker: program.getTypeChecker(), diagnostics };
}

/** @param {ts.Type} type */
export function isNumberLike(type) {
  if (type.isUnion()) {
    return type.types.every(isNumberLike);
  }
  return (type.flags & ts.TypeFlags.NumberLike) !== 0;
}

/** Name of the (apparent) type's symbol, e.g. "Page", "APIRequestContext". */
/** @param {ts.TypeChecker} checker @param {ts.Type} type */
export function typeName(checker, type) {
  const apparent = checker.getApparentType(type);
  return apparent.getSymbol()?.getName() ?? apparent.aliasSymbol?.getName() ?? checker.typeToString(apparent);
}
