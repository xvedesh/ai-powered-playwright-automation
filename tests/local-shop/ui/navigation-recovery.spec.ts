import { test, expect } from '@fixtures/local-shop';
import { ProductDetailPage } from '@pages/ProductDetailPage';

// BasePage "interstitial recovery" navigates from "/" to a fixed page. On the live practice site
// that skips ad interstitials; on the local fixture it would hide a wrong-page bug, so the
// local-shop fixtures turn it off. These tests pin both behaviours.
test.describe('Navigation recovery', () => {
  test('is off in the local lane: landing on the wrong page fails', async ({ page, productDetailPage }) => {
    await page.goto('/');
    await expect(productDetailPage.expectProductDetailsVisible()).rejects.toThrow(/product_details/);
    expect(new URL(page.url()).pathname, 'No recovery navigation may happen in the local lane.').toBe('/');
    expect(test.info().annotations.filter((annotation) => annotation.type === 'navigation-recovery')).toEqual([]);
  });

  test('when enabled (live lane), it masks the wrong page and leaves an annotation', async ({ page }) => {
    const liveStylePage = new ProductDetailPage(page);
    await page.goto('/');
    await liveStylePage.expectProductDetailsVisible();
    expect(new URL(page.url()).pathname, 'Recovery sends "/" to the fixed recovery path.').toBe('/product_details/1');
    const annotations = test.info().annotations.filter((annotation) => annotation.type === 'navigation-recovery');
    expect(annotations).toHaveLength(1);
    expect(annotations[0]?.description).toContain('landed on /; navigated to /product_details/1');
  });
});
