import { test, expect } from '@fixtures/local-shop';

import { matchesSearchTerm, priceOf } from '../support/contracts';

test.describe('Local shop API-to-UI consistency', () => {
  test('every API product is listed in the UI catalog with the same price', async ({ productsService, productsPage }) => {
    const apiProducts = await test.step('Read the catalog from the API', async () => (await productsService.getAllProducts()).products);

    const uiProducts = await test.step('Read the catalog cards rendered on /products', async () => {
      await productsPage.goto();
      await productsPage.waitForLoaded();
      await expect(productsPage.titleTextCenter).toBeVisible();
      return productsPage.getListedProducts();
    });

    await test.step('Compare id, name and price for every product', async () => {
      expect(uiProducts, 'The UI catalog should list exactly the API products with identical names and prices.').toEqual(
        apiProducts.map((product) => ({ id: product.id, name: product.name, price: priceOf(product) }))
      );
    });
  });

  test('UI search shows exactly the API search results', async ({ productsService, productsPage, page }) => {
    const term = 'top';
    const apiResults = (await productsService.searchProducts(term)).products;
    expect(apiResults.length, 'The API search should find products for the term.').toBeGreaterThan(0);
    expect(apiResults.every((product) => matchesSearchTerm(product, term)), 'Every API result should match the term.').toBe(true);

    await productsPage.goto();
    await productsPage.waitForLoaded();
    await productsPage.searchProduct(term);
    await productsPage.expectSearchedProductsVisible();
    await expect(page, 'The search should be reflected in the URL.').toHaveURL(/\/products\?search=top$/);

    const uiNames = await productsPage.getSearchResultNames();
    expect(uiNames, 'The UI should show the API search results, in the same order.').toEqual(apiResults.map((product) => product.name));
  });

  test('items added through the API appear in the UI cart with correct line totals', async ({ sessionCartService, cartPage }) => {
    const apiCart = await test.step('Add two products through the cart API in the browser session', async () => {
      await sessionCartService.addItem(2, 2);
      return sessionCartService.addItem(5, 3);
    });

    await test.step('Open the cart page and compare every line with the API cart', async () => {
      await cartPage.goto();
      await cartPage.expectDisplayed();
      const uiLines = await cartPage.getLines();
      expect(uiLines, 'The UI cart should show the API cart lines (price, quantity, line total).').toEqual(apiCart.lines);
    });
  });

  test('quantity chosen in the UI is what the cart API stores', async ({ productDetailPage, sessionCartService }) => {
    await productDetailPage.goto(4);
    await productDetailPage.expectProductDetailsVisible();
    const price = await productDetailPage.getPrice();

    await productDetailPage.setQuantity(4);
    await productDetailPage.addToCartAndConfirm();

    const cart = await sessionCartService.getCart();
    expect(cart.lines, 'The API cart should contain the UI-selected quantity.').toEqual([
      { productId: 4, name: await productDetailPage.getName(), unitPrice: price, quantity: 4, lineTotal: price * 4 }
    ]);
  });
});
