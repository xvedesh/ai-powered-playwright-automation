import { test, expect } from '@fixtures/local-shop';

import { priceOf } from '../support/contracts';

test.describe('Local shop catalog UI', () => {
  test('product detail page shows the API name, price and brand', async ({ productsService, productsPage, productDetailPage }) => {
    const apiProduct = (await productsService.getAllProducts()).products[0]!;

    await productsPage.goto();
    await productsPage.waitForLoaded();
    await productsPage.openFirstProductDetails();
    await productDetailPage.expectProductDetailsVisible();

    expect(await productDetailPage.getName()).toBe(apiProduct.name);
    expect(await productDetailPage.getPrice()).toBe(priceOf(apiProduct));
    expect(await productDetailPage.getBrand()).toBe(apiProduct.brand);
    await expect(productDetailPage.productCategory).toHaveText(
      `Category: ${apiProduct.category.usertype.usertype} > ${apiProduct.category.category}`
    );
  });

  test('brand filter lists only products of that brand', async ({ productsService, productsPage, page }) => {
    const catalog = (await productsService.getAllProducts()).products;
    const brand = 'Cedar';
    const expectedNames = catalog.filter((product) => product.brand === brand).map((product) => product.name);
    expect(expectedNames.length, 'The synthetic catalog should have products for the chosen brand.').toBeGreaterThan(1);

    await productsPage.goto();
    await productsPage.expectBrandsVisible();
    await page.getByRole('link', { name: new RegExp(`\\(${expectedNames.length}\\)\\s*${brand}`) }).click();

    await expect(page).toHaveURL(new RegExp(`/brand_products/${brand}$`));
    await expect(page.getByRole('heading', { name: `Brand - ${brand} Products` })).toBeVisible();
    const listed = (await productsPage.getListedProducts()).map((product) => product.name);
    expect(listed, `The ${brand} page should list exactly the ${brand} products.`).toEqual(expectedNames);
  });

  test('unknown product page answers 404', async ({ page }) => {
    const response = await page.goto('/product_details/999');
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  });
});
