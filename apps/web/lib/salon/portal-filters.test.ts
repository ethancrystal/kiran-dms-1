import { describe, expect, it } from "vitest";
import {
  filterCatalogueItems,
  filterOrderHistory,
  karachiDateKey,
  orderHistorySummary,
  type SearchableCatalogueItem,
  type SearchableOrder,
} from "./portal-filters";

const CATALOGUE: SearchableCatalogueItem[] = [
  {
    sku_id: "sku-1",
    brand_label: "Kiran Hair Care",
    product_name: "Clarifying Shampoo",
    code: "KHC-CS-500",
    variant: "500ml",
    in_stock: true,
    is_low_stock: false,
  },
  {
    sku_id: "sku-2",
    brand_label: "Kiran Hair Care",
    product_name: "Keratin Repair Mask",
    code: "KHC-KM-250",
    variant: "250ml",
    in_stock: true,
    is_low_stock: true,
  },
  {
    sku_id: "sku-3",
    brand_label: "Kiran Hair Care",
    product_name: "Argan Gloss Serum",
    code: "KHC-AS-100",
    variant: "100ml",
    in_stock: false,
    is_low_stock: false,
  },
];

const ORDERS: SearchableOrder[] = [
  {
    order_id: "11111111-aaaa-bbbb-cccc-000000000001",
    // 2026-11-30 22:00 UTC -> 2026-12-01 03:00 PKT (Asia/Karachi)
    created_at: "2026-11-30T22:00:00.000Z",
    status: "delivered",
    plan: "cash",
    subtotal_paisa: 240_000,
    discount_paisa: 0,
    total_paisa: 240_000,
    from_request: true,
    waiting_on: null,
    lines: [
      {
        line_no: 1,
        code: "KHC-CS-500",
        product_name: "Clarifying Shampoo",
        variant: "500ml",
        qty: 2,
        unit_price_paisa: 120_000,
        line_total_paisa: 240_000,
      },
    ],
  },
  {
    order_id: "22222222-aaaa-bbbb-cccc-000000000002",
    // 2026-12-05 10:00 UTC -> 2026-12-05 15:00 PKT
    created_at: "2026-12-05T10:00:00.000Z",
    status: "confirmed",
    plan: "net_15",
    subtotal_paisa: 480_000,
    discount_paisa: 20_000,
    total_paisa: 460_000,
    from_request: false,
    waiting_on: null,
    lines: [
      {
        line_no: 1,
        code: "KHC-KM-250",
        product_name: "Keratin Repair Mask",
        variant: "250ml",
        qty: 2,
        unit_price_paisa: 240_000,
        line_total_paisa: 480_000,
      },
    ],
  },
  {
    order_id: "33333333-aaaa-bbbb-cccc-000000000003",
    // 2026-12-06 14:00 UTC -> 2026-12-06 19:00 PKT
    created_at: "2026-12-06T14:00:00.000Z",
    status: "cancelled",
    plan: "cash",
    subtotal_paisa: 180_000,
    discount_paisa: 0,
    total_paisa: 180_000,
    from_request: true,
    waiting_on: null,
    lines: [
      {
        line_no: 1,
        code: "KHC-AS-100",
        product_name: "Argan Gloss Serum",
        variant: "100ml",
        qty: 1,
        unit_price_paisa: 180_000,
        line_total_paisa: 180_000,
      },
    ],
  },
];

describe("karachiDateKey", () => {
  it("converts UTC timestamps to Asia/Karachi calendar dates across midnight boundary", () => {
    expect(karachiDateKey("2026-11-30T22:00:00.000Z")).toBe("2026-12-01");
    expect(karachiDateKey("2026-12-06T18:59:59.000Z")).toBe("2026-12-06");
    expect(karachiDateKey("2026-12-06T19:00:00.000Z")).toBe("2026-12-07");
    expect(karachiDateKey("not-a-date")).toBeNull();
  });
});

describe("filterCatalogueItems", () => {
  it("filters by product code case-insensitively", () => {
    const result = filterCatalogueItems(CATALOGUE, "khc-km-250", "all");
    expect(result.map((i) => i.code)).toEqual(["KHC-KM-250"]);
  });

  it("filters by multi-word product name and brand", () => {
    const result = filterCatalogueItems(CATALOGUE, "Kiran Shampoo", "all");
    expect(result.map((i) => i.code)).toEqual(["KHC-CS-500"]);
  });

  it("combines search query with low-stock filter", () => {
    expect(filterCatalogueItems(CATALOGUE, "Kiran", "low_stock").map((i) => i.code)).toEqual(["KHC-KM-250"]);
    expect(filterCatalogueItems(CATALOGUE, "Shampoo", "low_stock")).toEqual([]);
  });
});

describe("filterOrderHistory", () => {
  it("sorts orders newest-first by default", () => {
    const result = filterOrderHistory(ORDERS, { query: "", fromDate: "", toDate: "" });
    expect(result.map((o) => o.order_id)).toEqual([
      "33333333-aaaa-bbbb-cccc-000000000003",
      "22222222-aaaa-bbbb-cccc-000000000002",
      "11111111-aaaa-bbbb-cccc-000000000001",
    ]);
  });

  it("filters inclusively by Karachi calendar date range", () => {
    // Order 1 is 2026-11-30T22:00Z which is 2026-12-01 PKT
    const dec1Only = filterOrderHistory(ORDERS, { query: "", fromDate: "2026-12-01", toDate: "2026-12-01" });
    expect(dec1Only.map((o) => o.order_id)).toEqual(["11111111-aaaa-bbbb-cccc-000000000001"]);

    const range = filterOrderHistory(ORDERS, { query: "", fromDate: "2026-12-01", toDate: "2026-12-05" });
    expect(range.map((o) => o.order_id)).toEqual([
      "22222222-aaaa-bbbb-cccc-000000000002",
      "11111111-aaaa-bbbb-cccc-000000000001",
    ]);
  });

  it("returns empty list when fromDate is after toDate", () => {
    expect(filterOrderHistory(ORDERS, { query: "", fromDate: "2026-12-06", toDate: "2026-12-01" })).toEqual([]);
  });

  it("matches order short ID, product code, product name, and status", () => {
    expect(filterOrderHistory(ORDERS, { query: "#22222222", fromDate: "", toDate: "" })).toHaveLength(1);
    expect(filterOrderHistory(ORDERS, { query: "KHC-CS-500", fromDate: "", toDate: "" }).map((o) => o.order_id)).toEqual([
      "11111111-aaaa-bbbb-cccc-000000000001",
    ]);
    expect(filterOrderHistory(ORDERS, { query: "in progress", fromDate: "", toDate: "" }).map((o) => o.order_id)).toEqual([
      "22222222-aaaa-bbbb-cccc-000000000002",
    ]);
    expect(filterOrderHistory(ORDERS, { query: "argan", fromDate: "", toDate: "" }).map((o) => o.order_id)).toEqual([
      "33333333-aaaa-bbbb-cccc-000000000003",
    ]);
  });
});

describe("orderHistorySummary", () => {
  it("sums non-cancelled order totals in integer paisa", () => {
    expect(orderHistorySummary(ORDERS)).toEqual({
      count: 3,
      totalPaisa: 700_000,
    });
  });
});