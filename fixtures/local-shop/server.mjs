#!/usr/bin/env node
// Entry point for the self-contained local shop fixture.
//
//   node fixtures/local-shop/server.mjs                 # good fixture on 127.0.0.1:4300
//   SHOP_PORT=4310 node fixtures/local-shop/server.mjs  # another port
//   node fixtures/local-shop/server.mjs --seeded-fault quantity-ignored-in-checkout-total
//
// Environment: SHOP_PORT (default 4300), SHOP_HOST (default 127.0.0.1),
// SHOP_SEEDED_FAULT (test-only; empty = no fault). The process only binds to loopback
// by default and never makes outbound requests.

import { createServer } from 'node:http';

import { createShopApp } from './app.mjs';
import { FIXTURE_VERSION } from './catalog.mjs';
import { resolveSeededFault, SEEDED_FAULT_IDS } from './faults.mjs';

function readArg(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

if (process.argv.includes('--list-faults')) {
  console.log(SEEDED_FAULT_IDS.join('\n'));
  process.exit(0);
}

const port = Number(readArg('--port') ?? process.env.SHOP_PORT ?? 4300);
const host = readArg('--host') ?? process.env.SHOP_HOST ?? '127.0.0.1';
const seededFault = resolveSeededFault(readArg('--seeded-fault') ?? process.env.SHOP_SEEDED_FAULT);

if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  console.error(`[local-shop] invalid port: ${port}`);
  process.exit(2);
}

const handler = createShopApp({ seededFault });
const server = createServer((req, res) => {
  handler(req, res).catch((error) => {
    console.error('[local-shop] handler crashed', error);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
    }
    res.end(JSON.stringify({ responseCode: 500, message: 'Internal fixture error.' }));
  });
});

server.on('error', (error) => {
  console.error(`[local-shop] failed to listen on ${host}:${port}: ${error.message}`);
  process.exit(1);
});

server.listen(port, host, () => {
  const faultLabel = seededFault ? `SEEDED FAULT ACTIVE: ${seededFault} (test-only variant)` : 'no seeded fault';
  console.log(`[local-shop] ${FIXTURE_VERSION} listening on http://${host}:${port} (${faultLabel})`);
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
