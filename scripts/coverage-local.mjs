#!/usr/bin/env node
// Measure server-side line/branch/function coverage of the local shop fixture while the
// Playwright local suite runs (Node's built-in V8 coverage; no extra dependency).
//
//   node scripts/coverage-local.mjs
//
// Writes artifacts/local-shop/coverage/{summary.txt,lcov.info,coverage-summary.json}.
// Scope/denominator: the fixtures/local-shop/*.mjs files the coverage harness actually loads
// (app, catalog, pricing, views). Not measured: faults.mjs (only server.mjs imports it to
// resolve a seeded-fault name; the harness never starts a seeded variant), server.mjs (CLI
// entry), static/shop.js (runs in the browser).

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { dropEnvNames } from './lib/env.mjs';
import { REPO_ROOT, runPlaywright } from './lib/playwright-runner.mjs';

const [major = 0, minor = 0] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 5)) {
  console.error(`[coverage] needs Node >= 22.5 for --test-coverage-include (found ${process.version}); the rest of the repo works on Node >= 18.`);
  process.exit(2);
}

const dir = path.join(REPO_ROOT, 'artifacts', 'local-shop', 'coverage');
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });

const env = { ...process.env, LOCAL_SHOP_COVERAGE: '1', LOCAL_SHOP_SEEDED_FAULT: '' };
dropEnvNames(env, ['OPENAI_API_KEY']);
const exitCode = await runPlaywright({ args: ['-c', 'playwright.local.config.ts'], env, replaceEnv: true, echo: true });

const summaryFile = path.join(dir, 'summary.txt');
if (!existsSync(summaryFile)) {
  console.error('[coverage] no coverage summary was produced');
  process.exit(exitCode || 1);
}
const text = readFileSync(summaryFile, 'utf8').replace(/\u001b\[[0-9;]*m/g, '');
const rows = [];
for (const rawLine of text.split('\n')) {
  // Node prints: "ℹ   app.mjs | 89.63 | 78.26 | 90.00 | uncovered lines" (spec reporter)
  const line = rawLine.replace(/^[\s#ℹ]+/u, '');
  const match = line.match(/^([\w./-]+\.mjs|all files)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|?(.*)$/);
  if (match) {
    rows.push({ file: match[1], lines: Number(match[2]), branches: Number(match[3]), functions: Number(match[4]), uncovered: (match[5] ?? '').trim() });
  }
}
const all = rows.find((row) => row.file === 'all files') ?? null;
const lcov = existsSync(path.join(dir, 'lcov.info')) ? readFileSync(path.join(dir, 'lcov.info'), 'utf8') : '';
const sum = (tag) => lcov.split('\n').filter((line) => line.startsWith(`${tag}:`)).reduce((total, line) => total + Number(line.slice(tag.length + 1)), 0);
const summary = {
  tool: `Node ${process.version} built-in V8 coverage (node --test --experimental-test-coverage)`,
  command: 'node scripts/coverage-local.mjs (runs playwright test -c playwright.local.config.ts with LOCAL_SHOP_COVERAGE=1)',
  scope: 'fixtures/local-shop/*.mjs loaded by the coverage harness; excludes server.mjs (CLI entry) and static/shop.js (browser)',
  playwrightExitCode: exitCode,
  totals: all,
  lcovTotals: { linesFound: sum('LF'), linesHit: sum('LH'), branchesFound: sum('BRF'), branchesHit: sum('BRH'), functionsFound: sum('FNF'), functionsHit: sum('FNH') },
  files: rows.filter((row) => row.file !== 'all files')
};
writeFileSync(path.join(dir, 'coverage-summary.json'), JSON.stringify(summary, null, 2));
console.log('\n[coverage] fixture coverage under the local suite:');
for (const row of rows) {
  console.log(`  ${row.file.padEnd(44)} lines ${String(row.lines).padStart(6)}%  branches ${String(row.branches).padStart(6)}%  funcs ${String(row.functions).padStart(6)}%`);
}
process.exit(exitCode);
