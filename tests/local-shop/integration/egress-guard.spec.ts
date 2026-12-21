import { test, expect } from '@fixtures/local-shop';

// Self-tests for the egress guard in src/fixtures/local-shop.ts. They record refused attempts
// instead of failing at teardown (allowBlockedAttempts) and assert on what was refused.
// Port 4399 is never started: a refusal must happen before any connection is tried.
test.describe('Local shop egress guard', () => {
  test.use({ allowBlockedAttempts: true });

  test('API request context refuses another loopback port and a split-literal URL', async ({ request, egressGuard }) => {
    await expect(request.get('http://127.0.0.1:4399/loopback-hit')).rejects.toThrow(/egress guard: refused GET http:\/\/127\.0\.0\.1:4399/);
    const assembled = 'http:/' + '/127.0.0.1:4399/assembled';
    await expect(request.post(assembled)).rejects.toThrow(/egress guard/);
    await expect(request.fetch('http://localhost:4300/api/productsList')).rejects.toThrow(/not the fixture origin/);
    expect(egressGuard.blocked).toEqual([
      'request http://127.0.0.1:4399/loopback-hit',
      'request http://127.0.0.1:4399/assembled',
      'request http://localhost:4300/api/productsList'
    ]);
  });

  test('harness-only /__fixture endpoints are refused to page.request and the browser', async ({ page, egressGuard }) => {
    await expect(page.request.get('/__fixture/health')).rejects.toThrow(/harness-only endpoint/);
    await expect(page.context().request.get('/__fixture/health')).rejects.toThrow(/harness-only endpoint/);
    await expect(page.goto('/__fixture/health')).rejects.toThrow(/ERR_BLOCKED_BY_CLIENT/);
    expect(egressGuard.blocked.map((entry) => entry.split(' ')[0])).toEqual(['page.request', 'page.request', 'browser']);
    expect(egressGuard.blocked.every((entry) => entry.endsWith('/__fixture/health'))).toBe(true);
  });

  test('browser requests to another origin are aborted and recorded', async ({ page, egressGuard }) => {
    await expect(page.goto('http://127.0.0.1:4399/')).rejects.toThrow(/ERR_BLOCKED_BY_CLIENT/);
    expect(egressGuard.blocked).toEqual(['browser http://127.0.0.1:4399/']);
  });

  test('the public surface stays reachable', async ({ page, request, egressGuard }) => {
    expect((await request.get('/api/productsList')).status()).toBe(200);
    expect((await page.goto('/products'))?.status()).toBe(200);
    expect(egressGuard.blocked).toEqual([]);
  });
});
