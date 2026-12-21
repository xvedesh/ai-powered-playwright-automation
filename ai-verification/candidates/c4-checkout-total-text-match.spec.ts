import { test, expect } from '@fixtures/local-shop';

// Candidate C4 for REQ-CHECKOUT-TOTAL-001 (see manifest.json for provenance).
// Intent: checks the right number, but by waiting for the expected text to appear. On a wrong
// total it can only report "element not found" after the expect timeout, never the actual value.
test('checkout shows the expected total amount text', async ({ productDetailPage, checkoutPage }) => {
  const unitPrice = 500;
  const quantity = 3;
  await productDetailPage.goto(1);
  await productDetailPage.setQuantity(quantity);
  await productDetailPage.addToCartAndConfirm();

  await checkoutPage.goto();
  const expectedTotal = unitPrice * quantity;
  await expect(checkoutPage.totalAmountRow.getByText(`Rs. ${expectedTotal}`), 'Checkout should show the total amount.').toBeVisible();
});
