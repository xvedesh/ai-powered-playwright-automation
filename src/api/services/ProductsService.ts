import { ApiClient } from '@api/core/ApiClient';
import type { BrandsResponse, ProductsResponse } from '@api/models/Product';

export class ProductsService {
  constructor(private readonly apiClient: ApiClient) {}

  async getAllProducts(): Promise<ProductsResponse> {
    return this.apiClient.get<ProductsResponse>('/api/productsList');
  }

  /** Documented practice-site API: POST /api/searchProduct with form field search_product. */
  async searchProducts(searchTerm: string): Promise<ProductsResponse> {
    return this.apiClient.post<ProductsResponse>('/api/searchProduct', {
      data: { search_product: searchTerm }
    });
  }

  /** Documented practice-site API: GET /api/brandsList. */
  async getAllBrands(): Promise<BrandsResponse> {
    return this.apiClient.get<BrandsResponse>('/api/brandsList');
  }
}
