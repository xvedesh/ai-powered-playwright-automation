import path from 'path';

import { defineConfig, devices } from '@playwright/test';

/**
 * Locked-down config used only by the AI test verifier (ai-verification/verifier/verify.mjs).
 * It runs ONE candidate spec against the local shop fixture:
 *   - retries 0, one worker, forbidOnly: a pass on retry or a focused test cannot count;
 *   - baseURL is the local fixture only; the browser and API contexts use a dead proxy for
 *     every other host, and the @fixtures/local-shop context aborts any other origin;
 *   - the verifier spawns this with an allowlisted environment (no keys, no .env loading);
 *     global setup re-checks that and the fixture variant.
 * Not meant to be run by hand; use `npm run verify:ai-test -- <candidate.spec.ts>`.
 */
const candidate = process.env.VERIFY_CANDIDATE;
if (!candidate) {
  throw new Error('VERIFY_CANDIDATE is not set: run candidates through `npm run verify:ai-test -- <spec>`.');
}
const candidatePath = path.resolve(candidate);
const port = Number(process.env.VERIFY_PORT ?? 4300);
const baseURL = `http://127.0.0.1:${port}`;
const seededFault = (process.env.VERIFY_SEEDED_FAULT ?? '').trim();
const outputDir = process.env.VERIFY_OUTPUT_DIR ?? path.join(__dirname, 'ai-verification/reports/_adhoc/test-results');
const jsonFile = process.env.VERIFY_JSON_FILE ?? path.join(outputDir, 'report.json');

export default defineConfig({
  testDir: path.dirname(candidatePath),
  testMatch: path.basename(candidatePath),
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  repeatEach: Number(process.env.VERIFY_REPEAT_EACH ?? 1),
  timeout: 30_000,
  expect: { timeout: 5_000 },
  globalSetup: require.resolve('./ai-verification/harness/global-setup'),
  reporter: [['list'], ['json', { outputFile: jsonFile }]],
  outputDir,
  use: {
    baseURL,
    // Any host other than the fixture goes to a closed port and fails.
    proxy: { server: 'http://127.0.0.1:9', bypass: '127.0.0.1' },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    actionTimeout: 5_000,
    navigationTimeout: 10_000
  },
  webServer: {
    command: 'node fixtures/local-shop/server.mjs',
    url: `${baseURL}/__fixture/health`,
    env: { SHOP_PORT: String(port), SHOP_HOST: '127.0.0.1', SHOP_SEEDED_FAULT: seededFault },
    reuseExistingServer: false,
    timeout: 15_000,
    stdout: 'pipe',
    stderr: 'pipe'
  },
  projects: [{ name: 'verify-chromium', use: { ...devices['Desktop Chrome'] } }]
});
