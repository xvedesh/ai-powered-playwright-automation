import type { ApiMessageResponse } from '@api/models/Cart';
import type { BrandsResponse, ProductsResponse } from '@api/models/Product';
import { test, expect } from '@fixtures/local-shop';

import { expectProductContract, matchesSearchTerm } from '../support/contracts';

test.describe('Local shop catalog API contract', () => {
  test('productsList returns the full synthetic catalog with a valid product contract', async ({ productsService }) => {
    const response = await test.step('Request the product list through ProductsService', async () => productsService.getAllProducts());

    await test.step('Verify response code, size, per-product contract and unique ids', async () => {
      expect(response.responseCode, 'productsList should report responseCode 200.').toBe(200);
      expect(response.products.length, 'The synthetic catalog has eight products.').toBe(8);
      response.products.forEach(expectProductContract);
      const ids = response.products.map((product) => product.id);
      expect(new Set(ids).size, 'Product ids should be unique.').toBe(ids.length);
    });
  });

  test('POST to productsList is rejected with responseCode 405', async ({ apiClient }) => {
    const response = await apiClient.send<ApiMessageResponse & Partial<ProductsResponse>>('POST', '/api/productsList');

    expect(response.status, 'The mirrored practice-site API answers HTTP 200 and carries the error in the body.').toBe(200);
    expect(response.body.responseCode, 'POST is not a supported method for productsList.').toBe(405);
    expect(response.body.message).toBe('This request method is not supported.');
    expect(response.body.products, 'A rejected request must not leak the product list.').toBeUndefined();
  });

  test('brandsList returns each brand once and rejects PUT with 405', async ({ productsService, apiClient }) => {
    const brands = await productsService.getAllBrands();
    const products = await productsService.getAllProducts();

    expect(brands.responseCode).toBe(200);
    const brandNames = brands.brands.map((entry) => entry.brand);
    expect(new Set(brandNames).size, 'Each brand should be listed exactly once.').toBe(brandNames.length);
    expect([...brandNames].sort(), 'brandsList should cover exactly the brands used by products.').toEqual(
      [...new Set(products.products.map((product) => product.brand))].sort()
    );

    const rejected = await apiClient.send<ApiMessageResponse & Partial<BrandsResponse>>('PUT', '/api/brandsList');
    expect(rejected.body.responseCode, 'PUT is not a supported method for brandsList.').toBe(405);
    expect(rejected.body.brands).toBeUndefined();
  });

  test('searchProduct returns only products matching the term', async ({ productsService }) => {
    for (const term of ['top', 'Dress', 'jeans']) {
      await test.step(`Search for "${term}"`, async () => {
        const response = await productsService.searchProducts(term);
        expect(response.responseCode).toBe(200);
        expect(response.products.length, `Searching "${term}" should find at least one product.`).toBeGreaterThan(0);
        const unrelated = response.products.filter((product) => !matchesSearchTerm(product, term));
        expect(unrelated.map((product) => product.name), `Every result for "${term}" should match it by name, category or usertype.`).toEqual([]);
        response.products.forEach(expectProductContract);
      });
    }

    await test.step('A term that matches nothing returns an empty list', async () => {
      const response = await productsService.searchProducts('no-such-product-xyz');
      expect(response.responseCode).toBe(200);
      expect(response.products).toEqual([]);
    });
  });

  test('searchProduct without search_product answers responseCode 400', async ({ apiClient }) => {
    const missing = await apiClient.send<ApiMessageResponse>('POST', '/api/searchProduct', { form: {} });
    expect(missing.body).toEqual({
      responseCode: 400,
      message: 'Bad request, search_product parameter is missing in POST request.'
    });

    const blank = await apiClient.send<ApiMessageResponse>('POST', '/api/searchProduct', { form: { search_product: '   ' } });
    expect(blank.body.responseCode, 'A blank search term is treated as missing.').toBe(400);

    const wrongMethod = await apiClient.send<ApiMessageResponse>('GET', '/api/searchProduct');
    expect(wrongMethod.body.responseCode, 'GET is not supported for searchProduct.').toBe(405);
  });

  test('product details endpoint returns 200 for a known id, 404 for unknown and 400 for a malformed id', async ({ apiClient, productsService }) => {
    const catalog = await productsService.getAllProducts();
    const first = catalog.products[0];
    expect(first, 'The catalog should not be empty.').toBeDefined();

    const known = await apiClient.send<{ responseCode: number; product: unknown }>('GET', `/api/products/${first!.id}`);
    expect(known.status).toBe(200);
    expect(known.body.product, 'Product details should match the productsList entry.').toEqual(first);

    const unknown = await apiClient.send<ApiMessageResponse>('GET', '/api/products/999');
    expect(unknown.status).toBe(404);
    expect(unknown.body).toEqual({ responseCode: 404, message: 'Product not found.' });

    const malformed = await apiClient.send<ApiMessageResponse>('GET', '/api/products/abc');
    expect(malformed.status).toBe(400);
    expect(malformed.body.responseCode).toBe(400);
  });

  test('unknown API routes and unsupported methods answer JSON errors', async ({ apiClient }) => {
    const unknown = await apiClient.send<ApiMessageResponse>('GET', '/api/does-not-exist');
    expect(unknown.status).toBe(404);
    expect(unknown.headers['content-type']).toContain('application/json');
    expect(unknown.body.responseCode).toBe(404);

    const wrongMethod = await apiClient.send<ApiMessageResponse>('PUT', '/api/cart');
    expect(wrongMethod.status).toBe(405);
    expect(wrongMethod.headers.allow, 'A 405 should advertise the allowed methods.').toBe('GET, DELETE');
  });
});
