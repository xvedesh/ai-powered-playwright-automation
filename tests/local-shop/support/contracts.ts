import { expect } from '@playwright/test';

import type { Product } from '@api/models/Product';
import type { Cart } from '@api/models/Cart';

/** Contract of one product in productsList / searchProduct responses. */
export function expectProductContract(product: Product): void {
  expect(product, 'Each product should expose the documented fields.').toEqual({
    id: expect.any(Number),
    name: expect.any(String),
    price: expect.stringMatching(/^Rs\. \d+$/),
    brand: expect.any(String),
    category: {
      usertype: { usertype: expect.any(String) },
      category: expect.any(String)
    }
  });
  expect(Number.isInteger(product.id) && product.id > 0, `Product id ${product.id} should be a positive integer.`).toBe(true);
  expect(product.name.trim().length, `Product ${product.id} should have a non-empty name.`).toBeGreaterThan(0);
}

/** Every cart line costs unit price x quantity and the subtotal is their sum. */
export function expectCartPricedCorrectly(cart: Cart): void {
  for (const line of cart.lines) {
    expect(line.lineTotal, `Line total of ${line.name} should equal ${line.unitPrice} x ${line.quantity}.`).toBe(line.unitPrice * line.quantity);
  }
  expect(cart.subtotal, 'Cart subtotal should equal the sum of its line totals.').toBe(cart.lines.reduce((sum, line) => sum + line.lineTotal, 0));
  expect(cart.itemCount, 'Cart item count should equal the sum of line quantities.').toBe(cart.lines.reduce((sum, line) => sum + line.quantity, 0));
}

export function priceOf(product: Product): number {
  return Number(product.price.replace(/^Rs\.\s*/, ''));
}

export function matchesSearchTerm(product: Product, term: string): boolean {
  const needle = term.toLowerCase();
  return [product.name, product.category.category, product.category.usertype.usertype].some((value) => value.toLowerCase().includes(needle));
}
