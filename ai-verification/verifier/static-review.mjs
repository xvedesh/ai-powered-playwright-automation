// Static review of a candidate Playwright spec, using the TypeScript compiler API (AST plus the
// type checker over the repository's real types; nothing is executed). Two kinds of result:
//   - safety violations: the candidate is never executed (stubbing, sleeps, non-relative URLs,
//     harness endpoints, process / module / reflection access, credentials, hide/focus/invert
//     modifiers, test-info access, foreign imports, type errors);
//   - quality findings: recorded and block acceptance, but the candidate is still executed so
//     the verdict carries runtime evidence (e.g. "has no invariant assertion" AND "did not
//     detect the seeded fault").
// It also tags the source lines of the assertions that check the requirement's invariant, so a
// seeded-fault failure can be traced back to exactly that assertion.
//
// This review is a FILTER, not a sandbox: it rejects the known ways a candidate can cheat or
// reach outside the fixture, but a denylist over JavaScript cannot be complete. Untrusted
// generated candidates must run in an isolated, credential-free, network-less environment.

import ts from 'typescript';

import {
  CREDENTIAL_IDENTIFIER,
  CREDENTIAL_LITERAL,
  EQUALITY_MATCHERS,
  FORBIDDEN_GLOBALS,
  FORBIDDEN_MEMBER_PREFIX,
  FORBIDDEN_MEMBERS,
  FORBIDDEN_TEST_MODIFIERS,
  MAX_SOURCE_BYTES,
  TYPE_ONLY_IMPORTS,
  URL_METHODS,
  URL_RECEIVER_TYPES,
  VALUE_IMPORTS,
  VALUE_MATCHERS
} from './policy.mjs';
import { isNumberLike, typeCheckCandidate, typeName } from './typecheck.mjs';

/**
 * @typedef {{ rule: string, line: number, text: string, detail: string }} Issue
 * @typedef {{ line: number, endLine: number, matcher: string, negated: boolean, subject: string, expected: string, invariant: boolean, valueMatcher: boolean, equalityMatcher: boolean }} Assertion
 * @typedef {{ total: string, quantity: string, price: string }} InvariantSignals
 */

const DEFAULT_SIGNALS = { total: 'total', quantity: 'quantit|qty', price: 'price' };

/** Bare scheme names, so `'http:' + '//host'` style assembly is caught at the fragment. */
const SCHEME_FRAGMENT = /^(https?|wss?|file|ftp|data|blob|javascript|about|chrome|view-source):?\/*$/i;

/**
 * @param {string} source
 * @param {{ fileName?: string, signals?: InvariantSignals, typeCheck?: boolean }} [options]
 *   typeCheck (default true) runs the type-aware rules; turn it off only for syntax-only tests.
 */
