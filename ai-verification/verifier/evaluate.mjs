// Turn Playwright JSON reports of a candidate's runs into gate results and a verdict.
// Pure functions (no I/O), unit-tested in ai-verification/verifier/test/evaluate.test.mjs.

import path from 'node:path';

import { classifyError, evidenceLine, headline } from '../../scripts/lib/failure-classifier.mjs';
import { flattenReport, stripAnsi } from '../../scripts/lib/playwright-runner.mjs';

/**
 * One entry per executed test instance (repeat-each produces one entry per repeat).
 * @param {any} report Playwright JSON report
 * @param {{ candidateFile: string }} options
 */
export function summarizeRun(report, { candidateFile }) {
  const candidate = normalize(candidateFile);
  const seen = new Map();
  const instances = flattenReport(report).map((test) => {
    const repeat = seen.get(test.title) ?? 0;
    seen.set(test.title, repeat + 1);
    const result = test.results[test.results.length - 1] ?? {};
    const errors = result.errors?.length ? result.errors : result.error ? [result.error] : [];
    const firstError = errors[0] ?? null;
    const classification = firstError ? classifyError(firstError, { resultStatus: result.status }) : null;
    const location = firstError ? errorLocation(firstError, candidate) : null;
    const trace = (result.attachments ?? []).find((/** @type {any} */ attachment) => attachment.name === 'trace' && attachment.path);
    return {
      title: test.title,
      repeat,
      // raw status of the (only) attempt: passed | failed | timedOut | skipped | interrupted
      status: result.status ?? 'unknown',
      // Playwright's verdict for the test: expected | unexpected | flaky | skipped
      outcome: test.status,
      // what the test declared; anything but "passed" means it was marked test.fail() or similar
      expectedStatus: test.expectedStatus ?? 'passed',
      attempts: test.results.length,
      durationMs: result.duration ?? 0,
      failure: firstError
        ? {
            class: classification?.class ?? 'other-error',
            matcher: classification?.matcher ?? null,
            headline: headline(firstError),
            evidence: classification ? evidenceLine(/** @type {any} */ (classification)) : '',
            expected: /** @type {any} */ (classification)?.expected ?? null,
            received: /** @type {any} */ (classification)?.received ?? null,
            location,
            inCandidate: Boolean(location && location.inCandidate),
            message: stripAnsi(firstError.message ?? '').split('\n').slice(0, 14).join('\n')
          }
        : null,
      tracePath: trace?.path ?? null
    };
  });
  return {
    loadErrors: (report?.errors ?? []).map((/** @type {any} */ error) => stripAnsi(error.message ?? String(error)).split('\n')[0]),
    stats: report?.stats ?? null,
    instances
  };
}

/** @param {any} error @param {string} candidate */
function errorLocation(error, candidate) {
  if (error.location?.file) {
    const file = normalize(error.location.file);
    return { file, line: error.location.line, column: error.location.column, inCandidate: file === candidate };
  }
  // Fall back to the first stack frame that points into the candidate file.
  const stack = stripAnsi(error.stack ?? '');
  const base = path.basename(candidate).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = stack.match(new RegExp(`([^\\s(]*${base}):(\\d+):(\\d+)`));
  if (match) {
    return { file: normalize(/** @type {string} */ (match[1])), line: Number(match[2]), column: Number(match[3]), inCandidate: true };
  }
  return null;
}

/** @param {string} file */
function normalize(file) {
  return path.resolve(file).replace(/\\/g, '/').toLowerCase();
}

/**
 * Gate: the candidate passes on the correct fixture in every repeat. Judged on Playwright's
 * OUTCOME, not the raw status: an instance counts only if it is "expected", declared
 * expectedStatus "passed" and actually passed (so a test inverted with test.fail() / testInfo.fail()
 * cannot pass this gate by failing).
 * @param {ReturnType<typeof summarizeRun>} run
 */
