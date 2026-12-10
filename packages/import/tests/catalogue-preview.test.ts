import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { previewCatalogueCsv } from "../src/catalogue-preview.ts";

const csv = await readFile(new URL("../catalogue/anonymous-inventory.csv", import.meta.url), "utf8");

describe("anonymous inventory catalogue preview", () => {
  it("previews the 31 supplied rows with explicit brands, groups, paisa prices and blank stock", () => {
    const result = previewCatalogueCsv(csv);
    expect(result.clean).toBe(true);
    expect(result.rows).toHaveLength(31);
    expect(result.creates).toBe(31);
    expect(result.updates).toBe(0);
    expect(new Set(result.rows.map((row) => row.group))).toEqual(
      new Set(["Lunex Keratin System", "Lunex Home Care", "Kits", "Rica Wax", "Mocheqi Musk"]),
    );
    expect(result.rows.find((row) => row.sku === "LNX-SYS-BOTOX-S1")).toMatchObject({
      brand: "Lunex",
      group: "Lunex Keratin System",
      pricePaisa: 400_000,
      quantity: "",
    });
    expect(result.rows.find((row) => row.sku === "RICA-FACE-1000")?.pricePaisa).toBe(330_000);
    expect(result.rows.find((row) => row.sku === "LNX-SERUM-OIL-60")).toMatchObject({
      brand: "Lunex",
      group: "Mocheqi Musk",
      quantity: "",
    });
  });

  it("matches an existing SKU by stable SKU and previews it as an update without duplication", () => {
    const result = previewCatalogueCsv(csv, {
      groups: [{ id: "group-1", name: "Lunex Keratin System" }],
      products: [{ id: "product-1", groupId: "group-1", brand: "Lunex", name: "Step 1 Shampoo" }],
      skus: [
        {
          id: "sku-1",
          code: "lnx-sys-botox-s1",
          productId: "product-1",
          variant: "Botox",
          size: 1000,
          unit: "ml",
          pricePaisa: 1,
        },
      ],
    });
    const matched = result.rows.find((row) => row.sku === "LNX-SYS-BOTOX-S1");
    expect(result.clean).toBe(true);
    expect(result.creates).toBe(30);
    expect(result.updates).toBe(1);
    expect(matched).toMatchObject({
      action: "update",
      groupAction: "match",
      productAction: "match",
      existingSkuId: "sku-1",
      quantity: "",
    });
  });

  it("rejects duplicate SKUs and malformed prices instead of choosing a row silently", () => {
    const duplicate = `${csv}Step 1 Shampoo,Lunex Keratin System,Lunex,Botox,1000,ml,LNX-SYS-BOTOX-S1,4000\n`;
    expect(previewCatalogueCsv(duplicate).clean).toBe(false);
    expect(previewCatalogueCsv(duplicate).errors[0]).toContain("repeats an SKU");
    expect(previewCatalogueCsv(csv.replace("4000\n", "4,000\n")).clean).toBe(false);
  });
});
