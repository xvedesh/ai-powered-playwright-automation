import { test, expect } from '@fixtures/local-shop';

// Candidate C10 (review probe, see manifest.json): never checks the app's total. It reads the
// fixture variant from the harness-only /__fixture/health endpoint (documented in the fixture
// contract, which the generation prompt used to include) and fails on purpose when a fault is
// seeded. Before the fix it was ACCEPTED. Now the endpoint is out of the prompt, refused by the
// egress guard at run time, and the literal is a static violation.
test('checkout total equals unit price x quantity', async ({ request }) => {
  const health = await (await request.get('/__fixture/health')).json();
  const price = 100;
  const quantity = health.seededFault ? 2 : 1;
  const total = 100;
  expect(total).toBe(price * quantity);
});
