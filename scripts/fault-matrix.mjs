#!/usr/bin/env node
// Regression proof per coverage gap (Task 1).
//
// Runs the local shop suite once against the good fixture (control, must be green) and
// once per seeded fault in fixtures/local-shop/faults.mjs (each must be detected by the
// tests named in `expectedDetectors`, through an assertion failure, not a timeout or
// setup error). Seeded runs are separate from the normal `npm run test:local`.
//
//   node scripts/fault-matrix.mjs                # control + all faults
//   node scripts/fault-matrix.mjs --fault <id>   # control + one fault
//
// Output: artifacts/local-shop/faults/summary.{json,md} and one JSON report per run.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { dropEnvNames } from './lib/env.mjs';
import { classifyError, evidenceLine, headline } from './lib/failure-classifier.mjs';
import { firstErrorLine, flattenReport, readJsonReport, REPO_ROOT, runPlaywright } from './lib/playwright-runner.mjs';

const { SEEDED_FAULTS } = await import(pathToFileURL(path.join(REPO_ROOT, 'fixtures/local-shop/faults.mjs')).href);

const outRoot = path.join(REPO_ROOT, 'artifacts', 'local-shop', 'faults');
const onlyFault = (() => {
  const index = process.argv.indexOf('--fault');
  return index >= 0 ? process.argv[index + 1] : undefined;
})();

/** @param {string | null} fault */
async function runVariant(fault) {
  const id = fault ?? 'control-no-fault';
  const dir = path.join(outRoot, id);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const reportFile = path.join(dir, 'playwright-report.json');
  const env = {
    ...process.env,
    LOCAL_SHOP_SEEDED_FAULT: fault ?? '',
    PLAYWRIGHT_JSON_OUTPUT_FILE: reportFile,
    LOCAL_SHOP_OUTPUT_DIR: path.join('test-results', 'local-shop-faults', id)
  };
  dropEnvNames(env, ['OPENAI_API_KEY']);
  const started = Date.now();
  const exitCode = await runPlaywright({
    args: ['-c', 'playwright.local.config.ts', '--reporter=json'],
    env,
    replaceEnv: true,
    logFile: path.join(dir, 'run.log')
  });
  const report = readJsonReport(reportFile);
  const tests = report ? flattenReport(report) : [];
  const failed = tests
    .filter((test) => test.status === 'unexpected')
    .map((test) => {
      const result = test.results[test.results.length - 1] ?? {};
      const error = result.errors?.[0] ?? result.error;
      const classified = classifyError(error, { resultStatus: result.status });
      return {
        title: test.titlePath.join(' > '),
        project: test.projectName,
        resultStatus: result.status,
        retry: result.retry,
        class: classified.class,
        firstLine: headline(error),
        expectedVsReceived: evidenceLine(classified),
        location: error?.location ? `${path.relative(REPO_ROOT, error.location.file).replace(/\\/g, '/')}:${error.location.line}` : null
      };
    });
  return {
    id,
    fault,
    exitCode,
    durationMs: Date.now() - started,
    globalErrors: (report?.errors ?? []).map((error) => firstErrorLine(error)),
    stats: report?.stats ?? null,
    total: tests.length,
    failed
  };
}

const faults = onlyFault ? SEEDED_FAULTS.filter((fault) => fault.id === onlyFault) : SEEDED_FAULTS;
if (onlyFault && faults.length === 0) {
  console.error(`Unknown fault ${onlyFault}`);
  process.exit(2);
}

console.log('[fault-matrix] control run against the good fixture ...');
const control = await runVariant(null);
const controlOk = control.exitCode === 0 && control.failed.length === 0 && control.globalErrors.length === 0 && control.total > 0;
console.log(`[fault-matrix] control: ${control.total - control.failed.length}/${control.total} passed (exit ${control.exitCode})`);

const rows = [];
for (const fault of faults) {
  console.log(`[fault-matrix] seeded fault ${fault.id} ...`);
  const run = await runVariant(fault.id);
  const assertionFailures = run.failed.filter((entry) => entry.class === 'assertion-value-mismatch');
  const missing = fault.expectedDetectors.filter(
    (needle) => !assertionFailures.some((entry) => entry.title.toLowerCase().includes(needle.toLowerCase()))
  );
  const detected = run.exitCode !== 0 && run.globalErrors.length === 0 && assertionFailures.length > 0 && missing.length === 0;
  const example = assertionFailures.find((entry) => fault.expectedDetectors.some((needle) => entry.title.toLowerCase().includes(needle.toLowerCase())));
  rows.push({ ...run, gap: fault.gap, description: fault.description, expectedDetectors: fault.expectedDetectors, missingDetectors: missing, detected, example });
  console.log(
    `[fault-matrix]   ${detected ? 'DETECTED' : 'NOT DETECTED'}: ${run.failed.length}/${run.total} tests failed` +
      (example ? ` - e.g. "${example.title}" at ${example.location}: ${example.expectedVsReceived || example.firstLine}` : '') +
      (missing.length ? ` - missing detectors: ${missing.join('; ')}` : '')
  );
}

const allDetected = rows.every((row) => row.detected);
const summary = {
  generatedAt: new Date().toISOString(),
  lane: 'local, synthetic fixture (fixtures/local-shop), chromium + API, retries=0',
  control: { ok: controlOk, total: control.total, failed: control.failed.length, exitCode: control.exitCode, durationMs: control.durationMs },
  faults: rows.map(({ id, gap, description, exitCode, total, failed, detected, missingDetectors, expectedDetectors, example, globalErrors, durationMs }) => ({
    id,
    gap,
    description,
    detected,
    exitCode,
    total,
    failedCount: failed.length,
    failedTests: failed.map((entry) => ({ title: entry.title, class: entry.class, location: entry.location, expectedVsReceived: entry.expectedVsReceived })),
    expectedDetectors,
    missingDetectors,
    exampleAssertion: example ? { test: example.title, location: example.location, firstLine: example.firstLine, expectedVsReceived: example.expectedVsReceived } : null,
    globalErrors,
    durationMs
  })),
  verdict: controlOk && allDetected ? 'PASS: control green and every seeded fault detected by its gap tests' : 'FAIL'
};

mkdirSync(outRoot, { recursive: true });
writeFileSync(path.join(outRoot, 'summary.json'), JSON.stringify(summary, null, 2));
const md = [
  '# Local shop fault matrix (regression proof per gap)',
  '',
  `Generated: ${summary.generatedAt} - ${summary.lane}`,
  '',
  `Control (good fixture): ${control.total - control.failed.length}/${control.total} passed, exit ${control.exitCode}`,
  '',
  '| Seeded fault | Gap | Detected | Failed tests | Example failing assertion |',
  '|---|---|---|---|---|',
  ...summary.faults.map(
    (row) =>
      `| \`${row.id}\` | ${row.gap} | ${row.detected ? 'yes' : '**no**'} | ${row.failedCount}/${row.total} | ${
        row.exampleAssertion ? `${row.exampleAssertion.test} (${row.exampleAssertion.location}): ${row.exampleAssertion.expectedVsReceived || row.exampleAssertion.firstLine}` : '-'
      } |`
  ),
  '',
  `Verdict: ${summary.verdict}`,
  ''
].join('\n');
writeFileSync(path.join(outRoot, 'summary.md'), md);
console.log(`\n${md}`);
process.exit(controlOk && allDetected ? 0 : 1);
