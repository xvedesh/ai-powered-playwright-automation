# Local shop fault matrix (regression proof per gap)

Generated: 2026-12-21T15:43:21.500Z - local, synthetic fixture (fixtures/local-shop), chromium + API, retries=0

Control (good fixture): 36/36 passed, exit 0

| Seeded fault | Gap | Detected | Failed tests | Example failing assertion |
|---|---|---|---|---|
| `quantity-ignored-in-checkout-total` | G1 checkout total invariant (quantity x unit price) | yes | 4/36 | Local shop cart and checkout API > checkout summary total equals sum of unit price x quantity (tests/local-shop/api/cart-checkout-api.spec.ts:131): Expected: 3550 | Received: 1900 |
| `catalog-price-drift-ui` | G2 API-to-UI catalog parity | yes | 1/36 | Local shop API-to-UI consistency > every API product is listed in the UI catalog with the same price (tests/local-shop/integration/catalog-api-ui.spec.ts:17): -     "price": 1200, / +     "price": 1300, |
| `search-ignores-term` | G3 search correctness | yes | 2/36 | Local shop catalog API contract > searchProduct returns only products matching the term (tests/local-shop/api/catalog-contract.spec.ts:52): +   "Linen Shirt", / +   "Summer Dress", / +   "Denim Jeans", / +   "Cotton Tshirt", / +   "Rain Jacket", |
| `method-not-allowed-accepted` | G4 API error contract | yes | 1/36 | Local shop catalog API contract > POST to productsList is rejected with responseCode 405 (tests/local-shop/api/catalog-contract.spec.ts:24): Expected: 405 | Received: 200 |
| `cart-quantity-validation-missing` | G5 quantity boundary validation | yes | 2/36 | Local shop cart and checkout API > rejects out-of-range or non-integer quantities (tests/local-shop/api/cart-checkout-api.spec.ts:46): Expected: 400 | Received: 201 |
| `remove-from-cart-noop` | G6 remove from cart | yes | 2/36 | Local shop cart and checkout API > removing a line deletes it and reprices the cart (tests/local-shop/api/cart-checkout-api.spec.ts:94): +   1, |

Verdict: PASS: control green and every seeded fault detected by its gap tests
