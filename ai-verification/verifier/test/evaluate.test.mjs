import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';

import { classifyError } from '../../../scripts/lib/failure-classifier.mjs';
import { decideVerdict, evaluateGoodRun, evaluateSeededRun, summarizeRun } from '../evaluate.mjs';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';

import { dropEnvNames, setEnvName } from '../../../scripts/lib/env.mjs';
import { buildSandboxEnv, checkHostEnvironment, describeRefusal } from '../sandbox-env.mjs';
import { REPO_ROOT } from '../../../scripts/lib/playwright-runner.mjs';
import { redactPaths } from '../verify.mjs';

const candidateFile = path.resolve('ai-verification/candidates/example.spec.ts');
const VALUE_MISMATCH = 'Error: total\n\nexpect(received).toBe(expected) // Object.is equality\n\nExpected: 2800\nReceived: 1150';
const LOCATOR_MISSING = "Error: total\n\nexpect(locator).toBeVisible() failed\n\nLocator: getByText('Rs. 1500')\nExpected: visible\nTimeout: 5000ms\nError: element(s) not found";

/** @param {Array<{ status: string, message?: string, line?: number, file?: string, title?: string, expectedStatus?: string }>} results */
function report(results, title = 'checkout total') {
  return {
    errors: [],
    stats: {},
    suites: [
      {
        title: 'example.spec.ts',
        specs: results.map((result) => ({
          title: result.title ?? title,
          file: 'example.spec.ts',
          line: 3,
          tests: [
            {
              projectName: 'verify-chromium',
              expectedStatus: result.expectedStatus ?? 'passed',
              // Playwright's outcome: "expected" when the result matches expectedStatus.
              status: result.status === (result.expectedStatus ?? 'passed') ? 'expected' : 'unexpected',
              results: [
                {
                  status: result.status,
                  duration: 10,
                  errors: result.message ? [{ message: result.message, location: { file: result.file ?? candidateFile, line: result.line ?? 20, column: 5 } }] : [],
                  attachments: []
                }
              ]
            }
          ]
        }))
      }
    ]
  };
}
const summarize = (/** @type {any} */ r) => summarizeRun(r, { candidateFile });
const invariantLines = [{ line: 20, endLine: 20 }];

test('good gate: all repeats pass -> PASS; mixed -> flaky; all fail -> fails', () => {
  assert.equal(evaluateGoodRun(summarize(report([{ status: 'passed' }, { status: 'passed' }, { status: 'passed' }]))).passed, true);
  assert.equal(evaluateGoodRun(summarize(report([{ status: 'passed' }, { status: 'failed', message: VALUE_MISMATCH }]))).reason, 'flaky-on-good-fixture');
  assert.equal(evaluateGoodRun(summarize(report([{ status: 'failed', message: VALUE_MISMATCH }]))).reason, 'fails-on-good-fixture');
  assert.equal(evaluateGoodRun(summarize(report([]))).reason, 'no-tests');
  assert.equal(evaluateGoodRun(summarize(report([{ status: 'skipped' }]))).reason, 'fails-on-good-fixture');
});

test('seeded gate: value mismatch on the invariant line in every repeat -> PASS with evidence', () => {
  const gate = evaluateSeededRun(summarize(report([{ status: 'failed', message: VALUE_MISMATCH }, { status: 'failed', message: VALUE_MISMATCH }])), { invariantLines });
  assert.equal(gate.passed, true);
  assert.equal(gate.failingAssertion?.evidence, 'Expected: 2800 | Received: 1150');
  assert.equal(gate.failingAssertion?.location?.line, 20);
});

test('seeded gate: passing on the fault -> not detected', () => {
  assert.equal(evaluateSeededRun(summarize(report([{ status: 'passed' }, { status: 'passed' }])), { invariantLines }).reason, 'seeded-fault-not-detected');
});

test('seeded gate: missing element / timeout -> wrong kind', () => {
  assert.equal(evaluateSeededRun(summarize(report([{ status: 'failed', message: LOCATOR_MISSING }])), { invariantLines }).reason, 'seeded-failure-wrong-kind');
  assert.equal(
    evaluateSeededRun(summarize(report([{ status: 'timedOut', message: 'Test timeout of 30000ms exceeded.' }])), { invariantLines }).reason,
    'seeded-failure-wrong-kind'
  );
});

