export type CartLine = {
  productId: number;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
};

export type Cart = {
  lines: CartLine[];
  itemCount: number;
  subtotal: number;
};

export type CheckoutSummary = {
  lines: CartLine[];
  itemCount: number;
  total: number;
  currency: string;
};

export type Order = CheckoutSummary & {
  id: string;
  status: string;
};

export type CartResponse = { responseCode: number; cart: Cart };
export type CheckoutSummaryResponse = { responseCode: number; summary: CheckoutSummary };
export type OrderResponse = { responseCode: number; order: Order };
export type ApiMessageResponse = { responseCode: number; message: string };
