// Request handler for the self-contained local shop fixture.
// Contract: fixtures/local-shop/CONTRACT.md. No dependencies beyond Node's stdlib.

import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  CATEGORIES,
  FIXTURE_VERSION,
  findProduct,
  listBrands,
  MAX_QUANTITY,
  MIN_QUANTITY,
  PRODUCTS,
  searchProducts,
  toApiProduct
} from './catalog.mjs';
import { priceCart, priceCheckout } from './pricing.mjs';
import * as views from './views.mjs';

const CART_COOKIE = 'shop_cart';
const MAX_BODY_BYTES = 16 * 1024;
const MAX_CARTS = 5000;
const SHOP_JS = readFileSync(fileURLToPath(new URL('./static/shop.js', import.meta.url)), 'utf8');

class HttpError extends Error {
  /** @param {number} status @param {string} message */
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {unknown} payload
 * @param {Record<string, string>} [headers]
 */
function sendJson(res, status, payload, headers = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {string} html
 */
function sendHtml(res, status, html) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(html);
}

/** @param {string | undefined} header */
function parseCookies(header) {
  /** @type {Record<string, string>} */
  const cookies = {};
  for (const part of (header ?? '').split(';')) {
    const index = part.indexOf('=');
    if (index > 0) {
      cookies[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
    }
  }
  return cookies;
}

/** @param {import('node:http').IncomingMessage} req */
async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw new HttpError(413, 'Request body is too large.');
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) {
    return {};
  }
  const contentType = String(req.headers['content-type'] ?? '');
  if (contentType.includes('application/json')) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new HttpError(400, 'Request body must be a JSON object.');
      }
      return parsed;
    } catch (error) {
      if (error instanceof HttpError) {
        throw error;
      }
      throw new HttpError(400, 'Request body is not valid JSON.');
    }
  }
  if (contentType.includes('application/x-www-form-urlencoded')) {
    return Object.fromEntries(new URLSearchParams(raw));
  }
  throw new HttpError(415, 'Unsupported content type. Use application/json or application/x-www-form-urlencoded.');
}

/**
 * @param {{ seededFault?: string | null }} [options]
 */
