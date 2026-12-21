import { test, expect } from '@fixtures/local-shop';

// Candidate C2 for REQ-CHECKOUT-TOTAL-001 (see manifest.json for provenance).
// Intent: a typical "smoke" proposal — it reaches checkout and checks the page renders.
test('checkout page opens with a total after adding a product', async ({ productDetailPage, cartPage, checkoutPage }) => {
  await productDetailPage.goto(1);
  await productDetailPage.setQuantity(3);
  await productDetailPage.addToCartAndConfirm();

  await cartPage.goto();
  await cartPage.proceedToCheckout();
  await checkoutPage.expectReviewOrderVisible();
  await expect(checkoutPage.totalAmountRow, 'The checkout page should show a Total Amount row.').toBeVisible();
});
