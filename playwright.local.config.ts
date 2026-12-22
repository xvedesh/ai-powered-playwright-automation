import path from 'path';

import { defineConfig, devices } from '@playwright/test';

/**
 * Offline lane: Playwright API + UI + API-to-UI tests against the self-contained local
 * shop fixture (fixtures/local-shop). No third-party site, no credentials, no model calls.
 *
 *   npm run test:local
 *
 * SHOP_PORT overrides the fixture port (default 4300).
 * LOCAL_SHOP_SEEDED_FAULT=<id> is a TEST-ONLY switch used by `npm run test:local:faults`
 * and `npm run test:local:seeded`; the normal `npm run test:local` never sets it, and the
 * global setup prints the active variant and refuses a mismatched server.
 */
const port = Number(process.env.SHOP_PORT ?? 4300);
const seededFault = (process.env.LOCAL_SHOP_SEEDED_FAULT ?? '').trim();
const baseURL = `http://127.0.0.1:${port}`;
const reportDir = process.env.LOCAL_SHOP_REPORT_DIR ?? path.join(__dirname, 'artifacts/local-shop');
const rawWorkers = process.env.PLAYWRIGHT_WORKERS ?? (process.env.CI ? '2' : '50%');

// LOCAL_SHOP_COVERAGE=1 (scripts/coverage-local.mjs) serves the fixture inside `node --test`
// with Node's built-in V8 coverage, so the suite's server-side line/branch coverage is measured.
const coverage = process.env.LOCAL_SHOP_COVERAGE === '1' && !seededFault;
const coverageDir = path.join(__dirname, 'artifacts/local-shop/coverage');
const coverageSummary = path.join(coverageDir, 'summary.txt');
if (coverage) {
  process.env.LOCAL_SHOP_COVERAGE_SUMMARY = coverageSummary;
}
const serverCommand = coverage
  ? [
      'node --test --experimental-test-coverage',
      '"--test-coverage-include=fixtures/local-shop/*.mjs"',
      `--test-reporter=spec "--test-reporter-destination=${coverageSummary}"`,
      `--test-reporter=lcov "--test-reporter-destination=${path.join(coverageDir, 'lcov.info')}"`,
      'fixtures/local-shop/coverage/serve.test.mjs'
    ].join(' ')
  : 'node fixtures/local-shop/server.mjs';

export default defineConfig({
  testDir: './tests/local-shop',
  fullyParallel: true,
  forbidOnly: true,
  // Deterministic lane: a test that only passes on retry is a failure here, not a pass.
  retries: 0,
  workers: /^\d+$/.test(rawWorkers) ? Number(rawWorkers) : rawWorkers,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  globalSetup: require.resolve('./tests/local-shop/global-setup'),
  globalTeardown: coverage ? require.resolve('./tests/local-shop/coverage-teardown') : undefined,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: path.join(reportDir, 'html-report') }],
    ['json', { outputFile: path.join(reportDir, 'playwright-report.json') }],
    ['junit', { outputFile: path.join(reportDir, 'junit.xml') }]
  ],
  outputDir: process.env.LOCAL_SHOP_OUTPUT_DIR ?? 'test-results/local-shop',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    actionTimeout: 5_000,
    navigationTimeout: 10_000
  },
  webServer: {
    command: serverCommand,
    url: `${baseURL}/__fixture/health`,
    env: { SHOP_PORT: String(port), SHOP_HOST: '127.0.0.1', SHOP_SEEDED_FAULT: seededFault },
    // Never silently reuse a server for a seeded run; locally the global setup still
    // checks that a reused server reports the expected variant.
    reuseExistingServer: !process.env.CI && !seededFault && !coverage,
    timeout: 15_000,
    stdout: 'pipe',
    stderr: 'pipe'
  },
  projects: [
    {
      name: 'local-api',
      testMatch: /local-shop[\\/]api[\\/].*\.spec\.ts/
    },
    {
      name: 'local-chromium',
      testMatch: /local-shop[\\/](ui|integration)[\\/].*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] }
    }
  ]
});
