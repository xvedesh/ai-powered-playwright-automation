#!/usr/bin/env node
// AI test proposal verifier.
//
//   node ai-verification/verifier/verify.mjs <candidate.spec.ts> [--id <id>] [--good-runs 3]
//        [--seeded-runs 2] [--port 4300] [--requirement <req.json>] [--out <dir>]
//        [--allow-secret-env]
//
// A candidate test is ACCEPTED only if it
//   1. passes static review (safety: no stubbing, sleeps, non-relative URLs, harness endpoints,
//      process/module/reflection access, credentials, hide/focus/invert modifiers; quality: an
//      equality expect() on the requirement's invariant);
//   2. passes on the correct local fixture in every one of --good-runs repeats, judged on
//      Playwright's outcome ("expected" with expectedStatus "passed"), not the raw status;
//   3. on the seeded regression, EVERY test fails in EVERY one of --seeded-runs repeats, as an
//      unexpected expected-vs-actual mismatch raised by the candidate's own invariant assertion.
// Runs use playwright.verify.config.ts (retries 0, one worker, local baseURL, egress guard) with
// an allowlisted environment: no API keys or tokens reach the candidate. The verifier refuses to
// start while the parent environment has secret-looking variables or the repo has a .env file,
// unless --allow-secret-env is passed. None of this is a sandbox: run untrusted generated
// candidates in an isolated, credential-free, network-less environment.
//
// Exit codes: 0 ACCEPTED, 1 REJECTED, 2 harness error. Writes ai-verification/reports/<id>/.

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { REPO_ROOT, readJsonReport, runPlaywright } from '../../scripts/lib/playwright-runner.mjs';
import { decideVerdict, evaluateGoodRun, evaluateSeededRun, summarizeRun } from './evaluate.mjs';
import { renderVerdictMarkdown } from './report.mjs';
import { buildSandboxEnv, checkHostEnvironment, describeRefusal } from './sandbox-env.mjs';
import { reviewSource } from './static-review.mjs';

export const DEFAULT_REQUIREMENT = path.join(REPO_ROOT, 'ai-verification', 'requirements', 'REQ-CHECKOUT-TOTAL-001.json');
export const REPORTS_DIR = path.join(REPO_ROOT, 'ai-verification', 'reports');
const HARNESS_ERROR = /global setup|globalSetup|webServer|is already used|Process from config\.webServer|refused to start/i;

export class HostEnvironmentRefusal extends Error {}

/**
 * @param {{ candidate: string, id?: string, requirementPath?: string, goodRuns?: number, seededRuns?: number,
 *           port?: number, outDir?: string, provenance?: any, allowSecretEnv?: boolean, log?: (line: string) => void }} options
 */