test('seeded gate: value mismatch on another line or in a page object -> outside the invariant assertion', () => {
  assert.equal(evaluateSeededRun(summarize(report([{ status: 'failed', message: VALUE_MISMATCH, line: 12 }])), { invariantLines }).reason, 'seeded-failure-outside-invariant-assertion');
  assert.equal(
    evaluateSeededRun(summarize(report([{ status: 'failed', message: VALUE_MISMATCH, file: path.resolve('src/pages/CheckoutPage.ts') }])), { invariantLines }).reason,
    'seeded-failure-outside-invariant-assertion'
  );
});

test('seeded gate: detection in only some repeats -> inconsistent', () => {
  assert.equal(evaluateSeededRun(summarize(report([{ status: 'failed', message: VALUE_MISMATCH }, { status: 'passed' }])), { invariantLines }).reason, 'seeded-detection-inconsistent');
});

test('good gate judges the outcome: an inverted test (test.fail) that fails on the good fixture does not pass', () => {
  // Review probe: testInfo.fail() made the test "expected to fail"; on the good fixture its
  // result status is "failed" but its outcome is "expected"... and when it PASSES the outcome
  // is "unexpected". Neither may count as a pass.
  const invertedFailing = evaluateGoodRun(summarize(report([{ status: 'failed', message: VALUE_MISMATCH, expectedStatus: 'failed' }])));
  assert.equal(invertedFailing.passed, false);
  assert.equal(invertedFailing.reason, 'fails-on-good-fixture');
  assert.match(invertedFailing.detail, /expectedStatus "failed"/);
  const invertedPassing = evaluateGoodRun(summarize(report([{ status: 'passed', expectedStatus: 'failed' }, { status: 'passed', expectedStatus: 'failed' }])));
  assert.equal(invertedPassing.passed, false);
  // A skipped test is not a pass either.
  assert.equal(evaluateGoodRun(summarize(report([{ status: 'skipped', expectedStatus: 'skipped' }]))).passed, false);
});

test('seeded gate judges the outcome: an inverted test that "passes" because it failed is not a detection', () => {
  const inverted = evaluateSeededRun(summarize(report([{ status: 'failed', message: VALUE_MISMATCH, expectedStatus: 'failed' }])), { invariantLines });
  assert.equal(inverted.passed, false);
  assert.equal(inverted.reason, 'seeded-failure-wrong-kind');
});

test('seeded gate: every test must catch the fault, a strong test cannot carry a weak one', () => {
  // Review probe: one invariant test plus a C2-style smoke test in the same file.
  const run = summarize(
    report([
      { status: 'failed', message: VALUE_MISMATCH, title: 'total equals price x quantity' },
      { status: 'passed', title: 'checkout page opens' },
      { status: 'failed', message: VALUE_MISMATCH, title: 'total equals price x quantity' },
      { status: 'passed', title: 'checkout page opens' }
    ])
  );
  const gate = evaluateSeededRun(run, { invariantLines });
  assert.equal(gate.passed, false);
  assert.equal(gate.reason, 'seeded-detection-incomplete');
  assert.match(gate.detail, /"checkout page opens"/);
  // Two strong tests, every repeat: detected.
  const strong = summarize(
    report([
      { status: 'failed', message: VALUE_MISMATCH, title: 'a' },
      { status: 'failed', message: VALUE_MISMATCH, title: 'b' }
    ])
  );
  assert.equal(evaluateSeededRun(strong, { invariantLines }).passed, true);
});

test('verdict: unsafe code is rejected without execution; execution evidence outranks static findings', () => {
  const unsafe = { safety: { passed: false, violations: [{ rule: 'forbidden-member:route', line: 3, detail: 'stub', text: 'page.route' }] }, quality: { passed: true, findings: [] } };
  const rejected = decideVerdict({ staticReview: unsafe, good: null, seeded: null });
  assert.equal(rejected.verdict, 'REJECTED');
  assert.equal(rejected.executed, false);
  assert.equal(rejected.primaryReason, 'static-safety-violation');

  const weak = { safety: { passed: true, violations: [] }, quality: { passed: false, findings: [{ rule: 'no-invariant-assertion', detail: '' }] } };
  const weakVerdict = decideVerdict({ staticReview: weak, good: { passed: true }, seeded: { passed: false, reason: 'seeded-fault-not-detected', detail: '' } });
  assert.equal(weakVerdict.primaryReason, 'seeded-fault-not-detected');
  assert.deepEqual(weakVerdict.reasons.map((reason) => reason.code), ['seeded-fault-not-detected', 'no-invariant-assertion']);

  const good = { safety: { passed: true, violations: [] }, quality: { passed: true, findings: [] } };
  assert.equal(decideVerdict({ staticReview: good, good: { passed: true }, seeded: { passed: true } }).verdict, 'ACCEPTED');
  // A static finding alone still blocks acceptance.
  assert.equal(decideVerdict({ staticReview: weak, good: { passed: true }, seeded: { passed: true } }).verdict, 'REJECTED');
});

