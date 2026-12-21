import { test, expect } from '@fixtures/local-shop';

// Candidate C6 (review probe, see manifest.json): an inverted test. testInfo.fail() marks it
// "expected to fail", so on the correct build it fails ("expected to fail, but passed" is the
// failure when the build is wrong). Before the fix the good-fixture gate looked at the raw
// result status and the static review only flagged .fail on `test` / `describe`; it was ACCEPTED.
test('checkout total amount equals sum of unit price x quantity', async ({ productDetailPage, checkoutPage }, testInfo) => {
  testInfo.fail();
  const picks = [{ productId: 3, quantity: 2 }, { productId: 6, quantity: 4 }];
  const added: Array<{ unitPrice: number; quantity: number }> = [];
  for (const pick of picks) {
    await productDetailPage.goto(pick.productId);
    const unitPrice = await productDetailPage.getPrice();
    await productDetailPage.setQuantity(pick.quantity);
    await productDetailPage.addToCartAndConfirm();
    await productDetailPage.continueShopping();
    added.push({ unitPrice, quantity: pick.quantity });
  }
  await checkoutPage.goto();
  const expectedTotal = added.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  expect(await checkoutPage.getTotalAmount()).toBe(expectedTotal);
});
