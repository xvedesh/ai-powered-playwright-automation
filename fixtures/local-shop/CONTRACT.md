# Local shop fixture — contract (`local-shop@1.0.0`)

A self-contained, synthetic shop (Node stdlib only, no dependencies) used by the offline
Playwright lane (`npm run test:local`) and by the AI test verification workflow. It binds to
`127.0.0.1:${SHOP_PORT:-4300}`, never calls out, keeps state in memory, and resets on restart.
All products, brands and prices are invented. There are no accounts, no payment form and no
personal data.

Start it on its own with `npm run shop:start` (or `node fixtures/local-shop/server.mjs --port 4310`).

## Pricing rule (REQ-CHECKOUT-TOTAL-001)

- A cart line costs `unitPrice × quantity`; quantity is an integer from 1 to 99.
- The checkout total is `Σ (unitPrice × quantity)` over all lines. No tax, shipping or discount.
- The order total is the checkout total at the moment the order is placed.

## Pages (server-rendered; markup reuses the existing page objects' selectors)

| Path | Content |
|---|---|
| `/` | Home with four featured products |
| `/products`, `/products?search=<term>` | Catalog / "Searched Products" cards (`.features_items .product-image-wrapper`) |
| `/product_details/:id` | Name, category, price, quantity input, "Add to cart"; 404 page for unknown ids |
| `/brand_products/:brand`, `/category_products/:id` | Filtered catalog |
| `/view_cart` | Rows `tr#product-<id>` with price, quantity, line total; "Cart is empty!" when empty |
| `/checkout` | "Review Your Order" rows plus a `Total Amount` row; "Place Order" |
| `/order_placed/:id` | "Congratulations! Your order has been confirmed!" with order id and total |

## API mirrored from the public practice-site API

These answer **HTTP 200** and carry the business status in `responseCode`, as the practice
site documents for APIs 1–6.

| Method & path | Result |
|---|---|
| `GET /api/productsList` | `{ responseCode: 200, products: Product[] }` |
| any other method on `/api/productsList` | `{ responseCode: 405, message: "This request method is not supported." }` |
| `GET /api/brandsList` | `{ responseCode: 200, brands: { id, brand }[] }`; other methods → 405 body |
| `POST /api/searchProduct` (form `search_product`) | `{ responseCode: 200, products }` matching name, category or usertype (case-insensitive substring) |
| `POST /api/searchProduct` without/blank `search_product` | `{ responseCode: 400, message: "Bad request, search_product parameter is missing in POST request." }` |

`Product = { id: number, name: string, price: "Rs. <int>", brand: string, category: { usertype: { usertype: string }, category: string } }`

## Fixture-native API (real HTTP status; `responseCode` mirrors it)

The cart is bound to the `shop_cart` cookie (HttpOnly, SameSite=Lax). Each browser context or
API request context therefore has its own cart, which keeps parallel tests isolated.

| Method & path | Success | Errors |
|---|---|---|
| `GET /api/products/:id` | 200 `{ product }` | 400 malformed id, 404 unknown |
| `GET /api/cart` | 200 `{ cart: { lines, itemCount, subtotal } }` | 405 other methods (with `Allow`) |
| `DELETE /api/cart` | 200 empty cart | |
| `POST /api/cart/items` JSON `{ productId, quantity }` | 201 `{ cart }`; same product accumulates | 400 bad id / quantity / line > 99, 404 unknown product, 413 body > 16 KB, 415 other content types |
| `PATCH /api/cart/items/:productId` JSON `{ quantity }` | 200 `{ cart }` | 400, 404 not in cart |
| `DELETE /api/cart/items/:productId` | 200 `{ cart }` | 404 not in cart |
| `GET /api/checkout/summary` | 200 `{ summary: { lines, itemCount, total, currency } }` | 409 empty cart |
| `POST /api/orders` | 201 `{ order: { id: "ORD-0001", lines, itemCount, total, currency, status: "confirmed" } }`, cart emptied | 409 empty cart |
| `GET /api/orders/:id` | 200 `{ order }` | 404 |
| unknown `/api/*` | | 404 JSON |

`CartLine = { productId, name, unitPrice, quantity, lineTotal }` (numbers in whole rupees).

<!-- harness-only: the test-generation prompt (agents/testgen_agent/prompt.py) stops at this line. -->

## Test-only endpoints and switches (harness only)

Not part of the shop's public surface. Tests that use `@fixtures/local-shop` cannot reach
`/__fixture/*` (the egress guard refuses it in the browser and the API contexts), and the
test-generation prompt does not include this section, so a proposed test cannot ask the server
which variant it is talking to.


- `GET /__fixture/health` → `{ status: "ok", fixture: "local-shop@1.0.0", seededFault: null | "<id>" }`.
- `SHOP_SEEDED_FAULT=<id>` (or `--seeded-fault <id>`) starts a **test-only** variant with one
  seeded regression from [`faults.mjs`](faults.mjs). The normal suite never sets it; its global
  setup refuses a server whose `seededFault` differs from what the run expects.

| Seeded fault | What breaks |
|---|---|
| `quantity-ignored-in-checkout-total` | checkout summary, checkout page and order total use Σ unitPrice (cart page stays correct) |
| `catalog-price-drift-ui` | `/products` renders product 3 at +100 vs the API |
| `search-ignores-term` | search (API and UI) returns the whole catalog |
| `method-not-allowed-accepted` | `POST /api/productsList` answers like GET |
| `cart-quantity-validation-missing` | quantity 0 and > 99 accepted |
| `remove-from-cart-noop` | `DELETE /api/cart/items/:id` answers 200 but keeps the line |
