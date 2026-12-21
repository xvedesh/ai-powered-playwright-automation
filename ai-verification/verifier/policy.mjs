// Policy for the AI test verifier: what a candidate may import and touch, and which
// environment variables reach the Playwright run. Plain data, no dependencies.
//
// These lists are a FILTER that rejects the obvious ways a generated test can stub the system,
// weaken the run or reach outside the fixture. They are not a sandbox: JavaScript has too many
// ways to reach the same capability for a denylist to be complete. Untrusted generated
// candidates must run in an isolated, credential-free, network-less environment
// (docs/ai-test-verification.md, "Trust boundary").

/** Modules a candidate may import values from. */
export const VALUE_IMPORTS = new Set(['@fixtures/local-shop', '@utils/money']);

/** Modules a candidate may import types from (`import type ...` only). */
export const TYPE_ONLY_IMPORTS = new Set([
  '@playwright/test',
  '@api/models/Cart',
  '@api/models/Product',
  '@pages/lineItems',
  '@pages/CartPage',
  '@pages/CheckoutPage',
  '@pages/ProductDetailPage',
  '@pages/ProductsPage',
  '@pages/OrderConfirmationPage'
]);

/** Free identifiers that give access to the process, network, code evaluation or timers. */
export const FORBIDDEN_GLOBALS = new Map([
  ['process', 'process / environment access'],
  ['globalThis', 'global object access'],
  ['global', 'global object access'],
  ['window', 'browser global access from the test'],
  ['require', 'module loading'],
  ['eval', 'code evaluation'],
  ['Function', 'code evaluation'],
  ['fetch', 'direct network access'],
  ['XMLHttpRequest', 'direct network access'],
  ['WebSocket', 'direct network access'],
  ['Buffer', 'binary / filesystem helper'],
  ['__dirname', 'filesystem path access'],
  ['__filename', 'filesystem path access'],
  ['setTimeout', 'fixed wait / timer'],
  ['setInterval', 'fixed wait / timer'],
  ['setImmediate', 'timer'],
  // CommonJS module scope and reflection: `module.require('fs')`, `Reflect.get(...)`, ...
  ['module', 'module object (module.require reaches Node built-ins)'],
  ['exports', 'module object'],
  ['arguments', 'arguments object (callee / caller access)'],
  ['Reflect', 'reflection'],
  ['Proxy', 'reflection'],
  ['Object', 'reflection (getPrototypeOf, defineProperty, ...)'],
  ['WebAssembly', 'code evaluation'],
  ['Atomics', 'blocking wait'],
  ['SharedArrayBuffer', 'shared memory'],
  ['EventSource', 'direct network access'],
  ['Deno', 'runtime global'],
  ['Bun', 'runtime global'],
  // Fixtures that create unguarded contexts or touch the guard itself
  ['playwright', 'creates unguarded request / browser contexts'],
  ['browser', 'creates unguarded browser contexts'],
  ['egressGuard', 'the egress guard is harness state'],
  ['allowBlockedAttempts', 'guard self-test option']
]);

/** Member names that stub or bypass the system under test, add fixed waits, escape the sandbox
 *  or weaken the run (e.g. `page.route`, `page.waitForTimeout`, `test.describe.configure`). */
export const FORBIDDEN_MEMBERS = new Map([
  ['waitForTimeout', 'fixed sleep'],
  ['route', 'network stubbing of the system under test'],
  ['routeFromHAR', 'network stubbing of the system under test'],
  ['routeWebSocket', 'network stubbing of the system under test'],
  ['unroute', 'network stubbing of the system under test'],
  ['unrouteAll', 'network stubbing of the system under test'],
  ['fulfill', 'network stubbing of the system under test'],
  ['addInitScript', 'script injection'],
  ['addScriptTag', 'script injection'],
  ['addStyleTag', 'page modification'],
  ['waitForFunction', 'arbitrary in-page code'],
  ['exposeFunction', 'script injection'],
  ['exposeBinding', 'script injection'],
  ['evaluate', 'arbitrary in-page code'],
  ['evaluateAll', 'arbitrary in-page code'],
  ['evaluateHandle', 'arbitrary in-page code'],
  ['$eval', 'arbitrary in-page code'],
  ['$$eval', 'arbitrary in-page code'],
  ['setContent', 'replaces the system under test with static HTML'],
  ['setExtraHTTPHeaders', 'header injection'],
  ['setHTTPCredentials', 'credentials'],
  ['storageState', 'reads or writes auth state'],
  ['setInputFiles', 'filesystem access'],
  ['newContext', 'creates an unguarded browser context'],
  ['newPage', 'creates an unguarded page'],
  ['launch', 'launches an unguarded browser'],
  ['connect', 'connects to an external browser'],
  ['connectOverCDP', 'connects to an external browser'],
  ['pause', 'blocks the run'],
  ['configure', 'changes retries / timeouts / mode'],
  ['setTimeout', 'changes the test timeout'],
  ['slow', 'changes the test timeout'],
  ['setDefaultTimeout', 'changes timeouts'],
  ['setDefaultNavigationTimeout', 'changes timeouts'],
  ['setOffline', 'changes network conditions'],
  ['extend', 'defines fixtures that could replace the guarded context'],
  ['use', 'overrides the locked-down options (baseURL, proxy, ...)'],
  ['info', 'test.info() changes the test\'s own status / metadata'],
  ['expectedStatus', 'changes the test\'s expected status'],
  ['launchPersistentContext', 'launches an unguarded browser'],
  ['launchServer', 'launches an unguarded browser'],
  ['screenshot', 'writes files'],
  ['pdf', 'writes files'],
  ['saveAs', 'writes files'],
  ['tracing', 'writes files'],
  ['video', 'writes files'],
  // Reflection and indirect invocation: `x.constructor.constructor('...')`, `fn.call(...)`
  ['constructor', 'reaches the Function constructor (code evaluation)'],
  ['prototype', 'prototype access'],
  ['__proto__', 'prototype access'],
  ['getPrototypeOf', 'prototype access'],
  ['setPrototypeOf', 'prototype access'],
  ['defineProperty', 'redefines properties'],
  ['defineProperties', 'redefines properties'],
  ['getOwnPropertyDescriptor', 'reflection'],
  ['getOwnPropertyDescriptors', 'reflection'],
  ['getOwnPropertyNames', 'reflection'],
  ['mainModule', 'module loading'],
  ['call', 'indirect invocation'],
  ['apply', 'indirect invocation'],
  ['bind', 'indirect invocation'],
  ['prepareStackTrace', 'stack-trace hooks expose caller frames'],
  ['captureStackTrace', 'stack-trace hooks expose caller frames'],
  ['stackTraceLimit', 'stack-trace hooks']
]);

