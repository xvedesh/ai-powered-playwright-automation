import { readdirSync } from 'node:fs';

import { ENV_ALLOWLIST, KNOWN_KEY_NAMES, REFUSE_IF_PRESENT, SECRET_LIKE_NAME } from './policy.mjs';

/**
 * Build the environment for a sandboxed candidate run from an allowlist. Nothing else from
 * the parent environment (API keys, tokens, CI secrets, .env values) reaches the run.
 * Values are never recorded; of the dropped names, only well-known provider key names are
 * listed (the rest are counted).
 *
 * @param {Record<string, string | undefined>} parentEnv
 * @param {Record<string, string>} extra variables the verifier sets (VERIFY_*)
 */
export function buildSandboxEnv(parentEnv, extra = {}) {
  const allow = new Set(ENV_ALLOWLIST.map((name) => name.toUpperCase()));
  /** @type {Record<string, string>} */
  const env = {};
  const dropped = [];
  for (const [name, value] of Object.entries(parentEnv)) {
    if (value === undefined) continue;
    if (allow.has(name.toUpperCase()) && !SECRET_LIKE_NAME.test(name)) {
      env[name] = value;
    } else {
      dropped.push(name);
    }
  }
  for (const [name, value] of Object.entries(extra)) {
    if (SECRET_LIKE_NAME.test(name)) {
      throw new Error(`Refusing to pass secret-like variable ${name} to the sandbox.`);
    }
    env[name] = value;
  }
  env.FORCE_COLOR = '0';
  return {
    env,
    passedNames: Object.keys(env).sort(),
    droppedCount: dropped.length,
    droppedSecretLikeCount: dropped.filter((name) => SECRET_LIKE_NAME.test(name)).length,
    droppedKnownKeyNames: dropped.filter((name) => KNOWN_KEY_NAMES.includes(name.toUpperCase())).sort()
  };
}

/**
 * Decide whether the verifier may start on this host. The child run never gets these values
 * (buildSandboxEnv is an allowlist), but a candidate that escaped the static filter could still
 * read the parent's files or, with native sockets, the network. So by default the verifier
 * refuses to start while the parent environment holds secret-looking variables or the repo
 * holds a .env file; `--allow-secret-env` is the explicit, logged opt-out.
 * Only names are inspected, never values.
 *
 * @param {Record<string, string | undefined>} parentEnv
 * @param {{ repoRoot: string, allowSecretEnv?: boolean }} options
 */
export function checkHostEnvironment(parentEnv, { repoRoot, allowSecretEnv = false }) {
  const secretLikeNames = Object.entries(parentEnv)
    .filter(([name, value]) => value !== undefined && value !== '' && REFUSE_IF_PRESENT.test(name))
    .map(([name]) => name)
    .sort();
  let dotEnvFiles = [];
  try {
    dotEnvFiles = readdirSync(repoRoot).filter((file) => /^\.env(\..+)?$/i.test(file) && !/\.(example|sample|template)$/i.test(file));
  } catch {
    dotEnvFiles = [];
  }
  const risky = secretLikeNames.length > 0 || dotEnvFiles.length > 0;
  return {
    ok: !risky || allowSecretEnv,
    allowSecretEnv,
    secretLikeNames,
    secretLikeCount: secretLikeNames.length,
    knownKeyNames: secretLikeNames.filter((name) => KNOWN_KEY_NAMES.includes(name.toUpperCase())),
    dotEnvFiles
  };
}

/** Operator-facing refusal text (names only, never values). @param {ReturnType<typeof checkHostEnvironment>} host */
export function describeRefusal(host) {
  const parts = [];
  if (host.secretLikeCount > 0) {
    parts.push(`${host.secretLikeCount} secret-looking environment variable(s): ${host.secretLikeNames.join(', ')}`);
  }
  if (host.dotEnvFiles.length > 0) {
    parts.push(`a dotenv file in the repository (${host.dotEnvFiles.join(', ')})`);
  }
  return [
    `refusing to run: this host has ${parts.join(' and ')}.`,
    'The candidate run never receives them (the child environment is an allowlist), but generated code that',
    'escaped the static filter could read files or open sockets. Run in a clean, network-less environment',
    '(see docs/ai-test-verification.md, "Trust boundary"), unset them, or pass --allow-secret-env to proceed anyway.'
  ].join('\n');
}
