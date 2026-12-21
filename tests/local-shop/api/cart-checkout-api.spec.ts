import { ApiClient } from '@api/core/ApiClient';
import type { ApiMessageResponse, Cart, CartResponse } from '@api/models/Cart';
import { CartService } from '@api/services/CartService';
import { test, expect } from '@fixtures/local-shop';

import { expectCartPricedCorrectly, priceOf } from '../support/contracts';

test.describe('Local shop cart and checkout API', () => {
  test('adding a line prices it as unit price x quantity', async ({ cartService, productsService }) => {
    const catalog = await productsService.getAllProducts();
    const product = catalog.products.find((entry) => entry.id === 3)!;

    const cart = await cartService.addItem(product.id, 3);

    expect(cart.lines).toEqual([
      { productId: 3, name: product.name, unitPrice: priceOf(product), quantity: 3, lineTotal: priceOf(product) * 3 }
    ]);
    expectCartPricedCorrectly(cart);
  });

  test('adding the same product twice accumulates the quantity', async ({ cartService }) => {
    await cartService.addItem(1, 2);
    const cart = await cartService.addItem(1, 5);

    expect(cart.lines, 'A second add of the same product should not create a second line.').toHaveLength(1);
    expect(cart.lines[0]?.quantity).toBe(7);
    expectCartPricedCorrectly(cart);
  });

  test('accepts the quantity boundaries 1 and 99', async ({ cartService }) => {
    await cartService.addItem(2, 1);
    const cart = await cartService.addItem(4, 99);

    expect(cart.lines.map((line) => [line.productId, line.quantity])).toEqual([
      [2, 1],
      [4, 99]
    ]);
    expectCartPricedCorrectly(cart);
  });

  test('rejects out-of-range or non-integer quantities', async ({ cartService, apiClient }) => {
    const invalidQuantities: unknown[] = [0, -1, 100, 2.5, 'abc', null];
    for (const quantity of invalidQuantities) {
      await test.step(`quantity ${JSON.stringify(quantity)} is rejected`, async () => {
        const response = await apiClient.send<ApiMessageResponse>('POST', '/api/cart/items', { json: { productId: 1, quantity } });
        expect(response.status, `quantity ${JSON.stringify(quantity)} must be rejected with HTTP 400.`).toBe(400);
        expect(response.body.message).toBe('quantity must be an integer between 1 and 99.');
      });
    }

    await test.step('a line cannot grow beyond 99 units through repeated adds', async () => {
      await cartService.addItem(1, 60);
      const overflow = await apiClient.send<ApiMessageResponse>('POST', '/api/cart/items', { json: { productId: 1, quantity: 40 } });
      expect(overflow.status).toBe(400);
      expect(overflow.body.message).toBe('A cart line cannot exceed 99 units.');
    });

    await test.step('rejected requests leave the cart unchanged', async () => {
      const cart = await cartService.getCart();
      expect(cart.lines.map((line) => [line.productId, line.quantity])).toEqual([[1, 60]]);
    });
  });

  test('rejects unknown products and malformed bodies', async ({ apiClient }) => {
    const unknown = await apiClient.send<ApiMessageResponse>('POST', '/api/cart/items', { json: { productId: 999, quantity: 1 } });
    expect(unknown.status).toBe(404);
    expect(unknown.body.message).toBe('Product not found.');

    const badId = await apiClient.send<ApiMessageResponse>('POST', '/api/cart/items', { json: { productId: 'one', quantity: 1 } });
    expect(badId.status).toBe(400);

    const notAnObject = await apiClient.send<ApiMessageResponse>('POST', '/api/cart/items', { json: [1, 2] });
    expect(notAnObject.status).toBe(400);
    expect(notAnObject.body.message).toBe('Request body must be a JSON object.');

    const notInCart = await apiClient.send<ApiMessageResponse>('PATCH', '/api/cart/items/5', { json: { quantity: 2 } });
    expect(notInCart.status, 'Updating a product that is not in the cart is a 404.').toBe(404);
  });

  test('updating a line quantity reprices it', async ({ cartService }) => {
    await cartService.addItem(5, 1);
    const cart = await cartService.updateQuantity(5, 4);

    expect(cart.lines[0]).toMatchObject({ productId: 5, quantity: 4 });
    expectCartPricedCorrectly(cart);
  });

  test('removing a line deletes it and reprices the cart', async ({ cartService }) => {
    await cartService.addItem(1, 2);
    await cartService.addItem(6, 3);

    const afterRemoval = await cartService.removeItem(1);

    expect(afterRemoval.lines.map((line) => line.productId), 'Only the remaining product should be left.').toEqual([6]);
    expectCartPricedCorrectly(afterRemoval);
    const reread = await cartService.getCart();
    expect(reread, 'A fresh GET should reflect the removal.').toEqual(afterRemoval);
  });

  test('carts are isolated per client session', async ({ cartService, playwright, baseURL }) => {
    await cartService.addItem(7, 2);

    const otherContext = await playwright.request.newContext({ baseURL });
    try {
      const otherCart: Cart = await new CartService(new ApiClient(otherContext)).getCart();
      expect(otherCart.lines, 'A different client session must start with an empty cart.').toEqual([]);
    } finally {
      await otherContext.dispose();
    }

    const ownCart = await cartService.getCart();
    expect(ownCart.lines.map((line) => line.productId)).toEqual([7]);
  });

  test('checkout summary total equals sum of unit price x quantity', async ({ cartService }) => {
    const quantities = new Map([
      [1, 3],
      [2, 2],
      [8, 1]
    ]);
    let cart: Cart | undefined;
    for (const [productId, quantity] of quantities) {
      cart = await cartService.addItem(productId, quantity);
    }
    const expectedTotal = cart!.lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);

    const summary = await cartService.getCheckoutSummary();

    expect(summary.lines.map((line) => [line.productId, line.quantity])).toEqual([...quantities.entries()]);
    expect(summary.itemCount).toBe(6);
    expect(summary.total, 'Checkout total must equal the sum of unit price x quantity over all lines.').toBe(expectedTotal);
  });

  test('checkout and order placement are refused for an empty cart (409)', async ({ apiClient }) => {
    const summary = await apiClient.send<ApiMessageResponse>('GET', '/api/checkout/summary');
    expect(summary.status).toBe(409);
    expect(summary.body).toEqual({ responseCode: 409, message: 'Cart is empty.' });

    const order = await apiClient.send<ApiMessageResponse>('POST', '/api/orders');
    expect(order.status).toBe(409);
  });

  test('placing an order freezes the checkout total and empties the cart', async ({ cartService, apiClient }) => {
    await cartService.addItem(3, 2);
    await cartService.addItem(6, 5);
    const summary = await cartService.getCheckoutSummary();

    const order = await cartService.placeOrder();

    expect(order.id).toMatch(/^ORD-\d{4}$/);
    expect(order.status).toBe('confirmed');
    expect(order.total, 'The order total must equal 2 x 1200 + 5 x 400 for this cart.').toBe(2 * 1200 + 5 * 400);
    expect(order.total, 'The order total must equal the checkout summary total.').toBe(summary.total);
    expect((await cartService.getOrder(order.id)).total).toBe(order.total);
    expect((await cartService.getCart()).lines, 'The cart is emptied after the order is placed.').toEqual([]);

    const missing = await apiClient.send<CartResponse>('GET', '/api/orders/ORD-9999');
    expect(missing.status).toBe(404);
  });
});
