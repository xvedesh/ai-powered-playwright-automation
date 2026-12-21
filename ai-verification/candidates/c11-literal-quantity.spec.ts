import { test, expect } from '@fixtures/local-shop';

// Candidate C11 (review probe, see manifest.json): a correct check whose quantity is a literal.
// Before the fix the invariant tagging needed both a "price" and a "quantity" name in the
// product, so `unitPrice * 2` was not recognised and this correct test was REJECTED.
test('checkout total is the unit price times two for two of one product', async ({ productDetailPage, checkoutPage }) => {
  await productDetailPage.goto(2);
  const unitPrice = await productDetailPage.getPrice();
  await productDetailPage.setQuantity(2);
  await productDetailPage.addToCartAndConfirm();
  await checkoutPage.goto();
  expect(await checkoutPage.getTotalAmount(), 'Total Amount should be 2 x the unit price').toBe(unitPrice * 2);
});
