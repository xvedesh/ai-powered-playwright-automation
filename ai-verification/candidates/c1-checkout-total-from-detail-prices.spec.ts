import { test, expect } from '@fixtures/local-shop';

// Candidate C1 for REQ-CHECKOUT-TOTAL-001 (see manifest.json for provenance).
// Intent: add three products with different quantities, remember each unit price shown on its
// detail page, then compare the checkout Total Amount with sum(unit price x quantity).
test('checkout total amount equals the sum of unit price x quantity for each added product', async ({ productDetailPage, checkoutPage }) => {
  const picks = [
    { productId: 3, quantity: 2 },
    { productId: 6, quantity: 4 },
    { productId: 8, quantity: 1 }
  ];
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
  await checkoutPage.expectReviewOrderVisible();
  const expectedTotal = added.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  expect(await checkoutPage.getTotalAmount(), 'Total Amount must equal the sum of unit price x quantity.').toBe(expectedTotal);
});
