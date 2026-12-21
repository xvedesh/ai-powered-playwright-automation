// Environment helpers shared by the offline wrappers.
//
// On Windows, environment variable names are case-insensitive, but a `{ ...process.env }` copy
// is a plain object: `delete env.OPENAI_API_KEY` misses `openai_api_key` or `OpenAI_Api_Key`,
// and the child would still receive the key. Always drop and set names case-insensitively.

/**
 * Remove every variable whose name matches one of `names`, ignoring case. Mutates `env`.
 * @param {Record<string, string | undefined>} env
 * @param {string[]} names
 * @returns {string[]} the names (as spelled in env) that were removed
 */
export function dropEnvNames(env, names) {
  const wanted = new Set(names.map((name) => name.toUpperCase()));
  const removed = [];
  for (const key of Object.keys(env)) {
    if (wanted.has(key.toUpperCase())) {
      delete env[key];
      removed.push(key);
    }
  }
  return removed;
}

/**
 * Set a variable after removing any differently-cased duplicate. Mutates `env`.
 * @param {Record<string, string | undefined>} env @param {string} name @param {string} value
 */
export function setEnvName(env, name, value) {
  dropEnvNames(env, [name]);
  env[name] = value;
}