export async function verifyCandidate(options) {
  const started = Date.now();
  const log = options.log ?? ((/** @type {string} */ line) => console.log(line));
  const host = checkHostEnvironment(process.env, { repoRoot: REPO_ROOT, allowSecretEnv: options.allowSecretEnv === true });
  if (!host.ok) {
    throw new HostEnvironmentRefusal(describeRefusal(host));
  }
  if (host.allowSecretEnv && (host.secretLikeCount > 0 || host.dotEnvFiles.length > 0)) {
    log(`[verify] --allow-secret-env: proceeding with ${host.secretLikeCount} secret-looking variable(s) in the parent environment${host.dotEnvFiles.length ? ` and ${host.dotEnvFiles.join(', ')} in the repo` : ''}; none of them is passed to the candidate run.`);
  }
  const candidateFile = path.resolve(options.candidate);
  const relativeCandidate = path.relative(REPO_ROOT, candidateFile).replace(/\\/g, '/');
  const id = options.id ?? path.basename(candidateFile).replace(/\.spec\.ts$/, '');
  const requirementPath = options.requirementPath ?? DEFAULT_REQUIREMENT;
  const requirement = JSON.parse(readFileSync(requirementPath, 'utf8'));
  const goodRuns = options.goodRuns ?? requirement.acceptance?.goodRuns ?? 3;
  const seededRuns = options.seededRuns ?? requirement.acceptance?.seededRuns ?? 2;
  const port = options.port ?? 4300;
  const outDir = path.resolve(options.outDir ?? path.join(REPORTS_DIR, id));
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  if (!existsSync(candidateFile)) {
    throw new Error(`candidate not found: ${options.candidate}`);
  }
  const source = readFileSync(candidateFile, 'utf8');
  const sha256 = createHash('sha256').update(source).digest('hex');

  // 1. Static review (no execution).
  const staticReview = reviewSource(source, { fileName: path.basename(candidateFile), signals: requirement.invariant?.staticSignals });
  writeFileSync(path.join(outDir, 'static-review.json'), JSON.stringify(staticReview, null, 2));
  log(`[verify] ${id}: static review — safety ${staticReview.safety.passed ? 'PASS' : `FAIL (${staticReview.safety.violations.length} violation(s))`}, invariant assertion ${staticReview.invariantAssertions.length ? `found at line(s) ${staticReview.invariantAssertions.map((a) => a.line).join(', ')}` : 'NOT found'}`);

  /** @type {any} */
  let good = null;
  /** @type {any} */
  let seeded = null;
  /** @type {any} */
  const runs = {};
  let sandbox = null;

  if (staticReview.safety.passed) {
    const run = async (/** @type {'good' | 'seeded'} */ variant) => {
      const runDir = path.join(outDir, variant);
      const repeatEach = variant === 'good' ? goodRuns : seededRuns;
      const env = buildSandboxEnv(process.env, {
        VERIFY_CANDIDATE: candidateFile,
        VERIFY_PORT: String(port),
        VERIFY_REPEAT_EACH: String(repeatEach),
        VERIFY_SEEDED_FAULT: variant === 'seeded' ? requirement.seededFault : '',
        VERIFY_OUTPUT_DIR: path.join(runDir, 'test-results'),
        VERIFY_JSON_FILE: path.join(runDir, 'report.json')
      });
      sandbox = {
        passedEnvNames: env.passedNames,
        droppedEnvCount: env.droppedCount,
        droppedSecretLikeEnvCount: env.droppedSecretLikeCount,
        droppedKnownKeyNames: env.droppedKnownKeyNames
      };
      log(`[verify] ${id}: ${variant === 'good' ? 'correct fixture' : `SEEDED FAULT ${requirement.seededFault}`} — ${repeatEach} run(s), retries 0`);
      const exitCode = await runPlaywright({
        args: ['-c', 'playwright.verify.config.ts'],
        env: env.env,
        replaceEnv: true,
        logFile: path.join(runDir, 'console.log')
      });
      const report = readJsonReport(path.join(runDir, 'report.json'));
      const consoleText = existsSync(path.join(runDir, 'console.log')) ? readFileSync(path.join(runDir, 'console.log'), 'utf8') : '';
      if (!report || (report.errors ?? []).some((/** @type {any} */ error) => HARNESS_ERROR.test(error.message ?? ''))) {
        return { exitCode, harnessError: (report?.errors?.[0]?.message ?? consoleText.split('\n').slice(-8).join('\n')).slice(0, 800), summary: null };
      }
      return { exitCode, harnessError: null, summary: summarizeRun(report, { candidateFile }) };
    };

    // 2. Correct fixture, repeated.
    const goodRun = await run('good');
    if (goodRun.harnessError) {
      return finish({ verdict: 'HARNESS_ERROR', primaryReason: 'harness-error', reasons: [{ gate: 'good-fixture', code: 'harness-error', detail: goodRun.harnessError }], executed: true });
    }
    good = evaluateGoodRun(/** @type {any} */ (goodRun.summary));
    runs.good = { exitCode: goodRun.exitCode, repeatEach: goodRuns, gate: good, instances: goodRun.summary?.instances };
    log(`[verify] ${id}: correct fixture gate ${good.passed ? 'PASS' : 'FAIL'} — ${good.detail}`);

    // 3. Seeded fault, repeated (only meaningful if the candidate passes on the correct fixture).
    if (good.passed) {
      const seededRun = await run('seeded');
      if (seededRun.harnessError) {
        return finish({ verdict: 'HARNESS_ERROR', primaryReason: 'harness-error', reasons: [{ gate: 'seeded-fault', code: 'harness-error', detail: seededRun.harnessError }], executed: true });
      }
      seeded = evaluateSeededRun(/** @type {any} */ (seededRun.summary), { invariantLines: staticReview.invariantAssertions });
      runs.seeded = { exitCode: seededRun.exitCode, repeatEach: seededRuns, gate: seeded, instances: seededRun.summary?.instances };
      log(`[verify] ${id}: seeded fault gate ${seeded.passed ? 'PASS' : 'FAIL'} — ${seeded.detail}`);
    } else {
      runs.seeded = { skipped: true, detail: 'not run: the candidate does not pass on the correct fixture' };
    }
  }

  return finish(decideVerdict({ staticReview, good, seeded }));

  /** @param {{ verdict: string, primaryReason: string | null, reasons: any[], executed: boolean }} decision */
  function finish(decision) {
    const failingAssertion = seeded?.failingAssertion ?? null;
    /** @type {Record<string, string>} */
    const artifacts = { staticReview: 'static-review.json', verdictJson: 'verdict.json', verdictMarkdown: 'verdict.md' };
    const seededTrace = runs.seeded?.instances?.find((/** @type {any} */ instance) => instance.tracePath && instance.status !== 'passed')?.tracePath;
    if (seededTrace && existsSync(seededTrace)) {
      copyFileSync(seededTrace, path.join(outDir, 'seeded-failure-trace.zip'));
      artifacts.seededFailureTrace = 'seeded-failure-trace.zip';
    }
    const goodTrace = runs.good?.instances?.find((/** @type {any} */ instance) => instance.tracePath && instance.status !== 'passed')?.tracePath;
    if (goodTrace && existsSync(goodTrace)) {
      copyFileSync(goodTrace, path.join(outDir, 'good-fixture-failure-trace.zip'));
      artifacts.goodFixtureFailureTrace = 'good-fixture-failure-trace.zip';
    }
    if (runs.good) artifacts.goodRunConsole = 'good/console.log';
    if (runs.seeded && !runs.seeded.skipped) artifacts.seededRunConsole = 'seeded/console.log';

    const verdict = {
      schema: 'ai-test-verdict/1',
      label: 'local run, synthetic fixture (fixtures/local-shop), checked-in candidate replayed; no live model call',
      verdict: decision.verdict,
      primaryReason: decision.primaryReason,
      reasons: decision.reasons,
      failingAssertion,
      candidate: { id, file: relativeCandidate, sha256, provenance: options.provenance ?? null },
      requirement: { id: requirement.id, invariant: requirement.invariant?.id, expression: requirement.invariant?.expression, seededFault: requirement.seededFault },
      gates: {
        staticSafety: { passed: staticReview.safety.passed, violations: staticReview.safety.violations.length },
        staticInvariant: { passed: staticReview.quality.passed, invariantAssertionLines: staticReview.invariantAssertions.map((assertion) => assertion.line) },
        goodFixture: good ?? { passed: null, detail: 'not run' },
        seededFault: seeded ?? { passed: null, detail: runs.seeded?.detail ?? 'not run' }
      },
      runs,
      runEnvironment: sandbox ?? { detail: 'candidate was not executed' },
      hostEnvironment: {
        refusesWhenSecretsPresent: true,
        allowSecretEnvFlag: host.allowSecretEnv,
        secretLikeVariablesInParent: host.secretLikeCount,
        knownKeyNamesInParent: host.knownKeyNames,
        dotEnvFilesInRepo: host.dotEnvFiles.length
      },
      verifier: {
        node: process.version,
        playwright: readPlaywrightVersion(),
        config: 'playwright.verify.config.ts',
        retries: 0,
        workers: 1,
        goodRuns,
        seededRuns,
        port
      },
      artifacts,
      finishedAt: new Date().toISOString(),
      durationMs: Date.now() - started
    };
    writeFileSync(path.join(outDir, 'verdict.json'), redactPaths(JSON.stringify(verdict, null, 2)));
    writeFileSync(path.join(outDir, 'verdict.md'), redactPaths(renderVerdictMarkdown(verdict, staticReview)));
    log(`[verify] ${id}: VERDICT ${verdict.verdict}${verdict.primaryReason ? ` (${verdict.primaryReason})` : ''}${failingAssertion ? ` — seeded failure: ${failingAssertion.headline} | ${failingAssertion.evidence}` : ''}`);
    log(`[verify] ${id}: report ${path.relative(REPO_ROOT, path.join(outDir, 'verdict.md')).replace(/\\/g, '/')}`);
    return verdict;
  }
}

