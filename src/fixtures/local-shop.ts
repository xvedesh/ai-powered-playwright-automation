import { test as base, expect, type APIRequestContext, type APIResponse } from '@playwright/test';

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
 * credentials or model keys.
 *
 * Egress guard (an integrity check for tests that use these fixtures, not a sandbox):
 *   - the browser context aborts every request whose origin is not baseURL's;
 *   - the API contexts (`request`, and `page.request` / `context.request`) refuse any URL whose
 *     origin is not baseURL's — the dead proxy in the verify config does not cover other
 *     loopback ports, this does;
 *   - both refuse the harness-only `/__fixture/*` endpoints, so a test cannot ask the server
 *     which variant (normal or seeded regression) it is talking to;
 *   - every refused attempt is recorded and the test fails at teardown, so a green run proves
 *     the test stayed on the fixture's public surface.
 * Code that escapes the TypeScript-level rules (e.g. raw Node sockets) is not stopped by this;
 * untrusted generated code belongs in an isolated, credential-free, network-less environment.
 *
 * Page objects get interstitial recovery turned off (see BasePage): on the local fixture a
 * landing on "/" is a real bug, not an ad page.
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

type LocalShopOptions = {
  /** Guard self-tests only (set with test.use): record refused attempts without failing the test. */
  allowBlockedAttempts: boolean;
};

type EgressGuard = {
  allowedOrigin: string;
  /** Every refused attempt, `<channel> <url>`. */
  blocked: string[];
};

const HARNESS_ONLY_PATH = /^\/__fixture(\/|$)/;
const API_METHODS = ['fetch', 'get', 'post', 'put', 'patch', 'delete', 'head'] as const;
const guardedContexts = new WeakSet<APIRequestContext>();

function refusal(guard: EgressGuard, target: URL): string | null {
  if (target.origin !== guard.allowedOrigin) {
    return `origin ${target.origin} is not the fixture origin ${guard.allowedOrigin}`;
  }
  if (HARNESS_ONLY_PATH.test(target.pathname)) {
    return `${target.pathname} is a harness-only endpoint`;
  }
  return null;
}

/** Wrap the URL-taking methods of an API request context so they refuse other origins. */
function guardApiContext(context: APIRequestContext, guard: EgressGuard, channel: string): void {
  if (guardedContexts.has(context)) {
    return;
  }
  guardedContexts.add(context);
  for (const method of API_METHODS) {
    const original = (context[method] as (...args: unknown[]) => Promise<APIResponse>).bind(context);
    Object.defineProperty(context, method, {
      configurable: false,
      writable: false,
      value: async (urlOrRequest: string | { url(): string }, ...rest: unknown[]) => {
        const raw = typeof urlOrRequest === 'string' ? urlOrRequest : urlOrRequest.url();
        let target: URL;
        try {
          target = new URL(raw, `${guard.allowedOrigin}/`);
        } catch {
          guard.blocked.push(`${channel} ${raw}`);
          throw new Error(`Local shop egress guard: refused unparseable URL ${JSON.stringify(raw)}.`);
        }
        const reason = refusal(guard, target);
        if (reason) {
          guard.blocked.push(`${channel} ${target.href}`);
          throw new Error(`Local shop egress guard: refused ${method.toUpperCase()} ${target.href} (${reason}).`);
        }
        return original(urlOrRequest, ...rest);
      }
    });
  }
}

export const test = base.extend<LocalShopFixtures & LocalShopOptions & { egressGuard: EgressGuard }>({
  allowBlockedAttempts: [false, { option: true }],

  egressGuard: async ({ baseURL, allowBlockedAttempts }, use, testInfo) => {
    if (!baseURL) {
      throw new Error('The local shop lane requires use.baseURL to point at the fixture server.');
    }
    const guard: EgressGuard = { allowedOrigin: new URL(baseURL).origin, blocked: [] };
    await use(guard);
    if (guard.blocked.length > 0) {
      await testInfo.attach('blocked-requests.txt', { body: guard.blocked.join('\n'), contentType: 'text/plain' });
    }
    if (!allowBlockedAttempts) {
      expect(guard.blocked, `The local shop lane must only use the public surface of ${guard.allowedOrigin}.`).toEqual([]);
    }
  },

  context: async ({ context, egressGuard }, use) => {
    await context.route(
      (url) => refusal(egressGuard, url) !== null,
      async (route) => {
        egressGuard.blocked.push(`browser ${route.request().url()}`);
        await route.abort('blockedbyclient');
      }
    );
    // page.request is the context's request object, so this guards both.
    guardApiContext(context.request, egressGuard, 'page.request');
    await use(context);
  },

  request: async ({ request, egressGuard }, use) => {
    guardApiContext(request, egressGuard, 'request');
    await use(request);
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
    await use(new ProductsPage(page).disableNavigationRecovery());
  },

  productDetailPage: async ({ page }, use) => {
    await use(new ProductDetailPage(page).disableNavigationRecovery());
  },

  cartPage: async ({ page }, use) => {
    await use(new CartPage(page).disableNavigationRecovery());
  },

  checkoutPage: async ({ page }, use) => {
    await use(new CheckoutPage(page).disableNavigationRecovery());
  },

  orderConfirmationPage: async ({ page }, use) => {
    await use(new OrderConfirmationPage(page).disableNavigationRecovery());
  }
});

export { expect };
