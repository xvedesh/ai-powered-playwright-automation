import { test, expect } from '@fixtures/local-shop';

// Vetted reference test for REQ-CHECKOUT-TOTAL-001 / INV-CHECKOUT-TOTAL.
// `verify:ai-tests` runs it first to calibrate the verifier: it must be ACCEPTED (passes on the
// correct fixture, fails on the seeded fault with a value mismatch on the invariant assertion).
test.describe('REQ-CHECKOUT-TOTAL-001 reference', () => {
  test('checkout total equals the sum of unit price x quantity over the cart lines', async ({ productDetailPage, cartPage, checkoutPage }) => {
    await test.step('Add product 1 with quantity 3 and product 2 with quantity 2', async () => {
      await productDetailPage.goto(1);
      await productDetailPage.setQuantity(3);
      await productDetailPage.addToCartAndConfirm();
      await productDetailPage.continueShopping();
      await productDetailPage.goto(2);
      await productDetailPage.setQuantity(2);
      await productDetailPage.addToCartAndConfirm();
    });

    const lines = await test.step('Read the cart lines', async () => {
      await cartPage.goto();
      await cartPage.expectDisplayed();
      return cartPage.getLines();
    });
    expect(lines.map((line) => [line.productId, line.quantity]), 'The cart should hold both lines with their quantities.').toEqual([
      [1, 3],
      [2, 2]
    ]);

    await cartPage.proceedToCheckout();
    await checkoutPage.expectReviewOrderVisible();
    const expectedTotal = lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
    const checkoutTotal = await checkoutPage.getTotalAmount();
    expect(checkoutTotal, 'INV-CHECKOUT-TOTAL: checkout Total Amount = sum of unit price x quantity.').toBe(expectedTotal);
  });
});