export function reviewSource(source, { fileName = 'candidate.spec.ts', signals = DEFAULT_SIGNALS, typeCheck = true } = {}) {
  /** @type {Issue[]} */
  const violations = [];
  /** @type {Issue[]} */
  const findings = [];

  if (Buffer.byteLength(source, 'utf8') > MAX_SOURCE_BYTES) {
    violations.push({ rule: 'too-large', line: 1, text: '', detail: `source exceeds ${MAX_SOURCE_BYTES} bytes` });
  }
  if (!/\.spec\.ts$/.test(fileName)) {
    violations.push({ rule: 'not-a-spec', line: 1, text: fileName, detail: 'candidate must be a *.spec.ts file' });
  }

  const transpiled = ts.transpileModule(source, { fileName, reportDiagnostics: true, compilerOptions: { target: ts.ScriptTarget.ES2022 } });
  for (const diagnostic of transpiled.diagnostics ?? []) {
    const position = diagnostic.file && diagnostic.start !== undefined ? diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start).line + 1 : 1;
    violations.push({ rule: 'syntax-error', line: position, text: '', detail: ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n') });
  }

  /** @type {ts.TypeChecker | null} */
  let checker = null;
  /** @type {ts.SourceFile} */
  let sf;
  if (typeCheck) {
    const checked = typeCheckCandidate(source, fileName);
    sf = checked.sourceFile;
    checker = checked.checker;
    for (const diagnostic of checked.diagnostics.slice(0, 5)) {
      const position = diagnostic.start !== undefined ? sf.getLineAndCharacterOfPosition(diagnostic.start).line + 1 : 1;
      violations.push({
        rule: 'type-error',
        line: position,
        text: '',
        detail: `does not type-check against the repository's page objects / fixtures: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`
      });
    }
  } else {
    sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  }
  const lineOf = (/** @type {ts.Node} */ node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
  const endLineOf = (/** @type {ts.Node} */ node) => sf.getLineAndCharacterOfPosition(node.getEnd()).line + 1;
  const snippet = (/** @type {ts.Node} */ node) => node.getText(sf).replace(/\s+/g, ' ').slice(0, 160);
  const add = (/** @type {Issue[]} */ list, /** @type {string} */ rule, /** @type {ts.Node} */ node, /** @type {string} */ detail) =>
    list.push({ rule, line: lineOf(node), text: snippet(node), detail });

  /** name -> initializer texts, for one-hop resolution of `expect(total).toBe(expected)` */
  /** @type {Map<string, string[]>} */
  const declarations = new Map();
  /** @type {ts.CallExpression[]} */
  const expectCalls = [];
  const forbiddenMemberNames = new Set(FORBIDDEN_MEMBERS.keys());

  /** @param {ts.Node} node */
  const visit = (node) => {
    // Imports
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const specifier = node.moduleSpecifier.text;
      const clause = node.importClause;
      const typeOnly = Boolean(
        clause &&
          (clause.isTypeOnly ||
            (!clause.name && clause.namedBindings && ts.isNamedImports(clause.namedBindings) && clause.namedBindings.elements.every((element) => element.isTypeOnly)))
      );
      if (!VALUE_IMPORTS.has(specifier) && !(TYPE_ONLY_IMPORTS.has(specifier) && typeOnly)) {
        add(violations, 'import-not-allowed', node, `import from "${specifier}" is not allowed${TYPE_ONLY_IMPORTS.has(specifier) ? ' (type-only imports are)' : ''}`);
      }
      // `import { test as t }` / `import * as x` would let receivers hide behind another name.
      if (clause?.namedBindings && ts.isNamespaceImport(clause.namedBindings)) {
        add(violations, 'import-alias', node, 'namespace imports are not allowed; import names directly');
      }
      if (clause?.namedBindings && ts.isNamedImports(clause.namedBindings)) {
        for (const element of clause.namedBindings.elements) {
          if (element.propertyName && element.propertyName.text !== element.name.text) {
            add(violations, 'import-alias', element, `renamed import "${element.propertyName.text} as ${element.name.text}" is not allowed`);
          }
        }
      }
    }
    if (node.kind === ts.SyntaxKind.ThisKeyword) {
      add(violations, 'this-keyword', node, '`this` reaches the module / caller scope');
    }
    if (ts.isMetaProperty(node) && node.keywordToken === ts.SyntaxKind.ImportKeyword) {
      add(violations, 'import-meta', node, 'import.meta is not allowed');
    }
    // The test-info parameter (`async ({ page }, testInfo) => ...`) can fail / skip / retime the
    // test or rewrite its status; candidates get fixtures only.
    if (ts.isCallExpression(node) && rootIdentifier(node.expression) === 'test') {
      for (const argument of node.arguments) {
        if ((ts.isArrowFunction(argument) || ts.isFunctionExpression(argument)) && argument.parameters.length > 1) {
          add(violations, 'test-info-access', argument.parameters[1] ?? argument, 'the test-info parameter is not allowed (it can fail, skip or retime the test)');
        }
      }
    }
    if (ts.isImportEqualsDeclaration(node) || (ts.isExportDeclaration(node) && node.moduleSpecifier)) {
      add(violations, 'import-not-allowed', node, 'import = / re-export is not allowed');
    }
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      add(violations, 'dynamic-import', node, 'dynamic import() is not allowed');
    }

    // Free identifiers: process, fetch, eval, timers, ...
    if (ts.isIdentifier(node) && FORBIDDEN_GLOBALS.has(node.text) && !isPropertyNamePosition(node)) {
      add(violations, `forbidden-global:${node.text}`, node, /** @type {string} */ (FORBIDDEN_GLOBALS.get(node.text)));
    }

    // Members: page.route, page.waitForTimeout, test.only, test.describe.configure, ...
    if (ts.isPropertyAccessExpression(node)) {
      const name = node.name.text;
      const root = rootIdentifier(node.expression);
      if (FORBIDDEN_TEST_MODIFIERS.has(name)) {
        // Any receiver: test.fail(), testInfo.fail(), test.describe.skip, test.step.skip, ...
        add(violations, `test-modifier:${name}`, node, `.${name} hides, focuses, inverts or slows tests (${root ?? 'expression'}.${name})`);
      } else if (forbiddenMemberNames.has(name)) {
        add(violations, `forbidden-member:${name}`, node, /** @type {string} */ (FORBIDDEN_MEMBERS.get(name)));
      } else if (name.startsWith(FORBIDDEN_MEMBER_PREFIX)) {
        add(violations, 'forbidden-member:internal', node, `"${name}" is an internal member`);
      }
    }
    if (ts.isElementAccessExpression(node)) {
      const argument = node.argumentExpression;
      if (ts.isStringLiteralLike(argument)) {
        if (forbiddenMemberNames.has(argument.text) || FORBIDDEN_TEST_MODIFIERS.has(argument.text) || argument.text.startsWith(FORBIDDEN_MEMBER_PREFIX)) {
          add(violations, `forbidden-member:${argument.text}`, node, 'computed access to a forbidden member');
        } else {
          add(violations, 'computed-member-access', node, 'string-keyed member access; use dot access');
        }
      } else if (checker) {
        // Only numeric keys (array / tuple indices): a string key can be assembled at run time
        // ('constr' + 'uctor') and would defeat every name-based rule above.
        if (!isNumberLike(checker.getTypeAtLocation(argument))) {
          add(violations, 'computed-member-access', node, `element access with a non-numeric key (${checker.typeToString(checker.getTypeAtLocation(argument))})`);
        }
      } else if (!ts.isNumericLiteral(argument) && !ts.isIdentifier(argument) && !ts.isBinaryExpression(argument)) {
        add(violations, 'computed-member-access', node, 'computed member access with a non-literal key');
      }
    }

    // URL-taking calls on a Page / Frame / API request context: one literal, baseURL-relative.
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && URL_METHODS.has(node.expression.name.text)) {
      const receiver = node.expression.expression;
      const receiverText = receiver.getText(sf);
      const typed = checker ? URL_RECEIVER_TYPES.has(typeName(checker, checker.getTypeAtLocation(receiver))) : false;
      const byName = /^(page|request)$|\.request$|\.context\(\)$|^context$|\.mainFrame\(\)$/.test(receiverText);
      if (typed || byName) {
        const first = node.arguments[0];
        const literal = first && (ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first)) ? first.text : null;
        if (literal === null || !literal.startsWith('/') || literal.startsWith('//')) {
          add(
            violations,
            'url-not-relative-literal',
            node,
            `${receiverText}.${node.expression.name.text}() must get ONE string literal starting with "/" (baseURL-relative); got ${first ? first.getText(sf).slice(0, 60) : 'nothing'}`
          );
        }
      }
    }

    // String literals: external URLs, credentials, forbidden member names smuggled as strings
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      const text = node.text;
      const isImportPath = ts.isImportDeclaration(node.parent) || ts.isExternalModuleReference(node.parent);
      if (!isImportPath) {
        if (/:\/\/|^\/\/[^/]/.test(text)) {
          add(violations, 'external-url', node, 'absolute or protocol-relative URL; tests must use baseURL-relative paths');
        } else if (/:\/|^\/\//.test(text) || SCHEME_FRAGMENT.test(text)) {
          add(violations, 'url-fragment', node, 'looks like a piece of an absolute URL (scheme or "//"); tests must use baseURL-relative paths');
        }
        if (/__fixture/i.test(text)) {
          add(violations, 'harness-endpoint', node, '/__fixture/* is harness-only; a test must not ask the server which variant it is');
        }
        if (CREDENTIAL_LITERAL.test(text)) {
          add(violations, 'credential-like-literal', node, 'string looks like a credential or secret');
        }
        if ((forbiddenMemberNames.has(text) || FORBIDDEN_GLOBALS.has(text)) && !ts.isElementAccessExpression(node.parent)) {
          add(violations, 'forbidden-member-name-literal', node, `string "${text}" names a forbidden API`);
        }
      }
    }

    // Declarations (credential-like names, resolution map)
    if (ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isPropertyAssignment(node) || ts.isBindingElement(node)) {
      const name = node.name && ts.isIdentifier(node.name) ? node.name.text : null;
      if (name && CREDENTIAL_IDENTIFIER.test(name)) {
        add(violations, 'credential-like-identifier', node, `identifier "${name}" looks like a credential`);
      }
    }
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      const initializer = node.initializer ?? forOfExpression(node);
      if (initializer) {
        const list = declarations.get(node.name.text) ?? [];
        list.push(initializer.getText(sf));
        declarations.set(node.name.text, list);
      }
    }

    if (ts.isCallExpression(node) && isExpectCall(node)) {
      expectCalls.push(node);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  // Assertions
  const totalPattern = new RegExp(signals.total, 'i');
  // A product `*` with a price or a quantity on either side: `unitPrice * quantity`,
  // `line.unitPrice * line.quantity`, `unitPrice * 2`, `2 * price`; not `500 * 3`.
  // Name-based (the documented limitation): a correct check written as toBe(4750) or with
  // variables called `a` and `b` is not recognised and the candidate is rejected.
  const factor = `(?:${signals.price}|${signals.quantity})`;
  const priceTimesQuantity = new RegExp(`${factor}[\\w$.\\])]*\\s*\\*|\\*\\s*[\\w$.(\\[]*?${factor}`, 'i');
  /** @type {Assertion[]} */
  const assertions = [];
  for (const call of expectCalls) {
    const chain = matcherChain(call);
    if (!chain) {
      continue;
    }
    const subject = call.arguments[0] ? call.arguments[0].getText(sf) : '';
    const expected = chain.matcherCall.arguments.map((argument) => argument.getText(sf)).join(', ');
    const expandedSubject = expand(subject, declarations);
    const expandedExpected = expand(expected, declarations);
    const both = `${expandedSubject} ${expandedExpected}`;
    // Only a non-negated EQUALITY matcher can carry the invariant (not >=, not toBeVisible).
    const equalityMatcher = EQUALITY_MATCHERS.has(chain.matcher);
    const invariant = equalityMatcher && !chain.negated && totalPattern.test(both) && priceTimesQuantity.test(both);
    assertions.push({
      line: lineOf(call),
      endLine: endLineOf(chain.matcherCall),
      matcher: chain.matcher,
      negated: chain.negated,
      subject: subject.replace(/\s+/g, ' '),
      expected: expected.replace(/\s+/g, ' '),
      invariant,
      valueMatcher: VALUE_MATCHERS.has(chain.matcher),
      equalityMatcher
    });
    if (subject && subject === expected) {
      add(findings, 'tautological-assertion', call, 'subject and expected value are the same expression');
    } else if (call.arguments[0] && isLiteral(call.arguments[0]) && chain.matcherCall.arguments.every(isLiteral) && chain.matcherCall.arguments.length > 0) {
      add(findings, 'tautological-assertion', call, 'compares two literals');
    }
  }
  if (assertions.length === 0) {
    findings.push({ rule: 'no-assertions', line: 1, text: '', detail: 'the candidate contains no expect() assertion' });
  } else if (!assertions.some((assertion) => assertion.invariant)) {
    findings.push({
      rule: 'no-invariant-assertion',
      line: 1,
      text: '',
      detail: 'no equality expect() (toBe / toEqual / toStrictEqual / toHaveText) relates a total to unit price x quantity (INV-CHECKOUT-TOTAL)'
    });
  }

  const unique = dedupe(violations);
  return {
    safety: { passed: unique.length === 0, violations: unique },
    quality: { passed: findings.length === 0, findings },
    assertions,
    invariantAssertions: assertions.filter((assertion) => assertion.invariant)
  };
}

