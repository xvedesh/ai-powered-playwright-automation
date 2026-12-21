import type { Locator } from '@playwright/test';

import { parseRupees } from '@utils/money';

export type DisplayedLine = {
  productId: number;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
};

/**
 * Read cart/checkout line rows (tr#product-<id>) into numbers. Shared by CartPage and
 * CheckoutPage because both tables use the same row markup on the practice site and on
 * the local shop fixture.
 */
export async function readLineRows(rows: Locator): Promise<DisplayedLine[]> {
  const lines: DisplayedLine[] = [];
  for (const row of await rows.all()) {
    const id = (await row.getAttribute('id')) ?? '';
    const quantityText = (await row.locator('.cart_quantity button').innerText()).trim();
    const quantity = Number(quantityText);
    if (!Number.isInteger(quantity)) {
      throw new Error(`Cannot parse the quantity "${quantityText}" of cart row ${id}.`);
    }
    lines.push({
      productId: Number(id.replace('product-', '')),
      name: (await row.locator('.cart_description a').first().innerText()).trim(),
      unitPrice: parseRupees(await row.locator('.cart_price p').innerText()),
      quantity,
      lineTotal: parseRupees(await row.locator('.cart_total_price').innerText())
    });
  }
  return lines;
}
