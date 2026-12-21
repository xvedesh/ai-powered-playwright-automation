// Policy for the AI test verifier: what a candidate may import and touch, and which
// environment variables reach the sandboxed Playwright run. Plain data, no dependencies.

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
  ['setImmediate', 'timer']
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
  ['use', 'overrides the locked-down options (baseURL, proxy, ...)']
]);

/** `test.<name>` / `test.describe.<name>` modifiers that hide or focus tests. */
export const FORBIDDEN_TEST_MODIFIERS = new Set(['only', 'skip', 'fixme', 'fail']);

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

export const SECRET_LIKE_NAME = /(KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|AUTH|COOKIE|SESSION|OPENAI|ANTHROPIC)/i;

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