/** @param {Issue[]} issues */
function dedupe(issues) {
  const seen = new Set();
  return issues.filter((issue) => {
    const key = `${issue.rule}|${issue.line}|${issue.text}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** @param {ts.Identifier} node */
function isPropertyNamePosition(node) {
  const parent = node.parent;
  return (
    (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
    (ts.isPropertyAssignment(parent) && parent.name === node) ||
    (ts.isMethodDeclaration(parent) && parent.name === node) ||
    (ts.isPropertySignature(parent) && parent.name === node) ||
    (ts.isPropertyDeclaration(parent) && parent.name === node) ||
    (ts.isBindingElement(parent) && parent.propertyName === node) ||
    (ts.isImportSpecifier(parent) || ts.isExportSpecifier(parent))
  );
}

/** @param {ts.Expression} expression @returns {string | null} */
function rootIdentifier(expression) {
  let current = expression;
  while (ts.isPropertyAccessExpression(current) || ts.isCallExpression(current) || ts.isElementAccessExpression(current)) {
    current = current.expression;
  }
  return ts.isIdentifier(current) ? current.text : null;
}

/** `expect(x)` or `expect.soft(x)` / `expect.poll(fn)` */
/** @param {ts.CallExpression} node */
function isExpectCall(node) {
  const callee = node.expression;
  if (ts.isIdentifier(callee)) {
    return callee.text === 'expect';
  }
  return ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === 'expect' && ['soft', 'poll'].includes(callee.name.text);
}

/** From `expect(x)` walk up `.not.toBe(y)` to the matcher call. */
/** @param {ts.CallExpression} expectCall */
function matcherChain(expectCall) {
  let node = /** @type {ts.Node} */ (expectCall);
  let negated = false;
  while (ts.isPropertyAccessExpression(node.parent) && node.parent.expression === node) {
    const name = node.parent.name.text;
    if (name === 'not') {
      negated = !negated;
      node = node.parent;
      continue;
    }
    if (ts.isCallExpression(node.parent.parent) && node.parent.parent.expression === node.parent) {
      return { matcher: name, negated, matcherCall: node.parent.parent };
    }
    return null;
  }
  return null;
}

/** @param {ts.VariableDeclaration} node */
function forOfExpression(node) {
  const list = node.parent;
  const statement = list && list.parent;
  return statement && ts.isForOfStatement(statement) ? statement.expression : null;
}

/** @param {ts.Node} node */
function isLiteral(node) {
  return ts.isNumericLiteral(node) || ts.isStringLiteralLike(node) || node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword;
}

/**
 * Append the initializer text of every identifier used in `text`, recursively (depth 3), so
 * `expect(total).toBe(expectedTotal)` can be related to `expectedTotal = ... unitPrice * quantity`.
 * @param {string} text @param {Map<string, string[]>} declarations
 */
export function expand(text, declarations, depth = 3, seen = new Set()) {
  if (depth === 0) {
    return text;
  }
  let result = text;
  for (const name of new Set(text.match(/[A-Za-z_$][\w$]*/g) ?? [])) {
    if (seen.has(name) || !declarations.has(name)) continue;
    seen.add(name);
    for (const initializer of /** @type {string[]} */ (declarations.get(name))) {
      result += ` ⟨${name}=${expand(initializer, declarations, depth - 1, seen)}⟩`;
    }
  }
  return result;
}
