// Seeded-regression catalog for the local shop fixture.
//
// A fault is ONLY activated when the server is started with
// SHOP_SEEDED_FAULT=<id> (or --seeded-fault <id>). The normal local suite
// (playwright.local.config.ts without LOCAL_SHOP_SEEDED_FAULT) never sets it,
// and its global setup refuses to run against a server that reports a fault.
//
// Each fault is tied to a coverage gap found in the Task 1 audit and lists the
// local tests that are expected to detect it (regression proof per gap).

/** @typedef {{ id: string, gap: string, description: string, expectedDetectors: string[] }} SeededFault */

/** @type {ReadonlyArray<SeededFault>} */
export const SEEDED_FAULTS = Object.freeze([
  {
    id: 'quantity-ignored-in-checkout-total',
    gap: 'G1 checkout total invariant (quantity x unit price)',
    description: 'Checkout summary, checkout page and order total add each line once at unit price, ignoring quantity. Cart line totals stay correct.',
    expectedDetectors: ['checkout summary total equals sum of unit price x quantity', 'checkout page total amount equals sum of cart line totals']
  },
  {
    id: 'catalog-price-drift-ui',
    gap: 'G2 API-to-UI catalog parity',
    description: 'The products page renders one product (id 3) with a price 100 higher than the productsList API returns.',
    expectedDetectors: ['every API product is listed in the UI catalog with the same price']
  },
  {
    id: 'search-ignores-term',
    gap: 'G3 search correctness',
    description: 'Search (API and UI) ignores the search term and returns the whole catalog.',
    expectedDetectors: ['searchProduct returns only products matching the term', 'UI search shows exactly the API search results']
  },
  {
    id: 'method-not-allowed-accepted',
    gap: 'G4 API error contract',
    description: 'POST /api/productsList is answered like GET (responseCode 200 with products) instead of 405.',
    expectedDetectors: ['POST to productsList is rejected with responseCode 405']
  },
  {
    id: 'cart-quantity-validation-missing',
    gap: 'G5 quantity boundary validation',
    description: 'Cart API accepts quantity 0 and quantities above 99.',
    expectedDetectors: ['rejects out-of-range or non-integer quantities']
  },
  {
    id: 'remove-from-cart-noop',
    gap: 'G6 remove from cart',
    description: 'DELETE /api/cart/items/:id answers 200 but leaves the line in the cart.',
    expectedDetectors: ['removing a line deletes it and reprices the cart', 'removing a product in the UI updates the cart']
  }
]);

export const SEEDED_FAULT_IDS = Object.freeze(SEEDED_FAULTS.map((fault) => fault.id));

/**
 * @param {string | undefined | null} raw
 * @returns {string | null}
 */
export function resolveSeededFault(raw) {
  const value = (raw ?? '').trim();
  if (!value) {
    return null;
  }
  if (!SEEDED_FAULT_IDS.includes(value)) {
    throw new Error(`Unknown seeded fault "${value}". Known faults: ${SEEDED_FAULT_IDS.join(', ')}`);
  }
  return value;
}