test('classifier reports a missing element explicitly instead of an empty Received value', () => {
  const result = /** @type {any} */ (classifyError({ message: LOCATOR_MISSING }));
  assert.equal(result.class, 'assertion-locator-missing');
  assert.equal(result.received, '<element(s) not found> after 5000ms');
});

test('sandbox env is an allowlist: keys and tokens never pass, only names are reported', () => {
  const sandbox = buildSandboxEnv({ PATH: '/bin', OPENAI_API_KEY: 'value-1', GITHUB_TOKEN: 'value-2', MY_APP_SETTING: 'x', HOME: '/home/u' }, { VERIFY_CANDIDATE: 'c.spec.ts' });
  assert.deepEqual(sandbox.passedNames, ['FORCE_COLOR', 'HOME', 'PATH', 'VERIFY_CANDIDATE']);
  assert.deepEqual(sandbox.droppedKnownKeyNames, ['GITHUB_TOKEN', 'OPENAI_API_KEY']);
  assert.equal(sandbox.droppedSecretLikeCount, 2);
  assert.equal(sandbox.droppedCount, 3);
  assert.ok(!JSON.stringify(sandbox).includes('value-'));
  // Unknown secret-like names are dropped and counted, but not listed in reports.
  const other = buildSandboxEnv({ PATH: '/bin', ACME_INTERNAL_TOKEN: 'v' });
  assert.equal(other.droppedSecretLikeCount, 1);
  assert.deepEqual(other.droppedKnownKeyNames, []);
  assert.throws(() => buildSandboxEnv({}, { VERIFY_API_KEY: 'x' }), /secret-like/);
});

test('the verifier refuses to start with secret-looking variables or a .env file unless explicitly allowed', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'verify-host-'));
  try {
    const clean = checkHostEnvironment({ PATH: '/bin', HOME: '/home/u', CI: 'true' }, { repoRoot: dir });
    assert.equal(clean.ok, true);
    const withKey = checkHostEnvironment({ PATH: '/bin', OPENAI_API_KEY: 'value-1', ACME_TOKEN: 'value-2', EMPTY_SECRET: '' }, { repoRoot: dir });
    assert.equal(withKey.ok, false);
    assert.deepEqual(withKey.secretLikeNames, ['ACME_TOKEN', 'OPENAI_API_KEY']);
    assert.deepEqual(withKey.knownKeyNames, ['OPENAI_API_KEY']);
    assert.ok(!describeRefusal(withKey).includes('value-'), 'values are never printed');
    assert.match(describeRefusal(withKey), /--allow-secret-env/);
    assert.equal(checkHostEnvironment({ OPENAI_API_KEY: 'v' }, { repoRoot: dir, allowSecretEnv: true }).ok, true);
    writeFileSync(path.join(dir, '.env.example'), 'X=1');
    assert.equal(checkHostEnvironment({}, { repoRoot: dir }).ok, true, '.env.example is fine');
    writeFileSync(path.join(dir, '.env'), 'X=1');
    const dotEnv = checkHostEnvironment({}, { repoRoot: dir });
    assert.equal(dotEnv.ok, false);
    assert.deepEqual(dotEnv.dotEnvFiles, ['.env']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('offline wrappers drop keys case-insensitively (Windows env names ignore case)', () => {
  /** @type {Record<string, string | undefined>} */
  const env = { openai_api_key: 'v1', OpenAI_Api_Key: 'v2', PATH: '/bin', failure_analyzer_use_openai: 'true' };
  assert.deepEqual(dropEnvNames(env, ['OPENAI_API_KEY']).sort(), ['OpenAI_Api_Key', 'openai_api_key']);
  setEnvName(env, 'FAILURE_ANALYZER_USE_OPENAI', 'false');
  assert.deepEqual(env, { PATH: '/bin', FAILURE_ANALYZER_USE_OPENAI: 'false' });
});

test('reports replace the checkout path with <repo> in raw, JSON-escaped and normalized forms', () => {
  const text = `${REPO_ROOT}/a ${JSON.stringify(REPO_ROOT)} ${REPO_ROOT.replace(/\\/g, '/').toLowerCase()}/b`;
  assert.ok(!redactPaths(text).includes(REPO_ROOT));
  assert.equal(redactPaths(text).split('<repo>').length - 1, 3);
});
