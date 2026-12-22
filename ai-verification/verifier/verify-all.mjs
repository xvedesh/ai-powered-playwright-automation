#!/usr/bin/env node
// Verify every checked-in candidate listed in ai-verification/candidates/manifest.json.
//
//   node ai-verification/verifier/verify-all.mjs [--check-expected] [--only <id>] [--port 4300]
//        [--allow-secret-env]
//
// The vetted reference test runs first as calibration: if it is not ACCEPTED the verifier
// itself is broken (or the fixture is), and the command exits 2 without judging candidates.
// With --check-expected, the exit code is 0 only if every verdict (and primary reason) matches
// the manifest's expectation — this is the CI gate for the verifier.
// Writes ai-verification/reports/summary.{json,md}.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

import { REPO_ROOT } from '../../scripts/lib/playwright-runner.mjs';
import { renderSummaryMarkdown } from './report.mjs';
import { checkHostEnvironment, describeRefusal } from './sandbox-env.mjs';
import { REPORTS_DIR, intFlag, parseArgs, redactPaths, verifyCandidate } from './verify.mjs';

const { flags } = parseArgs(process.argv.slice(2));
const manifestPath = path.join(REPO_ROOT, 'ai-verification', 'candidates', 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const requirementPath = path.join(REPO_ROOT, 'ai-verification', manifest.requirement);
const requirement = JSON.parse(readFileSync(requirementPath, 'utf8'));
const port = flags.port ? Number(flags.port) : undefined;
const goodRuns = intFlag(flags, 'good-runs');
const seededRuns = intFlag(flags, 'seeded-runs');
const started = Date.now();

const allowSecretEnv = flags['allow-secret-env'] === true;
const host = checkHostEnvironment(process.env, { repoRoot: REPO_ROOT, allowSecretEnv });
if (!host.ok) {
  console.error(`[verify-all] ${describeRefusal(host)}`);
  process.exit(2);
}

const common = { requirementPath, port, goodRuns, seededRuns, allowSecretEnv };
console.log(`[verify-all] calibration: reference test ${manifest.reference.file}`);
const calibration = await verifyCandidate({
  ...common,
  candidate: path.join(REPO_ROOT, 'ai-verification', manifest.reference.file),
  id: manifest.reference.id,
  provenance: manifest.reference.provenance
});
if (calibration.verdict !== 'ACCEPTED') {
  console.error(`[verify-all] CALIBRATION FAILED: the vetted reference test was ${calibration.verdict} (${calibration.primaryReason}). The verifier or the fixture is broken; candidates were not judged.`);
  process.exit(2);
}

const selected = manifest.candidates.filter((/** @type {any} */ candidate) => !flags.only || candidate.id === flags.only);
const rows = [];
let harnessError = false;
for (const candidate of selected) {
  console.log(`\n[verify-all] candidate ${candidate.id} (${candidate.file})`);
  const verdict = await verifyCandidate({ ...common, candidate: path.join(REPO_ROOT, 'ai-verification', candidate.file), id: candidate.id, provenance: candidate.provenance });
  harnessError ||= verdict.verdict === 'HARNESS_ERROR';
  const expected = candidate.expected ?? null;
  const matchesExpected = expected ? verdict.verdict === expected.verdict && (!expected.reason || verdict.primaryReason === expected.reason) : null;
  rows.push({
    id: candidate.id,
    file: candidate.file,
    intent: candidate.intent,
    verdict: verdict.verdict,
    primaryReason: verdict.primaryReason,
    reasons: verdict.reasons.map((/** @type {any} */ reason) => reason.code),
    gates: {
      staticSafety: verdict.gates.staticSafety.passed,
      staticInvariant: verdict.gates.staticInvariant.passed,
      goodFixture: verdict.gates.goodFixture.passed,
      seededFault: verdict.gates.seededFault.passed
    },
    failingAssertion: verdict.failingAssertion,
    seededDetail: verdict.gates.seededFault.detail,
    expected,
    matchesExpected,
    report: `ai-verification/reports/${candidate.id}/verdict.md`
  });
}

const mismatches = rows.filter((row) => row.matchesExpected === false);
const overall = harnessError ? 'HARNESS_ERROR' : flags['check-expected'] ? (mismatches.length ? 'FAIL — verdicts differ from expectations' : 'PASS — every verdict matches its expectation') : 'DONE';
const summary = {
  schema: 'ai-test-verification-summary/1',
  label: 'local run, synthetic fixture (fixtures/local-shop), checked-in candidates replayed; no live model call',
  requirement: { id: requirement.id, expression: requirement.invariant.expression, seededFault: requirement.seededFault },
  calibration: { id: manifest.reference.id, verdict: calibration.verdict, failingAssertion: calibration.failingAssertion },
  candidates: rows,
  overall,
  finishedAt: new Date().toISOString(),
  durationMs: Date.now() - started
};
mkdirSync(REPORTS_DIR, { recursive: true });
writeFileSync(path.join(REPORTS_DIR, 'summary.json'), redactPaths(JSON.stringify(summary, null, 2)));
writeFileSync(path.join(REPORTS_DIR, 'summary.md'), redactPaths(renderSummaryMarkdown(summary)));

console.log('\n[verify-all] scorecard');
for (const row of rows) {
  console.log(`  ${row.id.padEnd(40)} ${row.verdict.padEnd(9)} ${String(row.primaryReason ?? '').padEnd(34)} expected ${row.expected?.verdict ?? '-'}${row.matchesExpected === false ? '  <-- MISMATCH' : ''}`);
}
console.log(`[verify-all] ${overall}`);
console.log('[verify-all] report ai-verification/reports/summary.md');
process.exit(harnessError ? 2 : flags['check-expected'] && mismatches.length ? 1 : 0);
