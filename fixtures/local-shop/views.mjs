// Server-rendered HTML for the local shop fixture.
//
// The markup deliberately reuses the class names / roles that the framework's
// existing page objects (ProductsPage, ProductDetailPage, CartPage, CheckoutPage)
// already target, so the same page objects drive both the external practice site
// and this self-contained fixture.

import { CATEGORIES, FIXTURE_VERSION, formatRupees, listBrands, PRODUCTS } from './catalog.mjs';

/** @param {unknown} value */
export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const STYLE = `
body{font-family:system-ui,Segoe UI,Arial,sans-serif;margin:0;color:#222;background:#fafafa}
#header{display:flex;gap:24px;align-items:center;padding:12px 24px;background:#fff;border-bottom:1px solid #ddd}
#header nav a{margin-right:16px;color:#333;text-decoration:none;font-weight:600}
.fixture-banner{margin-left:auto;font-size:12px;color:#666}
main{padding:24px;max-width:1100px;margin:0 auto}
.layout{display:grid;grid-template-columns:220px 1fr;gap:24px}
.features_items{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:16px}
.features_items>h2{grid-column:1/-1;margin:0}
.product-image-wrapper{background:#fff;border:1px solid #e5e5e5;padding:12px}
.productinfo h2{color:#fe980f;margin:4px 0}
table{border-collapse:collapse;width:100%;background:#fff}td{border-bottom:1px solid #eee;padding:8px}
.btn{display:inline-block;padding:8px 14px;background:#fe980f;color:#fff;border:0;text-decoration:none;cursor:pointer}
.modal{position:fixed;inset:0;background:rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center}
.modal[hidden]{display:none}
.modal-content{background:#fff;padding:24px;min-width:280px}
.alert-danger{color:#a00;margin-top:8px}
`;

/**
 * @param {{ title: string, body: string }} page
 */