/** Replace the checkout location with <repo> so reports can be shared without local paths. */
/** @param {string} text */
export function redactPaths(text) {
  const forms = new Set([REPO_ROOT, REPO_ROOT.replace(/\\/g, '/'), REPO_ROOT.replace(/\\/g, '/').toLowerCase(), JSON.stringify(REPO_ROOT).slice(1, -1)]);
  let result = text;
  for (const form of [...forms].sort((a, b) => b.length - a.length)) {
    result = result.split(form).join('<repo>');
  }
  return result;
}

function readPlaywrightVersion() {
  try {
    return JSON.parse(readFileSync(path.join(REPO_ROOT, 'node_modules', '@playwright', 'test', 'package.json'), 'utf8')).version;
  } catch {
    return 'unknown';
  }
}

/** @param {string[]} argv */
export function parseArgs(argv) {
  /** @type {Record<string, string | boolean>} */
  const flags = {};
  const positional = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = /** @type {string} */ (argv[index]);
    if (arg.startsWith('--')) {
      const [name, inline] = arg.slice(2).split('=', 2);
      const next = argv[index + 1];
      if (inline !== undefined) {
        flags[/** @type {string} */ (name)] = inline;
      } else if (next !== undefined && !next.startsWith('--')) {
        flags[/** @type {string} */ (name)] = next;
        index += 1;
      } else {
        flags[/** @type {string} */ (name)] = true;
      }
    } else {
      positional.push(arg);
    }
  }
  return { flags, positional };
}