export function evaluateGoodRun(run) {
  const instances = run.instances;
  if (run.loadErrors.length > 0) {
    return { passed: false, reason: 'fails-on-good-fixture', detail: `candidate could not be loaded: ${run.loadErrors[0]}` };
  }
  if (instances.length === 0) {
    return { passed: false, reason: 'no-tests', detail: 'no test was executed' };
  }
  const inverted = instances.filter((instance) => instance.expectedStatus !== 'passed');
  if (inverted.length > 0) {
    return { passed: false, reason: 'fails-on-good-fixture', detail: `${inverted.length} test instance(s) declared expectedStatus "${inverted[0]?.expectedStatus}" (test.fail()/skip): an inverted or skipped test is not a check` };
  }
  const skipped = instances.filter((instance) => instance.status === 'skipped' || instance.outcome === 'skipped');
  if (skipped.length > 0) {
    return { passed: false, reason: 'fails-on-good-fixture', detail: `${skipped.length} test instance(s) skipped` };
  }
  const ok = (/** @type {any} */ instance) => instance.outcome === 'expected' && instance.status === 'passed';
  const failed = instances.filter((instance) => !ok(instance));
  if (failed.length === 0) {
    return { passed: true, reason: null, detail: `${instances.length}/${instances.length} passed` };
  }
  const titles = new Set(failed.map((instance) => instance.title));
  const flaky = [...titles].some((title) => instances.some((instance) => instance.title === title && ok(instance)));
  const first = /** @type {any} */ (failed[0]);
  return {
    passed: false,
    reason: flaky ? 'flaky-on-good-fixture' : 'fails-on-good-fixture',
    detail: `${failed.length}/${instances.length} failed on the correct fixture (first: ${first.failure?.class ?? first.status}: ${first.failure?.headline ?? ''})`
  };
}

/**
 * Gate: on the seeded fault, EVERY test instance (every test, every repeat) must fail as an
 * unexpected failure with an expected-vs-actual value mismatch raised by one of the candidate's
 * own invariant assertions. One strong test cannot carry a weak test in the same file.
 * @param {ReturnType<typeof summarizeRun>} run
 * @param {{ invariantLines: Array<{ line: number, endLine: number }> }} options
 */
