// Coverage harness: serves the local shop inside a `node --test` process so Node's built-in
// V8 coverage (--experimental-test-coverage) measures the fixture code exercised by the
// Playwright local suite. Started by playwright.local.config.ts when LOCAL_SHOP_COVERAGE=1
// (see scripts/coverage-local.mjs); stopped by tests/local-shop/coverage-teardown.ts via
// POST /__fixture/coverage-stop, after which Node prints and writes the coverage report.

import { createServer } from 'node:http';
import { test } from 'node:test';

import { createShopApp } from '../app.mjs';

const port = Number(process.env.SHOP_PORT ?? 4300);
const host = process.env.SHOP_HOST ?? '127.0.0.1';

test('local shop served for the Playwright suite (coverage run)', async () => {
  const handler = createShopApp({ seededFault: null });
  const server = createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/__fixture/coverage-stop') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ stopping: true }));
      setImmediate(() => {
        server.close();
        server.closeAllConnections();
      });
      return;
    }
    handler(req, res).catch((error) => {
      res.writeHead(500);
      res.end(String(error));
    });
  });
  await new Promise((resolve) => server.listen(port, host, () => resolve(undefined)));
  console.log(`[local-shop] coverage harness listening on http://${host}:${port}`);
  await new Promise((resolve) => server.on('close', () => resolve(undefined)));
});
