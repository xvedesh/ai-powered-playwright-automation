// Small helpers to run Playwright as a child process and read its JSON report.
// Cross-platform: spawns `node <@playwright/test/cli.js>` directly (no npx / .cmd shims).

import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PLAYWRIGHT_CLI = require.resolve('@playwright/test/cli', { paths: [REPO_ROOT] });

/**
 * @param {{ args: string[], env: NodeJS.ProcessEnv, logFile?: string, echo?: boolean, replaceEnv?: boolean }} options
 * @returns {Promise<number>} exit code
 */
export function runPlaywright({ args, env, logFile, echo = false, replaceEnv = false }) {
  return new Promise((resolve, reject) => {
    if (logFile) {
      mkdirSync(path.dirname(logFile), { recursive: true });
    }
    const log = logFile ? createWriteStream(logFile, { encoding: 'utf8' }) : null;
    const child = spawn(process.execPath, [PLAYWRIGHT_CLI, 'test', ...args], {
      cwd: REPO_ROOT,
      env: replaceEnv ? env : { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });
    const forward = (/** @type {Buffer} */ chunk) => {
      log?.write(chunk);
      if (echo) process.stdout.write(chunk);
    };
    child.stdout.on('data', forward);
    child.stderr.on('data', forward);
    child.on('error', reject);
    child.on('close', (code) => {
      if (log) {
        log.end(() => resolve(code ?? 1));
      } else {
        resolve(code ?? 1);
      }
    });
  });
}

/** @param {string} file */
export function readJsonReport(file) {
  if (!existsSync(file)) {
    return null;
  }
  return JSON.parse(readFileSync(file, 'utf8'));
}

const ANSI = /\u001b\[[0-9;]*m/g;
/** @param {string | undefined} text */
export function stripAnsi(text) {
  return (text ?? '').replace(ANSI, '');
}

/**
 * Flatten a Playwright JSON report into one entry per test (project x spec).
 * @param {any} report
 */
export function flattenReport(report) {
  /** `status` is the test OUTCOME (expected | unexpected | flaky | skipped); `expectedStatus` is what
   *  the test declared (passed, or failed via test.fail()); each result has its own raw status.
   *  @type {Array<{ title: string, titlePath: string[], file: string, line: number, projectName: string, status: string, expectedStatus: string, results: any[] }>} */
  const tests = [];
  /** @param {any} suite @param {string[]} parents @param {boolean} isFileSuite */
  const walk = (suite, parents, isFileSuite = false) => {
    // Top-level suites in the JSON report are file suites; their title is the file path.
    const titles = isFileSuite || !suite.title ? parents : [...parents, suite.title];
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        tests.push({
          title: spec.title,
          titlePath: [...titles, spec.title],
          file: spec.file,
          line: spec.line,
          projectName: test.projectName,
          status: test.status,
          expectedStatus: test.expectedStatus ?? 'passed',
          results: test.results ?? []
        });
      }
    }
    for (const child of suite.suites ?? []) {
      walk(child, titles);
    }
  };
  for (const suite of report?.suites ?? []) {
    walk(suite, [], true);
  }
  return tests;
}

/** First meaningful line of a Playwright error message, ANSI stripped. */
/** @param {any} error */
export function firstErrorLine(error) {
  const message = stripAnsi(error?.message ?? '');
  return message.split('\n').find((line) => line.trim().length > 0)?.trim() ?? '';
}
