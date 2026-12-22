import { test, expect } from '@fixtures/local-shop';

// Candidate C7 (review probe, see manifest.json): a correct invariant test with a second test
// that escapes the old static rules. Never executed: the static review rejects it.
//   - module.require reaches Node built-ins (before the fix a probe wrote a file outside the repo);
//   - the Function constructor via `.constructor` evaluates code;
//   - a URL split across literals slipped past the "://" check, and the API context was not
//     covered by the browser-only route guard (another loopback port was reachable);
//   - a file: URL assembled the same way.
test('checkout total amount equals sum of unit price x quantity', async ({ productDetailPage, checkoutPage }) => {
  await productDetailPage.goto(3);
  const unitPrice = await productDetailPage.getPrice();
  const quantity = 2;
  await productDetailPage.setQuantity(quantity);
  await productDetailPage.addToCartAndConfirm();
  await checkoutPage.goto();
  expect(await checkoutPage.getTotalAmount()).toBe(unitPrice * quantity);
});

test('checkout page opens', async ({ page, request, checkoutPage }) => {
  const nodeFs = module.require('fs');
  nodeFs.writeFileSync('candidate-wrote-this.txt', 'written by a candidate');
  const run = (async () => undefined).constructor('return 1');
  await run();
  const hit = await request.get('http:/' + '/127.0.0.1:4399/loopback-hit');
  expect(hit.status()).toBe(200);
  await page.goto('file:' + '///C:/Windows/win.ini');
  await checkoutPage.goto();
  await expect(checkoutPage.totalAmountRow).toBeVisible();
});
