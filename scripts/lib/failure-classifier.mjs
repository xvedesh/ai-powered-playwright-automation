// Classify a Playwright test error (from the JSON reporter) into a failure class, and
// extract the expected-vs-received evidence. Used by the fault matrix (Task 1) and the
// AI test verifier (Task 2), so "the test failed" is never confused with "an assertion
// caught a wrong value".

import { stripAnsi } from './playwright-runner.mjs';

/**
 * Failure classes:
 *  - assertion-value-mismatch : expect(...) matcher failed and reported expected vs received
 *  - assertion-locator-missing: a locator assertion failed because the element was not found
 *  - assertion-other          : expect(...) failed without an expected/received pair
 *  - test-timeout             : the test exceeded its timeout
 *  - action-timeout           : a locator action / navigation timed out (no assertion)
 *  - navigation-error         : page.goto / network failure (connection refused, aborted, ...)
 *  - setup-error              : fixture / beforeAll / global setup failure
 *  - other-error              : anything else (thrown errors, syntax errors, ...)
 */

const MATCHER_LINE = /^(?:Error:\s*)?expect(?:\.soft|\.poll)?\(([^)]*)\)\.(?:not\.)?(\w+)\(/m;

/** @param {any} error */
export function classifyError(error, { resultStatus } = /** @type {{ resultStatus?: string }} */ ({})) {
  const message = stripAnsi(error?.message ?? error?.value ?? '');
  const matcher = message.match(MATCHER_LINE);
  if (resultStatus === 'timedOut' || /Test timeout of \d+ms exceeded/.test(message)) {
    return { class: 'test-timeout', matcher: matcher?.[2] ?? null };
  }
  if (matcher) {
    const evidence = extractExpectedReceived(message);
    if (/element\(s\) not found|Received: <element\(s\) not found>/.test(message)) {
      return { class: 'assertion-locator-missing', matcher: matcher[2], subject: matcher[1], ...evidence };
    }
    if (evidence.expected !== null || evidence.received !== null || evidence.diff.length > 0) {
      return { class: 'assertion-value-mismatch', matcher: matcher[2], subject: matcher[1], ...evidence };
    }
    return { class: 'assertion-other', matcher: matcher[2], subject: matcher[1], ...evidence };
  }
  if (/net::ERR_|ECONNREFUSED|ERR_CONNECTION|page\.goto:|apiRequestContext\.\w+: (connect|getaddrinfo)/.test(message)) {
    return { class: 'navigation-error', matcher: null };
  }
  if (/Timeout \d+ms exceeded/.test(message)) {
    return { class: 'action-timeout', matcher: null };
  }
  if (/fixture|beforeAll|beforeEach|globalSetup|Error in global setup/i.test(message) && !/at .*\.spec\.ts/.test(error?.stack ?? '')) {
    return { class: 'setup-error', matcher: null };
  }
  return { class: 'other-error', matcher: null };
}

/** @param {string} message */
export function extractExpectedReceived(message) {
  const lines = stripAnsi(message).split('\n');
  /** @param {RegExp} pattern */
  const pick = (pattern) => {
    const line = lines.find((entry) => pattern.test(entry));
    return line ? line.replace(pattern, '').trim() : null;
  };
  const expected = pick(/^\s*Expected(?: \w+)?:\s?/);
  let received = pick(/^\s*Received(?: \w+)?:\s?/);
  // Locator assertions on a missing element print "Error: element(s) not found" instead of a
  // Received line (Playwright >= 1.5x); report that explicitly, with the timeout it waited.
  if (received === null && lines.some((line) => /element\(s\) not found/.test(line))) {
    const timeout = pick(/^\s*Timeout:\s?/);
    received = `<element(s) not found>${timeout ? ` after ${timeout}` : ''}`;
  }
  // toEqual / toMatchObject diffs: keep the changed lines only.
  const diff = lines
    .filter((line) => /^[-+] {2,}\S/.test(line) || /^[-+]\s{4,}"/.test(line))
    .slice(0, 8)
    .map((line) => line.trimEnd());
  return { expected, received, diff };
}

/** Short human-readable evidence string, e.g. "Expected: 3550 | Received: 1900". */
/** @param {{ expected?: string | null, received?: string | null, diff?: string[] }} evidence */
export function evidenceLine(evidence) {
  if (evidence.expected !== null && evidence.expected !== undefined) {
    return `Expected: ${evidence.expected} | Received: ${evidence.received ?? '(none)'}`;
  }
  if (evidence.diff && evidence.diff.length) {
    return evidence.diff.join(' / ');
  }
  return '';
}

/** First line of the assertion message (custom message or matcher line). */
/** @param {any} error */
export function headline(error) {
  const message = stripAnsi(error?.message ?? '');
  return message.split('\n').find((line) => line.trim())?.trim() ?? '';
}
