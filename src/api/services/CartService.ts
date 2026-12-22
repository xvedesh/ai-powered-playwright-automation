import { expect } from '@playwright/test';

import { ApiClient, type RawApiResponse } from '@api/core/ApiClient';
import type { Cart, CartResponse, CheckoutSummary, CheckoutSummaryResponse, Order, OrderResponse } from '@api/models/Cart';

/**
 * Cart / checkout / order API of the self-contained local shop fixture
 * (fixtures/local-shop/CONTRACT.md). The cart is bound to the shop_cart cookie of the
 * APIRequestContext, so a service built from page.request shares the browser session.
 */
export class CartService {
  constructor(private readonly apiClient: ApiClient) {}

  get client(): ApiClient {
    return this.apiClient;
  }

  async getCart(): Promise<Cart> {
    return (await this.expectStatus<CartResponse>(this.apiClient.send('GET', '/api/cart'), 200, 'GET /api/cart')).cart;
  }

  async addItem(productId: number, quantity: number): Promise<Cart> {
    return (
      await this.expectStatus<CartResponse>(
        this.apiClient.send('POST', '/api/cart/items', { json: { productId, quantity } }),
        201,
        `POST /api/cart/items (productId=${productId}, quantity=${quantity})`
      )
    ).cart;
  }

  async updateQuantity(productId: number, quantity: number): Promise<Cart> {
    return (
      await this.expectStatus<CartResponse>(
        this.apiClient.send('PATCH', `/api/cart/items/${productId}`, { json: { quantity } }),
        200,
        `PATCH /api/cart/items/${productId}`
      )
    ).cart;
  }

  async removeItem(productId: number): Promise<Cart> {
    return (
      await this.expectStatus<CartResponse>(this.apiClient.send('DELETE', `/api/cart/items/${productId}`), 200, `DELETE /api/cart/items/${productId}`)
    ).cart;
  }

  async clear(): Promise<Cart> {
    return (await this.expectStatus<CartResponse>(this.apiClient.send('DELETE', '/api/cart'), 200, 'DELETE /api/cart')).cart;
  }

  async getCheckoutSummary(): Promise<CheckoutSummary> {
    return (
      await this.expectStatus<CheckoutSummaryResponse>(this.apiClient.send('GET', '/api/checkout/summary'), 200, 'GET /api/checkout/summary')
    ).summary;
  }

  async placeOrder(): Promise<Order> {
    return (await this.expectStatus<OrderResponse>(this.apiClient.send('POST', '/api/orders'), 201, 'POST /api/orders')).order;
  }

  async getOrder(orderId: string): Promise<Order> {
    return (await this.expectStatus<OrderResponse>(this.apiClient.send('GET', `/api/orders/${encodeURIComponent(orderId)}`), 200, 'GET /api/orders/:id')).order;
  }

  private async expectStatus<TBody>(pending: Promise<RawApiResponse>, status: number, label: string): Promise<TBody> {
    const response = await pending;
    expect(response.status, `${label} should answer HTTP ${status}. Body: ${JSON.stringify(response.body)}`).toBe(status);
    return response.body as TBody;
  }
}