export function createShopApp({ seededFault = null } = {}) {
  /** @type {Map<string, Map<number, number>>} */
  const carts = new Map();
  /** @type {Map<string, { id: string, lines: ReturnType<typeof priceCheckout>['lines'], itemCount: number, total: number, currency: string, status: string }>} */
  const orders = new Map();
  let orderSequence = 0;

  /** @param {number} quantity */
  function isValidQuantity(quantity) {
    if (seededFault === 'cart-quantity-validation-missing') {
      return typeof quantity === 'number' && Number.isFinite(quantity) && quantity >= 0;
    }
    return Number.isInteger(quantity) && quantity >= MIN_QUANTITY && quantity <= MAX_QUANTITY;
  }

  /** @param {import('./catalog.mjs').CatalogProduct} product */
  function listingPrice(product) {
    return seededFault === 'catalog-price-drift-ui' && product.id === 3 ? product.price + 100 : product.price;
  }

  /** @param {string} term */
  function search(term) {
    return seededFault === 'search-ignores-term' ? [...PRODUCTS] : searchProducts(term);
  }

  /**
   * @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   */
  function cartFor(req, res) {
    const cookies = parseCookies(req.headers.cookie);
    let cartId = cookies[CART_COOKIE];
    if (!cartId || !carts.has(cartId)) {
      cartId = randomUUID();
      if (carts.size >= MAX_CARTS) {
        const oldest = carts.keys().next().value;
        if (oldest !== undefined) {
          carts.delete(oldest);
        }
      }
      carts.set(cartId, new Map());
      res.setHeader('Set-Cookie', `${CART_COOKIE}=${cartId}; Path=/; HttpOnly; SameSite=Lax`);
    }
    return /** @type {Map<number, number>} */ (carts.get(cartId));
  }

  /** @param {Map<number, number>} quantities */
  function cartPayload(quantities) {
    return priceCart(quantities);
  }

  /** @param {string} raw */
  function parseProductId(raw) {
    if (!/^\d+$/.test(raw)) {
      throw new HttpError(400, 'Product id must be a positive integer.');
    }
    return Number(raw);
  }

  /** @param {string[]} allowed */
  function methodNotAllowed(allowed) {
    const error = new HttpError(405, `Method not allowed. Allowed: ${allowed.join(', ')}.`);
    // @ts-ignore - extra header information for the response
    error.allow = allowed.join(', ');
    return error;
  }

  /**
   * Endpoints that mirror the public practice-site API: they always answer HTTP 200 and
   * carry the business status in the body's responseCode (that is the documented contract).
   * @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   * @param {string} pathname
   */
  async function handleMirroredApi(req, res, pathname) {
    const method = req.method ?? 'GET';
    if (pathname === '/api/productsList') {
      if (method === 'GET' || (method === 'POST' && seededFault === 'method-not-allowed-accepted')) {
        return sendJson(res, 200, { responseCode: 200, products: PRODUCTS.map(toApiProduct) });
      }
      return sendJson(res, 200, { responseCode: 405, message: 'This request method is not supported.' });
    }
    if (pathname === '/api/brandsList') {
      if (method === 'GET') {
        return sendJson(res, 200, { responseCode: 200, brands: listBrands() });
      }
      return sendJson(res, 200, { responseCode: 405, message: 'This request method is not supported.' });
    }
    if (pathname === '/api/searchProduct') {
      if (method !== 'POST') {
        return sendJson(res, 200, { responseCode: 405, message: 'This request method is not supported.' });
      }
      const body = await readBody(req);
      const term = typeof body.search_product === 'string' ? body.search_product.trim() : '';
      if (!term) {
        return sendJson(res, 200, {
          responseCode: 400,
          message: 'Bad request, search_product parameter is missing in POST request.'
        });
      }
      return sendJson(res, 200, { responseCode: 200, products: search(term).map(toApiProduct) });
    }
    return false;
  }

  /**
   * Fixture-native REST endpoints (real HTTP status codes; responseCode mirrors the status).
   * @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   * @param {string} pathname
   */
  async function handleNativeApi(req, res, pathname) {
    const method = req.method ?? 'GET';

    const productMatch = pathname.match(/^\/api\/products\/([^/]+)$/);
    if (productMatch) {
      if (method !== 'GET') throw methodNotAllowed(['GET']);
      const product = findProduct(parseProductId(decodeURIComponent(productMatch[1] ?? '')));
      if (!product) throw new HttpError(404, 'Product not found.');
      return sendJson(res, 200, { responseCode: 200, product: toApiProduct(product) });
    }

    if (pathname === '/api/cart') {
      const quantities = cartFor(req, res);
      if (method === 'GET') {
        return sendJson(res, 200, { responseCode: 200, cart: cartPayload(quantities) });
      }
      if (method === 'DELETE') {
        quantities.clear();
        return sendJson(res, 200, { responseCode: 200, cart: cartPayload(quantities) });
      }
      throw methodNotAllowed(['GET', 'DELETE']);
    }

    if (pathname === '/api/cart/items') {
      if (method !== 'POST') throw methodNotAllowed(['POST']);
      const body = await readBody(req);
      const productId = typeof body.productId === 'string' ? Number(body.productId) : body.productId;
      const quantity = typeof body.quantity === 'string' && body.quantity.trim() !== '' ? Number(body.quantity) : body.quantity;
      if (!Number.isInteger(productId) || productId <= 0) {
        throw new HttpError(400, 'productId must be a positive integer.');
      }
      if (!isValidQuantity(quantity)) {
        throw new HttpError(400, `quantity must be an integer between ${MIN_QUANTITY} and ${MAX_QUANTITY}.`);
      }
      const product = findProduct(productId);
      if (!product) throw new HttpError(404, 'Product not found.');
      const quantities = cartFor(req, res);
      const next = (quantities.get(productId) ?? 0) + quantity;
      if (!isValidQuantity(next)) {
        throw new HttpError(400, `A cart line cannot exceed ${MAX_QUANTITY} units.`);
      }
      quantities.set(productId, next);
      return sendJson(res, 201, { responseCode: 201, cart: cartPayload(quantities) });
    }

    const itemMatch = pathname.match(/^\/api\/cart\/items\/([^/]+)$/);
    if (itemMatch) {
      const productId = parseProductId(decodeURIComponent(itemMatch[1] ?? ''));
      const quantities = cartFor(req, res);
      if (method === 'PATCH') {
        const body = await readBody(req);
        if (!quantities.has(productId)) throw new HttpError(404, 'Product is not in the cart.');
        if (!isValidQuantity(body.quantity)) {
          throw new HttpError(400, `quantity must be an integer between ${MIN_QUANTITY} and ${MAX_QUANTITY}.`);
        }
        quantities.set(productId, body.quantity);
        return sendJson(res, 200, { responseCode: 200, cart: cartPayload(quantities) });
      }
      if (method === 'DELETE') {
        if (!quantities.has(productId)) throw new HttpError(404, 'Product is not in the cart.');
        if (seededFault !== 'remove-from-cart-noop') {
          quantities.delete(productId);
        }
        return sendJson(res, 200, { responseCode: 200, cart: cartPayload(quantities) });
      }
      throw methodNotAllowed(['PATCH', 'DELETE']);
    }

    if (pathname === '/api/checkout/summary') {
      if (method !== 'GET') throw methodNotAllowed(['GET']);
      const quantities = cartFor(req, res);
      if (quantities.size === 0) throw new HttpError(409, 'Cart is empty.');
      return sendJson(res, 200, { responseCode: 200, summary: priceCheckout(quantities, { seededFault }) });
    }

    if (pathname === '/api/orders') {
      if (method !== 'POST') throw methodNotAllowed(['POST']);
      const quantities = cartFor(req, res);
      if (quantities.size === 0) throw new HttpError(409, 'Cart is empty.');
      orderSequence += 1;
      const summary = priceCheckout(quantities, { seededFault });
      const order = { id: `ORD-${String(orderSequence).padStart(4, '0')}`, ...summary, status: 'confirmed' };
      orders.set(order.id, order);
      quantities.clear();
      return sendJson(res, 201, { responseCode: 201, order });
    }

    const orderMatch = pathname.match(/^\/api\/orders\/([^/]+)$/);
    if (orderMatch) {
      if (method !== 'GET') throw methodNotAllowed(['GET']);
      const order = orders.get(decodeURIComponent(orderMatch[1] ?? ''));
      if (!order) throw new HttpError(404, 'Order not found.');
      return sendJson(res, 200, { responseCode: 200, order });
    }

    throw new HttpError(404, `No API route for ${method} ${pathname}.`);
  }

  /**
   * @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   * @param {URL} url
   */
  function handlePage(req, res, url) {
    const { pathname } = url;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendHtml(res, 405, views.notFoundPage('Only GET is supported for pages.'));
    }
    if (pathname === '/') {
      return sendHtml(res, 200, views.homePage());
    }
    if (pathname === '/products') {
      const term = (url.searchParams.get('search') ?? '').trim();
      return sendHtml(
        res,
        200,
        views.productsPage({
          heading: term ? 'Searched Products' : 'All Products',
          products: term ? search(term) : PRODUCTS,
          searchTerm: term,
          priceFor: listingPrice
        })
      );
    }
    const detailMatch = pathname.match(/^\/product_details\/(\d+)$/);
    if (detailMatch) {
      const product = findProduct(Number(detailMatch[1]));
      if (!product) {
        return sendHtml(res, 404, views.notFoundPage('This product does not exist.'));
      }
      return sendHtml(res, 200, views.productDetailPage(product));
    }
    const brandMatch = pathname.match(/^\/brand_products\/([^/]+)$/);
    if (brandMatch) {
      const brand = decodeURIComponent(brandMatch[1] ?? '');
      const products = PRODUCTS.filter((product) => product.brand === brand);
      if (!products.length) {
        return sendHtml(res, 404, views.notFoundPage(`Unknown brand ${brand}.`));
      }
      return sendHtml(res, 200, views.productsPage({ heading: `Brand - ${brand} Products`, products, priceFor: listingPrice }));
    }
    const categoryMatch = pathname.match(/^\/category_products\/(\d+)$/);
    if (categoryMatch) {
      const category = CATEGORIES.find((entry) => entry.id === Number(categoryMatch[1]));
      if (!category) {
        return sendHtml(res, 404, views.notFoundPage('Unknown category.'));
      }
      const products = PRODUCTS.filter((product) => product.usertype === category.usertype && product.category === category.category);
      return sendHtml(
        res,
        200,
        views.productsPage({ heading: `${category.usertype} - ${category.category} Products`, products, priceFor: listingPrice })
      );
    }
    if (pathname === '/view_cart') {
      return sendHtml(res, 200, views.cartPage(priceCart(cartFor(req, res))));
    }
    if (pathname === '/checkout') {
      return sendHtml(res, 200, views.checkoutPage(priceCheckout(cartFor(req, res), { seededFault })));
    }
    const orderMatch = pathname.match(/^\/order_placed\/([^/]+)$/);
    if (orderMatch) {
      const order = orders.get(decodeURIComponent(orderMatch[1] ?? ''));
      if (!order) {
        return sendHtml(res, 404, views.notFoundPage('Unknown order.'));
      }
      return sendHtml(res, 200, views.orderPlacedPage(order));
    }
    return sendHtml(res, 404, views.notFoundPage(`No page at ${pathname}.`));
  }

  /**
   * @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   */
  return async function handle(req, res) {
    const url = new URL(req.url ?? '/', 'http://local-shop.invalid');
    const { pathname } = url;
    try {
      if (pathname === '/__fixture/health') {
        return sendJson(res, 200, { status: 'ok', fixture: FIXTURE_VERSION, seededFault });
      }
      if (pathname === '/static/shop.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(SHOP_JS);
      }
      if (pathname === '/static/logo.svg') {
        res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
        return res.end(views.LOGO_SVG);
      }
      if (pathname === '/favicon.ico') {
        res.writeHead(204);
        return res.end();
      }
      if (pathname.startsWith('/api/')) {
        const mirrored = await handleMirroredApi(req, res, pathname);
        if (mirrored !== false) {
          return mirrored;
        }
        return await handleNativeApi(req, res, pathname);
      }
      return handlePage(req, res, url);
    } catch (error) {
      if (error instanceof HttpError) {
        /** @type {Record<string, string>} */
        const headers = {};
        // @ts-ignore - attached by methodNotAllowed
        if (error.allow) headers.Allow = error.allow;
        return sendJson(res, error.status, { responseCode: error.status, message: error.message }, headers);
      }
      console.error('[local-shop] unexpected error', error);
      return sendJson(res, 500, { responseCode: 500, message: 'Internal fixture error.' });
    }
  };
}