/** Members whose name starts with this are internals (`page._channel`, `__defineGetter__`). */
export const FORBIDDEN_MEMBER_PREFIX = '_';

/** Modifiers that hide, focus, invert or slow tests: forbidden on ANY receiver
 *  (`test.fail()`, `testInfo.fail()`, `test.describe.skip`, `test.step.skip`, ...). */
export const FORBIDDEN_TEST_MODIFIERS = new Set(['only', 'skip', 'fixme', 'fail', 'slow']);

/** Methods that take a URL. On a Page / Frame / API request context the URL must be ONE string
 *  literal starting with "/" (baseURL-relative); concatenations, templates and variables are
 *  rejected because they defeat the literal checks. */
export const URL_METHODS = new Set(['goto', 'fetch', 'get', 'post', 'put', 'patch', 'delete', 'head', 'waitForURL']);
export const URL_RECEIVER_TYPES = new Set(['Page', 'Frame', 'APIRequestContext']);

/** Matchers that check equality: only these can carry the requirement's invariant. A one-sided
 *  bound (toBeGreaterThanOrEqual) or a visibility check never proves "total = sum of price x qty". */
export const EQUALITY_MATCHERS = new Set(['toBe', 'toEqual', 'toStrictEqual', 'toHaveText']);

export const CREDENTIAL_LITERAL = /\bsk-[A-Za-z0-9_-]{12,}|\bbearer\s+\S|password|passwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token|authorization/i;
export const CREDENTIAL_IDENTIFIER = /password|passwd|secret|api_?key|apikey|token|credential|authorization/i;
export const MAX_SOURCE_BYTES = 20_000;

/** Matchers whose failure prints Expected / Received values. */
export const VALUE_MATCHERS = new Set([
  'toBe',
  'toEqual',
  'toStrictEqual',
  'toBeCloseTo',
  'toBeGreaterThan',
  'toBeGreaterThanOrEqual',
  'toBeLessThan',
  'toBeLessThanOrEqual',
  'toHaveText',
  'toContainText',
  'toHaveValue',
  'toMatchObject'
]);

/** Environment variables passed to the sandboxed run (everything else is dropped). */
export const ENV_ALLOWLIST = [
  'PATH',
  'PATHEXT',
  'SYSTEMROOT',
  'SYSTEMDRIVE',
  'WINDIR',
  'COMSPEC',
  'TEMP',
  'TMP',
  'TMPDIR',
  'HOME',
  'HOMEDRIVE',
  'HOMEPATH',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
  'PROGRAMDATA',
  'PROGRAMFILES',
  'PROGRAMFILES(X86)',
  'PROGRAMW6432',
  'COMMONPROGRAMFILES',
  'NUMBER_OF_PROCESSORS',
  'PROCESSOR_ARCHITECTURE',
  'OS',
  'LANG',
  'LC_ALL',
  'LC_CTYPE',
  'TERM',
  'CI',
  'DISPLAY',
  'XDG_CACHE_HOME',
  'XDG_RUNTIME_DIR',
  'PLAYWRIGHT_BROWSERS_PATH'
];

/** Broad pattern: names matching it are never passed to the child (they are dropped anyway by
 *  the allowlist; this only decides which dropped names count as "secret-like" in reports). */
export const SECRET_LIKE_NAME = /(KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|AUTH|COOKIE|SESSION|OPENAI|ANTHROPIC)/i;

/** Narrower pattern for the refusal check: the verifier will not start when the PARENT
 *  environment holds a variable like this, unless --allow-secret-env is passed. */
export const REFUSE_IF_PRESENT = /(API_?KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|PRIVATE_?KEY|ACCESS_?KEY)/i;

/** Well-known provider credential names that verdicts may name when they were dropped. Other
 *  dropped names are only counted, so reports do not describe the operator's machine. */
export const KNOWN_KEY_NAMES = [
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'AZURE_OPENAI_API_KEY',
  'GOOGLE_API_KEY',
  'GITHUB_TOKEN',
  'GH_TOKEN',
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY',
  'AWS_SESSION_TOKEN'
];