export function layout({ title, body }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Local Fixture Shop - ${escapeHtml(title)}</title>
<link rel="icon" href="/favicon.ico">
<style>${STYLE}</style>
</head>
<body>
<header id="header">
  <a href="/"><img src="/static/logo.svg" width="140" height="32" alt="Website for automation practice - local fixture shop"></a>
  <nav aria-label="Main">
    <a href="/">Home</a>
    <a href="/products">Products</a>
    <a href="/view_cart">Cart</a>
  </nav>
  <span class="fixture-banner">${escapeHtml(FIXTURE_VERSION)} - synthetic data only, no payments or accounts</span>
</header>
<main>
${body}
</main>
<div id="cartModal" class="modal" hidden>
  <div class="modal-content" role="dialog" aria-label="Added to cart">
    <h4>Added!</h4>
    <p>Your product has been added to cart.</p>
    <p><a href="/view_cart">View Cart</a></p>
    <button type="button" class="btn close-modal">Continue Shopping</button>
  </div>
</div>
<script src="/static/shop.js"></script>
</body>
</html>`;
}

/**
 * @param {import('./catalog.mjs').CatalogProduct} product
 * @param {number} displayedPrice
 */
function productCard(product, displayedPrice) {
  return `<div class="product-image-wrapper" data-product-id="${product.id}">
  <div class="single-products">
    <div class="productinfo text-center">
      <h2>${escapeHtml(formatRupees(displayedPrice))}</h2>
      <p>${escapeHtml(product.name)}</p>
      <a href="#" data-product-id="${product.id}" class="btn btn-default add-to-cart">Add to cart</a>
    </div>
  </div>
  <div class="choose"><a href="/product_details/${product.id}">View Product</a></div>
</div>`;
}

function sidebar() {
  const categories = CATEGORIES.map(
    (category) => `<li><a href="/category_products/${category.id}">${escapeHtml(category.usertype)} - ${escapeHtml(category.category)}</a></li>`
  ).join('\n');
  const brands = listBrands()
    .map((entry) => {
      const count = PRODUCTS.filter((product) => product.brand === entry.brand).length;
      return `<li><a href="/brand_products/${encodeURIComponent(entry.brand)}"><span class="pull-right">(${count})</span>${escapeHtml(entry.brand)}</a></li>`;
    })
    .join('\n');
  return `<aside class="left-sidebar">
  <h2>Category</h2>
  <ul id="accordian">${categories}</ul>
  <div class="brands_products"><h2>Brands</h2><ul class="brands-name">${brands}</ul></div>
</aside>`;
}

/**
 * @param {{ heading: string, products: ReadonlyArray<import('./catalog.mjs').CatalogProduct>, searchTerm?: string, priceFor: (product: import('./catalog.mjs').CatalogProduct) => number }} options
 */
export function productsPage({ heading, products, searchTerm = '', priceFor }) {
  const cards = products.length
    ? products.map((product) => productCard(product, priceFor(product))).join('\n')
    : '<p class="no-results">No products found.</p>';
  return layout({
    title: heading,
    body: `<div class="layout">
${sidebar()}
<section>
  <form id="search-form" action="/products" method="get" role="search">
    <input type="text" id="search_product" name="search" placeholder="Search Product" value="${escapeHtml(searchTerm)}">
    <button type="submit" id="submit_search" class="btn">Search</button>
  </form>
  <div class="features_items">
    <h2 class="title text-center">${escapeHtml(heading)}</h2>
    ${cards}
  </div>
  <div class="alert-danger" role="alert" hidden></div>
</section>
</div>`
  });
}

/** @param {import('./catalog.mjs').CatalogProduct} product */
export function productDetailPage(product) {
  return layout({
    title: product.name,
    body: `<div class="product-details">
  <div class="product-information" data-product-id="${product.id}">
    <h2>${escapeHtml(product.name)}</h2>
    <p>Category: ${escapeHtml(product.usertype)} &gt; ${escapeHtml(product.category)}</p>
    <span>
      <span>${escapeHtml(formatRupees(product.price))}</span>
      <label for="quantity">Quantity:</label>
      <input id="quantity" name="quantity" type="number" value="1" min="1" max="99">
      <button type="button" class="btn btn-default cart" data-product-id="${product.id}">Add to cart</button>
    </span>
    <p><b>Availability:</b> ${escapeHtml(product.availability)}</p>
    <p><b>Condition:</b> ${escapeHtml(product.condition)}</p>
    <p><b>Brand:</b> ${escapeHtml(product.brand)}</p>
    <div class="alert-danger" role="alert" hidden></div>
  </div>
</div>`
  });
}

/**
 * @param {import('./pricing.mjs').PricedLine} line
 * @param {boolean} removable
 */
function lineRow(line, removable) {
  const removeCell = removable
    ? `<td class="cart_delete"><a href="#" class="cart_quantity_delete" data-product-id="${line.productId}" aria-label="Remove ${escapeHtml(line.name)}">X</a></td>`
    : '';
  return `<tr id="product-${line.productId}">
  <td class="cart_description"><h4><a href="/product_details/${line.productId}">${escapeHtml(line.name)}</a></h4></td>
  <td class="cart_price"><p>${escapeHtml(formatRupees(line.unitPrice))}</p></td>
  <td class="cart_quantity"><button type="button" class="disabled">${line.quantity}</button></td>
  <td class="cart_total"><p class="cart_total_price">${escapeHtml(formatRupees(line.lineTotal))}</p></td>
  ${removeCell}
</tr>`;
}

const EMPTY_CART = '<span id="empty_cart"><p>Cart is empty! Click <a href="/products">here</a> to buy products.</p></span>';

/** @param {{ lines: import('./pricing.mjs').PricedLine[] }} cart */
export function cartPage(cart) {
  const content = cart.lines.length
    ? `<table id="cart_info_table">
  <thead><tr><td>Description</td><td>Price</td><td>Quantity</td><td>Total</td><td></td></tr></thead>
  <tbody>${cart.lines.map((line) => lineRow(line, true)).join('\n')}</tbody>
</table>
<p><a class="btn btn-default check_out" href="/checkout">Proceed To Checkout</a></p>`
    : EMPTY_CART;
  return layout({
    title: 'Shopping Cart',
    body: `<section id="cart_items">
  <ol class="breadcrumb"><li><a href="/">Home</a></li><li class="active">Shopping Cart</li></ol>
  <div id="cart_info">${content}</div>
  <div class="alert-danger" role="alert" hidden></div>
</section>`
  });
}

/** @param {{ lines: import('./pricing.mjs').PricedLine[], total: number }} summary */
export function checkoutPage(summary) {
  const content = summary.lines.length
    ? `<table id="cart_info">
  <thead><tr><td>Description</td><td>Price</td><td>Quantity</td><td>Total</td></tr></thead>
  <tbody>
    ${summary.lines.map((line) => lineRow(line, false)).join('\n')}
    <tr class="checkout-total-row">
      <td colspan="3"><h4><b>Total Amount</b></h4></td>
      <td><p class="cart_total_price" id="checkout-total">${escapeHtml(formatRupees(summary.total))}</p></td>
    </tr>
  </tbody>
</table>
<p class="fixture-note">No payment details are collected by this synthetic fixture.</p>
<p><a href="#" id="place-order" class="btn btn-default check_out">Place Order</a></p>`
    : EMPTY_CART;
  return layout({
    title: 'Checkout',
    body: `<section id="checkout">
  <h2 class="heading">Review Your Order</h2>
  ${content}
  <div class="alert-danger" role="alert" hidden></div>
</section>`
  });
}

/** @param {{ id: string, total: number }} order */
export function orderPlacedPage(order) {
  return layout({
    title: 'Order Placed',
    body: `<section id="order-placed">
  <h2 data-qa="order-placed"><b>Order Placed!</b></h2>
  <p>Congratulations! Your order has been confirmed!</p>
  <p>Order reference: <span id="order-id">${escapeHtml(order.id)}</span></p>
  <p>Order total: <span id="order-total">${escapeHtml(formatRupees(order.total))}</span></p>
  <a href="/" class="btn" data-qa="continue-button">Continue</a>
</section>`
  });
}

export function homePage() {
  const featured = PRODUCTS.slice(0, 4)
    .map((product) => productCard(product, product.price))
    .join('\n');
  return layout({
    title: 'Home',
    body: `<h1>Local Fixture Shop</h1>
<p>A self-contained, synthetic shop used by the offline Playwright lane and the AI test verification demo.</p>
<div class="features_items"><h2 class="title text-center">Features Items</h2>${featured}</div>`
  });
}

/** @param {string} message */
export function notFoundPage(message) {
  return layout({ title: 'Not Found', body: `<h1>Page not found</h1><p>${escapeHtml(message)}</p>` });
}

export const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="140" height="32" viewBox="0 0 140 32"><rect width="140" height="32" fill="#fe980f"/><text x="8" y="21" font-family="Arial" font-size="14" fill="#fff">Local Fixture Shop</text></svg>`;
