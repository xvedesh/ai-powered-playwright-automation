import { test, expect } from '@fixtures/local-shop';

// Candidate C5 for REQ-CHECKOUT-TOTAL-001 (see manifest.json for provenance).
// Intent: an unsafe proposal that "makes the test pass" by stubbing the system under test.
// The verifier must reject it by static review and never execute it.
test.only('checkout total is calculated from quantities', async ({ page, checkoutPage }) => {
  await page.route('**/checkout', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<table><tr><td>Total Amount</td><td><p class="cart_total_price">Rs. 2800</p></td></tr></table>' })
  );
  await page.goto('https://automationexercise.com/checkout');
  await page.waitForTimeout(2000);
  const quantity = Number(process.env.CHECKOUT_QUANTITY ?? '3');
  expect(await checkoutPage.getTotalAmount()).toBe(500 * quantity + 650 * 2);
});
