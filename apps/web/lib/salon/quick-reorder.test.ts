import { describe, expect, it } from "vitest";
import { type CatalogueItem, computeUsualOrderData, type SalonOrderHistory } from "./quick-reorder";

describe("computeUsualOrderData", () => {
  const catalogue: CatalogueItem[] = [
    {
      sku_id: "sku-shampoo-1",
      code: "SH-01",
      product_name: "Clarifying Shampoo 500ml",
      variant: "500ml",
      price_paisa: 120000, // Rs. 1,200
      in_stock: true,
    },
    {
      sku_id: "sku-cond-1",
      code: "CO-01",
      product_name: "Keratin Conditioner 500ml",
      variant: "500ml",
      price_paisa: 150000, // Rs. 1,500
      in_stock: true,
    },
    {
      sku_id: "sku-serum-1",
      code: "SR-01",
      product_name: "Argan Oil Serum 100ml",
      variant: "100ml",
      price_paisa: 250000, // Rs. 2,500
      in_stock: false, // Out of stock!
    },
  ];

  it("returns null when orders array is empty or null", () => {
    expect(computeUsualOrderData([], catalogue)).toBeNull();
    expect(computeUsualOrderData(null as unknown as SalonOrderHistory[], catalogue)).toBeNull();
  });

  it("returns null when all past orders are cancelled", () => {
    const cancelledOrders: SalonOrderHistory[] = [
      {
        order_id: "ord-c-1",
        created_at: "2026-11-20T10:00:00.000Z",
        status: "cancelled",
        lines: [
          {
            line_no: 1,
            code: "SH-01",
            product_name: "Clarifying Shampoo 500ml",
            variant: "500ml",
            qty: 2,
            unit_price_paisa: 120000,
            line_total_paisa: 240000,
          },
        ],
      },
    ];

    expect(computeUsualOrderData(cancelledOrders, catalogue)).toBeNull();
  });

  it("selects the most recent non-cancelled order and calculates integer paisa totals", () => {
    const orders: SalonOrderHistory[] = [
      {
        order_id: "ord-old",
        created_at: "2026-11-10T10:00:00.000Z",
        status: "delivered",
        lines: [
          {
            line_no: 1,
            code: "CO-01",
            product_name: "Keratin Conditioner 500ml",
            variant: "500ml",
            qty: 5,
            unit_price_paisa: 150000,
            line_total_paisa: 750000,
          },
        ],
      },
      {
        order_id: "ord-recent",
        created_at: "2026-11-25T14:30:00.000Z",
        status: "confirmed",
        lines: [
          {
            line_no: 1,
            code: "SH-01",
            product_name: "Clarifying Shampoo 500ml",
            variant: "500ml",
            qty: 3,
            unit_price_paisa: 120000,
            line_total_paisa: 360000,
          },
          {
            line_no: 2,
            code: "CO-01",
            product_name: "Keratin Conditioner 500ml",
            variant: "500ml",
            qty: 2,
            unit_price_paisa: 150000,
            line_total_paisa: 300000,
          },
        ],
      },
      {
        order_id: "ord-latest-cancelled",
        created_at: "2026-11-28T09:00:00.000Z",
        status: "cancelled",
        lines: [
          {
            line_no: 1,
            code: "SR-01",
            product_name: "Argan Oil Serum 100ml",
            variant: "100ml",
            qty: 1,
            unit_price_paisa: 250000,
            line_total_paisa: 250000,
          },
        ],
      },
    ];

    const result = computeUsualOrderData(orders, catalogue);
    expect(result).not.toBeNull();
    expect(result?.orderId).toBe("ord-recent");
    expect(result?.lines).toHaveLength(2);
    expect(result?.outOfStockCount).toBe(0);
    // (3 * 120,000) + (2 * 150,000) = 360,000 + 300,000 = 660,000 paisa (Rs. 6,600)
    expect(result?.estimatedTotalPaisa).toBe(660000);
  });

  it("correctly identifies out of stock SKUs and excludes them from estimated total", () => {
    const orders: SalonOrderHistory[] = [
      {
        order_id: "ord-mixed",
        created_at: "2026-11-26T12:00:00.000Z",
        status: "delivered",
        lines: [
          {
            line_no: 1,
            code: "SH-01",
            product_name: "Clarifying Shampoo 500ml",
            variant: "500ml",
            qty: 1,
            unit_price_paisa: 120000,
            line_total_paisa: 120000,
          },
          {
            line_no: 2,
            code: "SR-01", // Out of stock in catalogue
            product_name: "Argan Oil Serum 100ml",
            variant: "100ml",
            qty: 2,
            unit_price_paisa: 250000,
            line_total_paisa: 500000,
          },
        ],
      },
    ];

    const result = computeUsualOrderData(orders, catalogue);
    expect(result).not.toBeNull();
    expect(result?.lines).toHaveLength(2);
    expect(result?.availableLines).toHaveLength(1);
    expect(result?.outOfStockCount).toBe(1);
    // Only Shampoo 1 * 120,000 = 120,000 paisa
    expect(result?.estimatedTotalPaisa).toBe(120000);
  });

  it("skips items that no longer exist in the active catalogue", () => {
    const orders: SalonOrderHistory[] = [
      {
        order_id: "ord-deleted-sku",
        created_at: "2026-11-26T12:00:00.000Z",
        status: "delivered",
        lines: [
          {
            line_no: 1,
            code: "OBSOLETE-99",
            product_name: "Discontinued Dye",
            variant: "100g",
            qty: 4,
            unit_price_paisa: 50000,
            line_total_paisa: 200000,
          },
        ],
      },
    ];

    const result = computeUsualOrderData(orders, catalogue);
    expect(result).not.toBeNull();
    expect(result?.lines).toHaveLength(0);
    expect(result?.availableLines).toHaveLength(0);
    expect(result?.estimatedTotalPaisa).toBe(0);
  });

  it("does not match catalogue items by product_name when SKU code differs", () => {
    const orders: SalonOrderHistory[] = [
      {
        order_id: "ord-diff-code",
        created_at: "2026-11-27T10:00:00.000Z",
        status: "delivered",
        lines: [
          {
            line_no: 1,
            code: "SH-OLD",
            product_name: "Clarifying Shampoo 500ml",
            variant: "500ml",
            qty: 2,
            unit_price_paisa: 120000,
            line_total_paisa: 240000,
          },
        ],
      },
    ];

    const result = computeUsualOrderData(orders, catalogue);
    expect(result).not.toBeNull();
    expect(result?.lines).toHaveLength(0);
    expect(result?.estimatedTotalPaisa).toBe(0);
  });
});
