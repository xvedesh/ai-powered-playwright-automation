import { expect, type Locator, type Page } from '@playwright/test';

import { BasePage } from '@pages/BasePage';
import { parseRupees } from '@utils/money';

/** Order confirmation page of the local shop fixture (/order_placed/:id). */
export class OrderConfirmationPage extends BasePage {
  readonly heading: Locator;
  readonly confirmation: Locator;
  readonly orderId: Locator;
  readonly orderTotal: Locator;

  constructor(page: Page) {
    super(page);
    this.heading = page.getByRole('heading', { name: 'Order Placed!' });
    this.confirmation = page.getByText('Congratulations! Your order has been confirmed!');
    this.orderId = page.locator('#order-id');
    this.orderTotal = page.locator('#order-total');
  }

  async expectConfirmed(): Promise<void> {
    await this.expectPath(/^\/order_placed\/[^/]+$/);
    await expect(this.heading, 'The order confirmation heading should be visible after placing an order.').toBeVisible();
    await expect(this.confirmation, 'The order confirmation message should be visible after placing an order.').toBeVisible();
  }

  async getOrderId(): Promise<string> {
    return (await this.orderId.innerText()).trim();
  }

  async getOrderTotal(): Promise<number> {
    return parseRupees(await this.orderTotal.innerText());
  }
}
