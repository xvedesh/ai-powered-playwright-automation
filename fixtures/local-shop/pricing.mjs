// Pricing rules for the local shop fixture.
//
// Business rule (REQ-CHECKOUT-TOTAL-001): every cart line costs
// unit price x quantity, and the checkout total is the sum of those line totals.
// There is no tax, shipping or discount in this fixture, so the invariant is exact.

import { findProduct } from './catalog.mjs';

/**
 * @typedef {{ productId: number, name: string, unitPrice: number, quantity: number, lineTotal: number }} PricedLine
 */

/**
 * @param {Map<number, number>} quantities productId -> quantity
 * @returns {PricedLine[]}
 */
export function priceLines(quantities) {
  /** @type {PricedLine[]} */
  const lines = [];
  for (const [productId, quantity] of quantities) {
    const product = findProduct(productId);
    if (!product) {
      continue;
    }
    lines.push({
      productId,
      name: product.name,
      unitPrice: product.price,
      quantity,
      lineTotal: product.price * quantity
    });
  }
  return lines;
}

/**
 * Cart view pricing (used by /view_cart and GET /api/cart). Always correct.
 * @param {Map<number, number>} quantities
 */
export function priceCart(quantities) {
  const lines = priceLines(quantities);
  return {
    lines,
    itemCount: lines.reduce((count, line) => count + line.quantity, 0),
    subtotal: lines.reduce((sum, line) => sum + line.lineTotal, 0)
  };
}

/**
 * Checkout pricing (used by /checkout, GET /api/checkout/summary and POST /api/orders).
 * The seeded fault "quantity-ignored-in-checkout-total" lives here on purpose: it models
 * a checkout service that re-prices lines from SKUs and forgets the quantity, while the
 * cart page keeps showing correct line totals.
 * @param {Map<number, number>} quantities
 * @param {{ seededFault: string | null }} options
 */
export function priceCheckout(quantities, { seededFault }) {
  const lines = priceLines(quantities);
  const total =
    seededFault === 'quantity-ignored-in-checkout-total'
      ? lines.reduce((sum, line) => sum + line.unitPrice, 0)
      : lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  return {
    lines,
    itemCount: lines.reduce((count, line) => count + line.quantity, 0),
    total,
    currency: 'Rs.'
  };
}
