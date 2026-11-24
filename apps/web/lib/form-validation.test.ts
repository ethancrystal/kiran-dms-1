import { describe, expect, it } from "vitest";
import { basketErrors, generalError, type OrderLine, orderErrors } from "./form-validation";

// Phase B acceptance: a client mistake is linked to the exact field that needs fixing; a database
// refusal is shown with the database's own words and no invented field.

const line = (over: Partial<OrderLine> = {}): OrderLine => ({
  key: "k1",
  skuId: "sku-1",
  qty: "2",
  price: "",
  ...over,
});

describe("orderErrors", () => {
  it("accepts a good line and leaves the price optional", () => {
    expect(orderErrors([line(), line({ key: "k2", skuId: "sku-2", price: "1500.50" })])).toEqual([]);
  });

  it("names every bad field so the summary can link to it", () => {
    const errors = orderErrors([line({ skuId: "", qty: "0", price: "1.234" })]);
    expect(errors.map((e) => e.field)).toEqual(["sku-k1", "qty-k1", "price-k1"]);
    expect(errors[0].message).toContain("Line 1");
    expect(errors[1].message).toContain("whole quantity");
    expect(errors[2].message).toContain("1500");
  });

  it("reports every bad line, not only the first", () => {
    const errors = orderErrors([line({ key: "a", skuId: "" }), line({ key: "b", qty: "10001" })]);
    expect(errors.map((e) => e.field)).toEqual(["sku-a", "qty-b"]);
  });
});

describe("basketErrors", () => {
  it("uses the basket input id and the product code", () => {
    const errors = basketErrors([{ skuId: "s1", qty: "1.5", code: "SR-100" }]);
    expect(errors).toHaveLength(1);
    expect(errors[0].field).toBe("basket-s1");
    expect(errors[0].message).toContain("SR-100");
  });

  it("accepts a whole quantity at the limit", () => {
    expect(basketErrors([{ skuId: "s1", qty: "10000", code: "SR-100" }])).toEqual([]);
  });
});

describe("generalError", () => {
  it("keeps the database message verbatim with no field to link", () => {
    const message = "app.office_create_order: the request changed; reload and try again.";
    expect(generalError(message)).toEqual({ field: null, message });
  });
});
