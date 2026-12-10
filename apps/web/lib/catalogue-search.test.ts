import { searchCatalogue } from "@kiran/shared";
import { describe, expect, it } from "vitest";

const products = [
  {
    brand_label: "Lunex",
    product_name: "Step 1 Shampoo",
    group_name: "Lunex Keratin System",
    code: "LNX-SYS-BOTOX-S1",
    variant: "Botox",
    size_value: 1000,
    unit: "ml",
  },
  {
    brand_label: "Rica",
    product_name: "Rica Wax",
    group_name: "Rica Wax",
    code: "RICA-WAX-800",
    variant: "Standard",
    size_value: 800,
    unit: "ml",
  },
];

describe("shared catalogue search", () => {
  it("matches product, brand, group, SKU, variant, numeric size and unit", () => {
    for (const query of ["shampoo", "lunex", "keratin system", "LNX-SYS-BOTOX-S1", "botox", "1000"]) {
      expect(searchCatalogue(products, query)).toEqual([products[0]]);
    }
    expect(searchCatalogue(products, "ml")).toEqual(products);
    expect(searchCatalogue(products, "rica 800 ml")).toEqual([products[1]]);
  });

  it("returns all items for a blank query and no items for an unmatched query", () => {
    expect(searchCatalogue(products, "  ")).toBe(products);
    expect(searchCatalogue(products, "not a product")).toEqual([]);
  });
});
