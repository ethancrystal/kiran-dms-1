export type SalonOrderHistoryLine = {
  line_no: number;
  code: string;
  product_name: string;
  variant: string;
  qty: number;
  unit_price_paisa: number;
  line_total_paisa: number;
};

export type SalonOrderHistory = {
  order_id: string;
  created_at: string;
  status: string;
  lines: SalonOrderHistoryLine[];
};

export type CatalogueItem = {
  sku_id: string;
  code: string;
  product_name: string;
  variant: string;
  price_paisa: number;
  in_stock: boolean;
};

export type QuickReorderLine = {
  sku_id: string;
  code: string;
  product_name: string;
  variant: string;
  qty: number;
  unit_price_paisa: number;
  in_stock: boolean;
};

/**
 * Pure calculation helper to determine the salon's regular staples
 * from their most recent valid order and available catalogue SKUs.
 */
export function computeUsualOrderData(orders: SalonOrderHistory[], catalogue: CatalogueItem[]) {
  if (!orders || orders.length === 0) return null;

  const validOrders = orders
    .filter((o) => o.status !== "cancelled" && o.lines && o.lines.length > 0)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  if (validOrders.length === 0) return null;

  const recentOrder = validOrders[0];

  // Map lines to active catalogue items to verify SKU presence and in_stock status
  const lines: QuickReorderLine[] = [];
  let outOfStockCount = 0;

  for (const line of recentOrder.lines) {
    const catItem = catalogue.find(
      (c) => c.code.toLowerCase() === line.code.toLowerCase() || c.product_name === line.product_name,
    );

    if (!catItem) continue;

    if (!catItem.in_stock) {
      outOfStockCount++;
    }

    lines.push({
      sku_id: catItem.sku_id,
      code: catItem.code,
      product_name: catItem.product_name,
      variant: catItem.variant,
      qty: line.qty,
      unit_price_paisa: Number(catItem.price_paisa),
      in_stock: catItem.in_stock,
    });
  }

  const availableLines = lines.filter((l) => l.in_stock);
  const estimatedTotalPaisa = availableLines.reduce((sum, l) => sum + l.unit_price_paisa * l.qty, 0);

  return {
    orderId: recentOrder.order_id,
    orderDate: new Date(recentOrder.created_at).toLocaleDateString("en-PK", { dateStyle: "medium" }),
    lines,
    availableLines,
    outOfStockCount,
    estimatedTotalPaisa,
  };
}
