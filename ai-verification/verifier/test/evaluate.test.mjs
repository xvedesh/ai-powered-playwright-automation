import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';

import { classifyError } from '../../../scripts/lib/failure-classifier.mjs';
import { decideVerdict, evaluateGoodRun, evaluateSeededRun, summarizeRun } from '../evaluate.mjs';
import { buildSandboxEnv } from '../sandbox-env.mjs';
import { REPO_ROOT } from '../../../scripts/lib/playwright-runner.mjs';
import { redactPaths } from '../verify.mjs';

const candidateFile = path.resolve('ai-verification/candidates/example.spec.ts');
const VALUE_MISMATCH = 'Error: total\n\nexpect(received).toBe(expected) // Object.is equality\n\nExpected: 2800\nReceived: 1150';
const LOCATOR_MISSING = "Error: total\n\nexpect(locator).toBeVisible() failed\n\nLocator: getByText('Rs. 1500')\nExpected: visible\nTimeout: 5000ms\nError: element(s) not found";

/** @param {Array<{ status: string, message?: string, line?: number, file?: string }>} results */
function report(results, title = 'checkout total') {
  return {
    errors: [],
    stats: {},
    suites: [
      {
        title: 'example.spec.ts',
        specs: results.map((result) => ({
          title,
          file: 'example.spec.ts',
          line: 3,
          tests: [
            {
              projectName: 'verify-chromium',
              status: result.status === 'passed' ? 'expected' : 'unexpected',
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

test('reports replace the checkout path with <repo> in raw, JSON-escaped and normalized forms', () => {
  const text = `${REPO_ROOT}/a ${JSON.stringify(REPO_ROOT)} ${REPO_ROOT.replace(/\\/g, '/').toLowerCase()}/b`;
  assert.ok(!redactPaths(text).includes(REPO_ROOT));
  assert.equal(redactPaths(text).split('<repo>').length - 1, 3);
});