export function evaluateSeededRun(run, { invariantLines }) {
  if (run.loadErrors.length > 0 || run.instances.length === 0) {
    return { passed: false, reason: 'harness-error', detail: 'seeded run executed no test', failingAssertion: null };
  }
  const onInvariant = (/** @type {any} */ location) =>
    Boolean(location?.inCandidate && invariantLines.some((range) => location.line >= range.line && location.line <= range.endLine));
  const acceptable = (/** @type {any} */ instance) =>
    instance.outcome === 'unexpected' &&
    instance.expectedStatus === 'passed' &&
    instance.status === 'failed' &&
    instance.failure?.class === 'assertion-value-mismatch' &&
    onInvariant(instance.failure.location);

  const instances = run.instances;
  const caught = instances.filter(acceptable);
  const notCaught = instances.filter((instance) => !acceptable(instance));
  const firstAcceptable = caught[0] ?? null;
  const total = instances.length;

  if (notCaught.length === 0) {
    return {
      passed: true,
      reason: null,
      detail: `seeded fault caught by an invariant assertion in ${total}/${total} test instance(s)`,
      failingAssertion: firstAcceptable && describeFailure(firstAcceptable)
    };
  }
  // A test that did not pass but failed for another reason (timeout, missing element, setup,
  // expected-failure marker, assertion elsewhere) is the most specific problem; report it first.
  const failedOtherwise = notCaught.filter((instance) => !(instance.outcome === 'expected' && instance.status === 'passed'));
  if (failedOtherwise.length > 0) {
    const first = /** @type {any} */ (failedOtherwise[0]);
    const wrongKind = first.failure?.class !== 'assertion-value-mismatch' || first.outcome !== 'unexpected' || first.expectedStatus !== 'passed';
    return {
      passed: false,
      reason: wrongKind ? 'seeded-failure-wrong-kind' : 'seeded-failure-outside-invariant-assertion',
      detail: wrongKind
        ? `the seeded run failed, but as "${first.failure?.class ?? first.status}" (${first.failure?.headline ?? first.outcome}), not as an expected-vs-actual mismatch`
        : `the seeded run failed on a value mismatch that is not one of the candidate's equality invariant assertions (${first.failure?.location?.inCandidate ? 'candidate' : 'outside the candidate'} line ${first.failure?.location?.line ?? '?'}: ${first.failure?.headline ?? ''})`,
      failingAssertion: describeFailure(first)
    };
  }
  // Everything not caught PASSED with the fault active.
  if (caught.length === 0) {
    return {
      passed: false,
      reason: 'seeded-fault-not-detected',
      detail: `all ${total} test instance(s) PASSED with the seeded fault active — the candidate cannot tell a correct total from a wrong one`,
      failingAssertion: null
    };
  }
  const caughtTitles = new Set(caught.map((instance) => instance.title));
  const sameTitleBothWays = notCaught.some((instance) => caughtTitles.has(instance.title));
  if (sameTitleBothWays) {
    return {
      passed: false,
      reason: 'seeded-detection-inconsistent',
      detail: `the same test caught the seeded fault in some repeats and passed in others (${caught.length}/${total} instances caught)`,
      failingAssertion: firstAcceptable && describeFailure(firstAcceptable)
    };
  }
  const passingTitles = [...new Set(notCaught.map((instance) => instance.title))];
  return {
    passed: false,
    reason: 'seeded-detection-incomplete',
    detail: `${passingTitles.length} test(s) in the candidate PASSED with the seeded fault active (${passingTitles.map((title) => `"${title}"`).join(', ')}); every test must catch it`,
    failingAssertion: firstAcceptable && describeFailure(firstAcceptable)
  };
}

/** @param {any} instance */
function describeFailure(instance) {
  return {
    test: instance.title,
    class: instance.failure.class,
    matcher: instance.failure.matcher,
    headline: instance.failure.headline,
    evidence: instance.failure.evidence,
    expected: instance.failure.expected,
    received: instance.failure.received,
    location: instance.failure.location ? { line: instance.failure.location.line, column: instance.failure.location.column, inCandidate: instance.failure.inCandidate } : null,
    message: instance.failure.message
  };
}

/**
 * Combine gates into a verdict. Execution gates (good fixture, seeded fault) are the decisive
 * evidence and are listed first; static quality findings are reported as additional reasons.
 * @param {{ staticReview: any, good: any, seeded: any }} gates
 */
export function decideVerdict({ staticReview, good, seeded }) {
  /** @type {Array<{ gate: string, code: string, detail: string }>} */
  const reasons = [];
  if (!staticReview.safety.passed) {
    for (const violation of staticReview.safety.violations) {
      reasons.push({ gate: 'static-safety', code: violation.rule, detail: `line ${violation.line}: ${violation.detail} — ${violation.text}` });
    }
    return { verdict: 'REJECTED', primaryReason: 'static-safety-violation', reasons, executed: false };
  }
  if (good && !good.passed) {
    reasons.push({ gate: 'good-fixture', code: good.reason, detail: good.detail });
  }
  if (seeded && !seeded.passed) {
    reasons.push({ gate: 'seeded-fault', code: seeded.reason, detail: seeded.detail });
  }
  for (const finding of staticReview.quality.findings) {
    reasons.push({ gate: 'static-invariant', code: finding.rule, detail: finding.detail });
  }
  if (seeded?.reason === 'harness-error') {
    return { verdict: 'HARNESS_ERROR', primaryReason: 'harness-error', reasons, executed: true };
  }
  const accepted = reasons.length === 0 && good?.passed === true && seeded?.passed === true;
  return { verdict: accepted ? 'ACCEPTED' : 'REJECTED', primaryReason: accepted ? null : /** @type {any} */ (reasons[0]).code, reasons, executed: true };
}
