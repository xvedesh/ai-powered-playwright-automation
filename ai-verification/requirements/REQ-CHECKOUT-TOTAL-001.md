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

A proposed test must assert this invariant with an equality `expect` on the numbers (not only
that a page or an element exists), and must fail with an expected-vs-actual mismatch whenever
the Total Amount is wrong.

## Constraints for proposed tests

- Use the fixtures exported by `@fixtures/local-shop` (page objects `productDetailPage`,
  `productsPage`, `cartPage`, `checkoutPage`, `orderConfirmationPage`; API helpers
  `sessionCartService`, `cartService`, `productsService`).
- No stubbing of the system under test (`page.route`, `fulfill`), no fixed sleeps
  (`waitForTimeout`), no absolute URLs (navigate with one relative literal such as
  `'/checkout'`), no filesystem / process / environment / module access, no credentials,
  no `test.only` / `skip` / `fixme` / `fail` / `slow`, no test-info parameter.
- At least one line must have a quantity greater than 1 (with quantity 1 everywhere,
  `unitPrice × quantity` and `unitPrice` are the same number).

<!-- verifier-only: the test-generation prompt (agents/testgen_agent/prompt.py) stops at this line. -->

## How proposals are verified (not sent to the generator)

The verifier (`ai-verification/verifier`) accepts a proposal only if it passes static review,
passes on the correct fixture in every repeat, and — held out from the generator, like a test
set — fails on the seeded regression `quantity-ignored-in-checkout-total` (the checkout total
ignores quantities) in every test and every repeat, as an expected-vs-actual mismatch on the
proposal's own invariant assertion: not a timeout, a missing element, a setup error or a retry.
See `docs/ai-test-verification.md`.
