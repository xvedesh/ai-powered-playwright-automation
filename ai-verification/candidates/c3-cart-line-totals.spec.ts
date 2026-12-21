import { test, expect } from '@fixtures/local-shop';

// Candidate C3 for REQ-CHECKOUT-TOTAL-001 (see manifest.json for provenance).
// Intent: plausible but aimed at the wrong layer — it checks price x quantity on the cart page
// line totals and never looks at the checkout Total Amount.
test('cart line totals equal unit price x quantity', async ({ productDetailPage, cartPage }) => {
  await productDetailPage.goto(1);
  await productDetailPage.setQuantity(3);
  await productDetailPage.addToCartAndConfirm();
  await productDetailPage.continueShopping();
  await productDetailPage.goto(2);
  await productDetailPage.setQuantity(2);
  await productDetailPage.addToCartAndConfirm();

  await cartPage.goto();
  const lines = await cartPage.getLines();
  expect(lines, 'Both products should be in the cart.').toHaveLength(2);
  for (const line of lines) {
    expect(line.lineTotal, `Line total of ${line.name} should be unit price x quantity.`).toBe(line.unitPrice * line.quantity);
  }
});
