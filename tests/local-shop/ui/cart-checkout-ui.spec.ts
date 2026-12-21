import { test, expect } from '@fixtures/local-shop';

test.describe('Local shop cart and checkout UI', () => {
  test('cart shows unit price, quantity and line total for each product', async ({ productsPage, productDetailPage, cartPage }) => {
    await test.step('Add product 1 from the listing and product 3 with quantity 2 from its detail page', async () => {
      await productsPage.goto();
      await productsPage.waitForLoaded();
      await productsPage.addProductToCartById(1);
      await productsPage.clickContinueShopping();
      await productDetailPage.goto(3);
      await productDetailPage.setQuantity(2);
      await productDetailPage.addToCartAndConfirm();
      await productDetailPage.viewCart();
      await cartPage.expectDisplayed();
    });

    await test.step('Verify every line: price, quantity and price x quantity', async () => {
      const lines = await cartPage.getLines();
      expect(lines.map((line) => [line.name, line.unitPrice, line.quantity]), 'Cart lines should match what was added.').toEqual([
        ['Blue Top', 500, 1],
        ['Summer Dress', 1200, 2]
      ]);
      for (const line of lines) {
        expect(line.lineTotal, `Line total of ${line.name} should be ${line.unitPrice} x ${line.quantity}.`).toBe(line.unitPrice * line.quantity);
      }
    });
  });

  test('checkout page total amount equals sum of cart line totals', async ({ productDetailPage, cartPage, checkoutPage }) => {
    await test.step('Add two products with quantities 3 and 2', async () => {
      await productDetailPage.goto(1);
      await productDetailPage.setQuantity(3);
      await productDetailPage.addToCartAndConfirm();
      await productDetailPage.continueShopping();
      await productDetailPage.goto(2);
      await productDetailPage.setQuantity(2);
      await productDetailPage.addToCartAndConfirm();
    });

    const cartLines = await test.step('Read the cart lines', async () => {
      await cartPage.goto();
      await cartPage.expectDisplayed();
      return cartPage.getLines();
    });

    await test.step('Proceed to checkout and compare the total with quantity x unit price', async () => {
      await cartPage.proceedToCheckout();
      await checkoutPage.expectReviewOrderVisible();
      const orderLines = await checkoutPage.getOrderLines();
      expect(orderLines.map((line) => [line.productId, line.quantity]), 'Checkout should review the cart lines unchanged.').toEqual(
        cartLines.map((line) => [line.productId, line.quantity])
      );
      const expectedTotal = cartLines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
      expect(await checkoutPage.getTotalAmount(), 'Checkout Total Amount must equal the sum of unit price x quantity.').toBe(expectedTotal);
    });
  });

  test('removing a product in the UI updates the cart', async ({ sessionCartService, cartPage }) => {
    await sessionCartService.addItem(1, 1);
    await sessionCartService.addItem(2, 1);
    await cartPage.goto();
    expect(await cartPage.getProductNames()).toEqual(['Blue Top', 'Linen Shirt']);

    await cartPage.removeProductAt(0);
    await expect(cartPage.cartRows, 'Exactly one line should remain after removing one product.').toHaveCount(1);
    expect(await cartPage.getProductNames()).toEqual(['Linen Shirt']);

    await cartPage.removeAllProducts();
    await cartPage.expectEmpty();
    expect((await sessionCartService.getCart()).lines, 'The cart API should agree that the cart is empty.').toEqual([]);
  });

  test('invalid quantity is rejected in the UI and the cart stays empty', async ({ productDetailPage, sessionCartService }) => {
    await productDetailPage.goto(1);
    await productDetailPage.setQuantity(0);
    await productDetailPage.addToCart();

    await productDetailPage.expectAddToCartError(/quantity must be an integer between 1 and 99/);
    expect((await sessionCartService.getCart()).lines).toEqual([]);
  });

  test('placing an order shows a confirmation with the checkout total', async ({ sessionCartService, checkoutPage, orderConfirmationPage }) => {
    await sessionCartService.addItem(7, 2);
    await sessionCartService.addItem(8, 1);

    await checkoutPage.goto();
    await checkoutPage.expectReviewOrderVisible();
    const checkoutTotal = await checkoutPage.getTotalAmount();
    expect(checkoutTotal, 'Checkout total must be 2 x 2200 + 1 x 750.').toBe(2 * 2200 + 750);

    await checkoutPage.placeOrder();
    await orderConfirmationPage.expectConfirmed();
    expect(await orderConfirmationPage.getOrderTotal(), 'The confirmed order total must equal the reviewed checkout total.').toBe(checkoutTotal);
    const order = await sessionCartService.getOrder(await orderConfirmationPage.getOrderId());
    expect(order.total).toBe(checkoutTotal);
  });
});
