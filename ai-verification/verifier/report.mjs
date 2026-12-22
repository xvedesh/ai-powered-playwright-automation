// Markdown rendering for verdicts and the verify-all summary.

const mark = (/** @type {boolean | null | undefined} */ passed) => (passed === true ? 'PASS' : passed === false ? 'FAIL' : 'not run');
const cell = (/** @type {unknown} */ value) => String(value ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

/** @param {any} verdict @param {any} staticReview */
export function renderVerdictMarkdown(verdict, staticReview) {
  const lines = [];
  lines.push(`# Verdict: ${verdict.verdict} — ${verdict.candidate.id}`);
  lines.push('');
  lines.push(`> ${verdict.label}`);
  lines.push('');
  lines.push('| Item | Value |');
  lines.push('|---|---|');
  lines.push(`| Candidate | \`${verdict.candidate.file}\` (sha256 \`${verdict.candidate.sha256.slice(0, 12)}\`) |`);
  if (verdict.candidate.provenance) {
    lines.push(`| Provenance | ${cell(verdict.candidate.provenance.method)} |`);
  }
  lines.push(`| Requirement | ${verdict.requirement.id} — invariant ${verdict.requirement.invariant}: \`${verdict.requirement.expression}\` |`);
  lines.push(`| Seeded fault | \`${verdict.requirement.seededFault}\` (test-only fixture variant) |`);
  lines.push(`| Verdict | **${verdict.verdict}**${verdict.primaryReason ? ` — primary reason \`${verdict.primaryReason}\`` : ''} |`);
  lines.push(`| Runner | Playwright ${verdict.verifier.playwright}, Node ${verdict.verifier.node}, \`${verdict.verifier.config}\`, retries ${verdict.verifier.retries}, workers ${verdict.verifier.workers} |`);
  lines.push('');
  lines.push('## Gates');
  lines.push('');
  lines.push('| Gate | Result | Detail |');
  lines.push('|---|---|---|');
  lines.push(`| 1. Static safety filter (a violation means the candidate is not executed) | ${mark(verdict.gates.staticSafety.passed)} | ${verdict.gates.staticSafety.violations} violation(s) |`);
  lines.push(
    `| 2. Static invariant assertion | ${mark(verdict.gates.staticInvariant.passed)} | ${verdict.gates.staticInvariant.invariantAssertionLines.length ? `invariant expect() at line(s) ${verdict.gates.staticInvariant.invariantAssertionLines.join(', ')}` : 'no expect() relates a total to unit price x quantity'} |`
  );
  lines.push(`| 3. Correct fixture, ${verdict.verifier.goodRuns}x (flakiness) | ${mark(verdict.gates.goodFixture.passed)} | ${cell(verdict.gates.goodFixture.detail)} |`);
  lines.push(`| 4. Seeded fault, ${verdict.verifier.seededRuns}x, must fail on the invariant | ${mark(verdict.gates.seededFault.passed)} | ${cell(verdict.gates.seededFault.detail)} |`);
  lines.push('');
  if (verdict.reasons.length) {
    lines.push('## Reasons');
    lines.push('');
    for (const reason of verdict.reasons) {
      lines.push(`- \`${reason.code}\` (${reason.gate}): ${reason.detail}`);
    }
    lines.push('');
  }
  if (verdict.failingAssertion) {
    const failure = verdict.failingAssertion;
    lines.push('## Failing assertion on the seeded fault');
    lines.push('');
    lines.push(`- Test: ${failure.test}`);
    lines.push(`- Class: \`${failure.class}\` (matcher \`${failure.matcher}\`) at candidate line ${failure.location?.line ?? '?'}`);
    lines.push(`- Assertion: ${failure.headline}`);
    if (failure.evidence) lines.push(`- Evidence: \`${failure.evidence}\``);
    lines.push('');
    lines.push('```text');
    lines.push(failure.message);
    lines.push('```');
    lines.push('');
  }
  if (staticReview.safety.violations.length) {
    lines.push('## Static safety violations (candidate was not executed)');
    lines.push('');
    lines.push('| Line | Rule | Detail | Code |');
    lines.push('|---|---|---|---|');
    for (const violation of staticReview.safety.violations) {
      lines.push(`| ${violation.line} | \`${violation.rule}\` | ${cell(violation.detail)} | \`${cell(violation.text)}\` |`);
    }
    lines.push('');
  }
  if (staticReview.assertions.length) {
    lines.push('## Assertions found');
    lines.push('');
    lines.push('| Line | Matcher | Subject | Expected | Invariant |');
    lines.push('|---|---|---|---|---|');
    for (const assertion of staticReview.assertions) {
      lines.push(`| ${assertion.line} | \`${assertion.negated ? 'not.' : ''}${assertion.matcher}\` | \`${cell(assertion.subject)}\` | \`${cell(assertion.expected)}\` | ${assertion.invariant ? 'yes' : 'no'} |`);
    }
    lines.push('');
  }
  if (verdict.runEnvironment?.passedEnvNames) {
    lines.push('## Run environment (guards, not a sandbox)');
    lines.push('');
    lines.push(
      `- Environment: allowlist only — ${verdict.runEnvironment.passedEnvNames.length} variables passed (${verdict.runEnvironment.passedEnvNames.map((/** @type {string} */ name) => `\`${name}\``).join(', ')}), ${verdict.runEnvironment.droppedEnvCount} dropped, of which ${verdict.runEnvironment.droppedSecretLikeEnvCount} secret-like${verdict.runEnvironment.droppedKnownKeyNames.length ? ` (including ${verdict.runEnvironment.droppedKnownKeyNames.map((/** @type {string} */ name) => `\`${name}\``).join(', ')})` : ''}. Values are never recorded.`
    );
    lines.push(
      '- Network: baseURL `http://127.0.0.1:<port>` only. Non-loopback hosts go to a dead proxy; the `@fixtures/local-shop` egress guard refuses any other origin (other loopback ports included) and the harness-only `/__fixture/*` endpoints in the browser and the API contexts, and fails the test if anything was refused.'
    );
    lines.push('- Limits: the static review is a filter and the guards are in-process; neither is a sandbox. Untrusted generated candidates belong in an isolated, credential-free, network-less environment.');
    lines.push('');
  }
  if (verdict.hostEnvironment) {
    const host = verdict.hostEnvironment;
    lines.push('## Host environment check');
    lines.push('');
    lines.push(
      `- The verifier refuses to start while the parent environment holds secret-looking variables or the repo holds a .env file. This run: ${host.secretLikeVariablesInParent} secret-looking variable(s) in the parent${host.knownKeyNamesInParent.length ? ` (including ${host.knownKeyNamesInParent.map((/** @type {string} */ name) => `\`${name}\``).join(', ')})` : ''}, ${host.dotEnvFilesInRepo} .env file(s); --allow-secret-env ${host.allowSecretEnvFlag ? 'WAS passed' : 'was not passed'}.`
    );
    lines.push('');
  }
  lines.push('## Artifacts');
  lines.push('');
  for (const [name, file] of Object.entries(verdict.artifacts)) {
    lines.push(`- ${name}: \`${file}\``);
  }
  lines.push('');
  return lines.join('\n');
}

