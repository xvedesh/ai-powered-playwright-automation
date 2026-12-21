#!/usr/bin/env node
// Cross-platform Python launcher for the npm scripts (Windows, Linux, macOS).
//
//   node scripts/python.mjs --setup                  create .venv and install requirements.txt
//   node scripts/python.mjs -m agents.setup_agent    run with the venv interpreter
//   node scripts/python.mjs --offline -m ...         same, but with model enrichment disabled
//   node scripts/python.mjs --env KEY=VALUE -m ...   add an environment variable for the child
//
// Interpreter resolution:
//   venv:   .venv/Scripts/python.exe (Windows) or .venv/bin/python (POSIX)
//   system: $PYTHON if set, then `py -3` (Windows), `python3`, `python` - each probed with
//           `-c "import sys"` so the Windows Store alias for python3 (exit code 49) is skipped.
// If the venv is missing, agent commands fall back to the system interpreter with a notice
// (the failure analyzer core is stdlib-only; OpenAI enrichment needs `npm run python:setup`).
//
// --offline removes OPENAI_API_KEY from the child environment and sets
// FAILURE_ANALYZER_USE_OPENAI=false, so offline lanes can never make a model call.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { dropEnvNames, setEnvName } from './lib/env.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWindows = process.platform === 'win32';
const venvPython = isWindows ? path.join(repoRoot, '.venv', 'Scripts', 'python.exe') : path.join(repoRoot, '.venv', 'bin', 'python');

/** @returns {{ command: string, args: string[] } | null} */
function findSystemPython() {
  /** @type {Array<{ command: string, args: string[] }>} */
  const candidates = [];
  if (process.env.PYTHON) candidates.push({ command: process.env.PYTHON, args: [] });
  if (isWindows) candidates.push({ command: 'py', args: ['-3'] });
  candidates.push({ command: 'python3', args: [] }, { command: 'python', args: [] });
  for (const candidate of candidates) {
    const probe = spawnSync(candidate.command, [...candidate.args, '-c', 'import sys; sys.exit(0 if sys.version_info[0] == 3 else 1)'], {
      stdio: 'ignore',
      windowsHide: true
    });
    if (probe.status === 0) {
      return candidate;
    }
  }
  return null;
}

/** @param {string} command @param {string[]} args @param {NodeJS.ProcessEnv} env */
function run(command, args, env) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: repoRoot, env, stdio: 'inherit', windowsHide: true });
    child.on('error', (error) => {
      console.error(`[python] failed to start ${command}: ${error.message}`);
      resolve(1);
    });
    child.on('close', (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
}

async function main() {
  const argv = process.argv.slice(2);
  // UTF-8 mode keeps Python's stdio and file defaults independent of the Windows code page.
  const env = { PYTHONUTF8: '1', ...process.env };
  let setup = false;
  const pythonArgs = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (pythonArgs.length === 0 && arg === '--setup') {
      setup = true;
    } else if (pythonArgs.length === 0 && arg === '--offline') {
      // Case-insensitive: on Windows `openai_api_key` is the same variable (scripts/lib/env.mjs).
      dropEnvNames(env, ['OPENAI_API_KEY']);
      setEnvName(env, 'FAILURE_ANALYZER_USE_OPENAI', 'false');
    } else if (pythonArgs.length === 0 && arg === '--env') {
      const pair = argv[index + 1] ?? '';
      const eq = pair.indexOf('=');
      if (eq <= 0) {
        console.error(`[python] --env expects KEY=VALUE, got "${pair}"`);
        process.exit(2);
      }
      env[pair.slice(0, eq)] = pair.slice(eq + 1);
      index += 1;
    } else {
      pythonArgs.push(...argv.slice(index));
      break;
    }
  }

  if (setup) {
    const system = findSystemPython();
    if (!system) {
      console.error('[python] No Python 3 interpreter found. Install Python 3 or set PYTHON=<path to python>.');
      process.exit(1);
    }
    console.log(`[python] creating .venv with: ${[system.command, ...system.args].join(' ')}`);
    const steps = [
      [system.command, [...system.args, '-m', 'venv', '.venv']],
      [venvPython, ['-m', 'pip', 'install', '--upgrade', 'pip']],
      [venvPython, ['-m', 'pip', 'install', '-r', 'requirements.txt']]
    ];
    for (const [command, args] of steps) {
      const code = await run(/** @type {string} */ (command), /** @type {string[]} */ (args), env);
      if (code !== 0) {
        process.exit(code);
      }
    }
    console.log(`[python] ready: ${path.relative(repoRoot, venvPython)}`);
    return;
  }

  let command = venvPython;
  let prefix = [];
  if (!existsSync(venvPython)) {
    const system = findSystemPython();
    if (!system) {
      console.error('[python] .venv not found and no system Python 3 available. Run `npm run python:setup` after installing Python 3.');
      process.exit(1);
    }
    console.error(`[python] .venv not found; using system interpreter "${[system.command, ...system.args].join(' ')}". Run \`npm run python:setup\` for the full dependency set.`);
    command = system.command;
    prefix = system.args;
  }
  process.exit(await run(command, [...prefix, ...pythonArgs], env));
}

await main();
