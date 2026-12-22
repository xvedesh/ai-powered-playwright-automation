import type { FullConfig } from '@playwright/test';

/**
 * Global setup of the locked-down verification config (playwright.verify.config.ts).
 * Refuses to run a candidate unless (1) the fixture server reports exactly the requested
 * variant and (2) the environment holds no secret-like variable.
 */
const SECRET_LIKE = /(KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|AUTH|COOKIE|SESSION|OPENAI|ANTHROPIC)/i;

export default async function verifyGlobalSetup(config: FullConfig): Promise<void> {
  const leaked = Object.keys(process.env).filter((name) => SECRET_LIKE.test(name));
  if (leaked.length > 0) {
    throw new Error(`Verification sandbox refused to start: secret-like environment variables present (${leaked.join(', ')}). Run candidates through the verifier, which scrubs the environment.`);
  }
  const baseURL = config.projects[0]?.use.baseURL;
  if (!baseURL || !/^http:\/\/127\.0\.0\.1:\d+$/.test(baseURL)) {
    throw new Error(`Verification sandbox refused to start: baseURL must be the local fixture on 127.0.0.1, got ${String(baseURL)}.`);
  }
  const expected = (process.env.VERIFY_SEEDED_FAULT ?? '').trim() || null;
  const response = await fetch(`${baseURL}/__fixture/health`);
  const health = (await response.json()) as { fixture: string; seededFault: string | null };
  if ((health.seededFault ?? null) !== expected) {
    throw new Error(`Verification sandbox refused to start: fixture variant is ${String(health.seededFault)}, expected ${String(expected)}.`);
  }
  console.log(`[verify] ${health.fixture} at ${baseURL}, variant: ${expected ? `SEEDED FAULT ${expected}` : 'correct (no seeded fault)'}`);
}
