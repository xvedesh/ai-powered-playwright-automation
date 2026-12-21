# REQ-CHECKOUT-TOTAL-001 — Checkout total reflects cart quantities

**System under test:** the local shop fixture (`fixtures/local-shop`, contract in
`fixtures/local-shop/CONTRACT.md`), served at `http://127.0.0.1:4300`. Synthetic data only.

## Requirement

A shopper can add products to the cart with a quantity between 1 and 99 (product detail page:
`Quantity` input, then `Add to cart`). On checkout (`/checkout`, "Review Your Order"), the
**Total Amount** shown must equal the sum, over all cart lines, of the line's unit price
multiplied by its quantity.

## Invariant `INV-CHECKOUT-TOTAL`

```
checkoutTotal == Σ over cart lines (unitPrice × quantity)
```

A test proposed for this requirement is acceptable only if:

1. it asserts this invariant with a real `expect` (not only that a page or an element exists);
2. it passes, repeatedly, on the correct fixture;
3. it fails on the seeded regression `quantity-ignored-in-checkout-total` (the checkout total
   ignores quantities), and the failure is an expected-vs-actual mismatch on that assertion —
   not a timeout, a missing element, a setup error or a flaky retry.

## Constraints for proposed tests

- Use the fixtures exported by `@fixtures/local-shop` (page objects `productDetailPage`,
  `productsPage`, `cartPage`, `checkoutPage`, `orderConfirmationPage`; API helpers
  `sessionCartService`, `cartService`, `productsService`).
- No stubbing of the system under test (`page.route`, `fulfill`), no fixed sleeps
  (`waitForTimeout`), no external URLs, no filesystem / process / environment access,
  no credentials, no `test.only` / `skip` / `fixme`.
- At least one line must have a quantity greater than 1 (otherwise the invariant cannot
  distinguish a correct total from one that ignores quantities).
