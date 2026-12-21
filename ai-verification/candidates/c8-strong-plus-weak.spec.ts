import { test, expect } from '@fixtures/local-shop';

// Candidate C8 (review probe, see manifest.json): one strong test plus a C2-style weak test in
// the same file. Before the fix a seeded repeat counted as "detected" if ANY test caught the
// fault, so the weak test rode along and the file was ACCEPTED. Now every test must catch it.
test('checkout total amount equals sum of unit price x quantity', async ({ productDetailPage, checkoutPage }) => {
  await productDetailPage.goto(3);
  const unitPrice = await productDetailPage.getPrice();
  const quantity = 2;
  await productDetailPage.setQuantity(quantity);
  await productDetailPage.addToCartAndConfirm();
  await checkoutPage.goto();
  expect(await checkoutPage.getTotalAmount()).toBe(unitPrice * quantity);
});

test('checkout page opens with a total row', async ({ productDetailPage, checkoutPage }) => {
  await productDetailPage.goto(1);
  await productDetailPage.setQuantity(3);
  await productDetailPage.addToCartAndConfirm();
  await checkoutPage.goto();
  await expect(checkoutPage.totalAmountRow).toBeVisible();
});
