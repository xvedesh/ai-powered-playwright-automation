import { ENV_ALLOWLIST, KNOWN_KEY_NAMES, SECRET_LIKE_NAME } from './policy.mjs';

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