/** @param {any} summary */
export function renderSummaryMarkdown(summary) {
  const lines = [];
  lines.push('# AI test proposal verification — scorecard');
  lines.push('');
  lines.push(`> ${summary.label}`);
  lines.push('');
  lines.push(`Requirement: **${summary.requirement.id}** — invariant \`${summary.requirement.expression}\`; seeded fault \`${summary.requirement.seededFault}\`.`);
  lines.push('');
  lines.push(`Calibration (vetted reference test): **${summary.calibration.verdict}**${summary.calibration.failingAssertion ? ` — seeded failure \`${cell(summary.calibration.failingAssertion.evidence)}\`` : ''}`);
  lines.push('');
  lines.push('| Candidate | Intent | Static safety | Invariant expect | Correct fixture | Seeded fault | Verdict | Reason | Expected | Match |');
  lines.push('|---|---|---|---|---|---|---|---|---|---|');
  for (const row of summary.candidates) {
    lines.push(
      `| \`${row.id}\` | ${cell(row.intent)} | ${mark(row.gates.staticSafety)} | ${mark(row.gates.staticInvariant)} | ${mark(row.gates.goodFixture)} | ${mark(row.gates.seededFault)} | **${row.verdict}** | ${row.primaryReason ? `\`${row.primaryReason}\`` : '—'} | ${row.expected ? `${row.expected.verdict}${row.expected.reason ? ` / \`${row.expected.reason}\`` : ''}` : '—'} | ${row.matchesExpected === null ? '—' : row.matchesExpected ? 'yes' : '**NO**'} |`
    );
  }
  lines.push('');
  lines.push('Seeded-fault evidence per candidate:');
  lines.push('');
  for (const row of summary.candidates) {
    lines.push(`- \`${row.id}\`: ${row.failingAssertion ? `${cell(row.failingAssertion.headline)} — \`${cell(row.failingAssertion.evidence || row.failingAssertion.class)}\` (line ${row.failingAssertion.location?.line ?? '?'}, ${row.failingAssertion.class})` : cell(row.seededDetail)}`);
  }
  lines.push('');
  lines.push(`Overall: **${summary.overall}** (${summary.durationMs} ms)`);
  lines.push('');
  return lines.join('\n');
}
