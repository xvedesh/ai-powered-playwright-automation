import type { FullConfig } from '@playwright/test';

type Health = { status: string; fixture: string; seededFault: string | null };

/**
 * Guard for the local shop lane: confirm the fixture answering on baseURL is the variant
 * this run asked for. Prevents a normal run from silently reusing a seeded-fault server
 * (or a seeded run from passing against the good fixture).
 */
export default async function globalSetup(config: FullConfig): Promise<void> {
  const baseURL = config.projects[0]?.use.baseURL;
  if (!baseURL) {
    throw new Error('Local shop lane: use.baseURL is not configured.');
  }
  const expectedFault = (process.env.LOCAL_SHOP_SEEDED_FAULT ?? '').trim() || null;
  const response = await fetch(`${baseURL}/__fixture/health`);
  if (!response.ok) {
    throw new Error(`Local shop health check failed: HTTP ${response.status} from ${baseURL}`);
  }
  const health = (await response.json()) as Health;
  if (health.seededFault !== expectedFault) {
    throw new Error(
      `Local shop at ${baseURL} reports seededFault=${String(health.seededFault)} but this run expects ${String(expectedFault)}. ` +
        'Stop the other fixture server or change SHOP_PORT.'
    );
  }
  const variant = expectedFault ? `SEEDED FAULT "${expectedFault}" (test-only variant)` : 'good fixture (no seeded fault)';
  console.log(`[local-shop] ${health.fixture} at ${baseURL}: ${variant}`);
}
