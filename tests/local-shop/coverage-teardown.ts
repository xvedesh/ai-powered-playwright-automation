import { existsSync, readFileSync } from 'fs';
import path from 'path';

import type { FullConfig } from '@playwright/test';

/**
 * Only used when LOCAL_SHOP_COVERAGE=1: ask the coverage harness to stop so that Node can
 * write its V8 coverage report before Playwright tears the web server down.
 */
export default async function coverageTeardown(config: FullConfig): Promise<void> {
  const baseURL = config.projects[0]?.use.baseURL;
  const summaryFile = process.env.LOCAL_SHOP_COVERAGE_SUMMARY;
  if (!baseURL || !summaryFile) {
    return;
  }
  await fetch(`${baseURL}/__fixture/coverage-stop`, { method: 'POST' }).catch(() => undefined);
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (existsSync(summaryFile) && /all files/i.test(readFileSync(summaryFile, 'utf8'))) {
      console.log(`[local-shop] coverage summary written to ${path.relative(process.cwd(), summaryFile)}`);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  console.warn('[local-shop] coverage summary was not written within 20 s');
}
