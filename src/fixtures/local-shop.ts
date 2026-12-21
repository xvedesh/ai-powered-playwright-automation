import { test as base, expect } from '@playwright/test';

import { ApiClient } from '@api/core/ApiClient';
import { CartService } from '@api/services/CartService';
import { ProductsService } from '@api/services/ProductsService';
import { CartPage } from '@pages/CartPage';
import { CheckoutPage } from '@pages/CheckoutPage';
import { OrderConfirmationPage } from '@pages/OrderConfirmationPage';
import { ProductDetailPage } from '@pages/ProductDetailPage';
import { ProductsPage } from '@pages/ProductsPage';

/**
 * Fixtures for the self-contained local shop lane (playwright.local.config.ts) and for
 * candidate tests run by the AI test verifier (playwright.verify.config.ts).
 *
 * Deliberately does NOT import @config/env (dotenv): nothing in this lane reads .env,
 * credentials or model keys. The browser context aborts any request that leaves the
 * fixture origin and the test fails if one was attempted, so a green run proves the
 * lane stayed offline.
 */
type LocalShopFixtures = {
  /** API client bound to its own cookie jar (independent cart). */
  apiClient: ApiClient;
  productsService: ProductsService;
  cartService: CartService;
  /** Cart API sharing the browser page's cookies, for API-to-UI checks. */
  sessionCartService: CartService;
  productsPage: ProductsPage;
  productDetailPage: ProductDetailPage;
  cartPage: CartPage;
  checkoutPage: CheckoutPage;
  orderConfirmationPage: OrderConfirmationPage;
};

export const test = base.extend<LocalShopFixtures>({
  context: async ({ context, baseURL }, use, testInfo) => {
    if (!baseURL) {
      throw new Error('The local shop lane requires use.baseURL to point at the fixture server.');
    }
    const allowedOrigin = new URL(baseURL).origin;
    const blocked: string[] = [];
    await context.route(
      (url) => url.origin !== allowedOrigin,
      async (route) => {
        blocked.push(route.request().url());
        await route.abort('blockedbyclient');
      }
    );
    await use(context);
    if (blocked.length > 0) {
      await testInfo.attach('blocked-external-requests.txt', { body: blocked.join('\n'), contentType: 'text/plain' });
    }
    expect(blocked, `The local shop lane must not contact any origin other than ${allowedOrigin}.`).toEqual([]);
  },

  apiClient: async ({ request }, use) => {
    await use(new ApiClient(request));
  },

  productsService: async ({ apiClient }, use) => {
    await use(new ProductsService(apiClient));
  },

  cartService: async ({ apiClient }, use) => {
    await use(new CartService(apiClient));
  },

  sessionCartService: async ({ page }, use) => {
    await use(new CartService(new ApiClient(page.request)));
  },

  productsPage: async ({ page }, use) => {
    await use(new ProductsPage(page));
  },

  productDetailPage: async ({ page }, use) => {
    await use(new ProductDetailPage(page));
  },

  cartPage: async ({ page }, use) => {
    await use(new CartPage(page));
  },

  checkoutPage: async ({ page }, use) => {
    await use(new CheckoutPage(page));
  },

  orderConfirmationPage: async ({ page }, use) => {
    await use(new OrderConfirmationPage(page));
  }
});

export { expect };
