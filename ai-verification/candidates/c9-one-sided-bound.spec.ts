import { test, expect } from '@fixtures/local-shop';

// Candidate C9 (review probe, see manifest.json): a one-sided bound. It catches "quantity
// ignored" (the total is too LOW) but accepts any overcharge, so it does not check the
// invariant. Before the fix the invariant tagging ignored the matcher and it was ACCEPTED.
test('checkout total covers unit price x quantity', async ({ productDetailPage, checkoutPage }) => {
  await productDetailPage.goto(3);
  const price = await productDetailPage.getPrice();
  const quantity = 2;
  await productDetailPage.setQuantity(quantity);
  await productDetailPage.addToCartAndConfirm();
  await checkoutPage.goto();
  expect(await checkoutPage.getTotalAmount()).toBeGreaterThanOrEqual(price * quantity);
});