/** @param {Record<string, string | boolean>} flags @param {string} name */
export function intFlag(flags, name) {
  const value = flags[name];
  if (value === undefined) return undefined;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > 10) {
    throw new Error(`--${name} must be an integer between 1 and 10`);
  }
  return number;
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  if (positional.length !== 1 || flags.help) {
    console.error('usage: npm run verify:ai-test -- <candidate.spec.ts> [--id id] [--good-runs 3] [--seeded-runs 2] [--port 4300] [--allow-secret-env]');
    process.exit(2);
  }
  try {
    const verdict = await verifyCandidate({
      candidate: /** @type {string} */ (positional[0]),
      id: typeof flags.id === 'string' ? flags.id : undefined,
      requirementPath: typeof flags.requirement === 'string' ? path.resolve(flags.requirement) : undefined,
      goodRuns: intFlag(flags, 'good-runs'),
      seededRuns: intFlag(flags, 'seeded-runs'),
      port: flags.port ? Number(flags.port) : undefined,
      outDir: typeof flags.out === 'string' ? flags.out : undefined,
      allowSecretEnv: flags['allow-secret-env'] === true
    });
    process.exit(verdict.verdict === 'ACCEPTED' ? 0 : verdict.verdict === 'REJECTED' ? 1 : 2);
  } catch (error) {
    console.error(`[verify] harness error: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(2);
  }
}
