import { parseCsv } from "./core/csv.ts";

const COLUMNS = ["Product", "Group", "Brand", "Variant", "Size", "Unit", "SKU", "Rs."] as const;

export type ExistingCatalogue = {
  groups?: Array<{ id: string; name: string }>;
  products?: Array<{ id: string; groupId: string; brand: string; name: string }>;
  skus?: Array<{
    id: string;
    code: string;
    productId: string;
    variant: string;
    size: number;
    unit: string;
    pricePaisa: number;
  }>;
};

export type CataloguePreviewRow = {
  line: number;
  product: string;
  group: string;
  brand: string;
  variant: string;
  size: number;
  unit: string;
  sku: string;
  pricePaisa: number;
  quantity: "";
  action: "create" | "update";
  groupAction: "create" | "match";
  productAction: "create" | "match";
  existingSkuId: string | null;
};

export type CataloguePreview = {
  clean: boolean;
  rows: CataloguePreviewRow[];
  errors: string[];
  creates: number;
  updates: number;
};

const key = (value: string) => value.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("en");
const paisa = (value: string): number | null => {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!m) return null;
  const amount = BigInt(m[1] ?? "0") * 100n + BigInt((m[2] ?? "").padEnd(2, "0") || "0");
  return amount <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(amount) : null;
};

export function previewCatalogueCsv(text: string, existing: ExistingCatalogue = {}): CataloguePreview {
  let table: string[][];
  try {
    table = parseCsv(text);
  } catch (error) {
    return { clean: false, rows: [], errors: [(error as Error).message], creates: 0, updates: 0 };
  }
  const header = (table[0] ?? []).map((cell) => cell.trim());
  if (header.length !== COLUMNS.length || COLUMNS.some((column, i) => header[i] !== column)) {
    return {
      clean: false,
      rows: [],
      errors: [`CSV headings must be exactly: ${COLUMNS.join(", ")}`],
      creates: 0,
      updates: 0,
    };
  }

  const existingGroups = new Map((existing.groups ?? []).map((x) => [key(x.name), x]));
  const existingProducts = new Map((existing.products ?? []).map((x) => [`${x.groupId}|${key(x.brand)}|${key(x.name)}`, x]));
  const existingSkus = new Map((existing.skus ?? []).map((x) => [key(x.code), x]));
  const seen = new Set<string>();
  const rows: CataloguePreviewRow[] = [];
  const errors: string[] = [];

  for (const [index, raw] of table.slice(1).entries()) {
    if (raw.every((cell) => cell.trim() === "")) continue;
    if (raw.length !== COLUMNS.length) {
      errors.push(`Row ${index + 2} must have exactly ${COLUMNS.length} columns.`);
      continue;
    }
    const [product = "", group = "", brand = "", variant = "", sizeText = "", unit = "", sku = "", priceText = ""] = raw.map(
      (cell) => cell.trim(),
    );
    const line = index + 2;
    const size = Number(sizeText);
    const pricePaisa = paisa(priceText);
    const values = [product, group, brand, variant, unit, sku];
    if (values.some((value) => !value)) {
      errors.push(`Row ${line} is missing a required product, group, brand, variant, unit or SKU.`);
      continue;
    }
    if (!Number.isFinite(size) || size <= 0 || !/^[a-zA-Z]+$/.test(unit)) {
      errors.push(`Row ${line} needs a positive numeric size and a plain unit label.`);
      continue;
    }
    if (pricePaisa === null) {
      errors.push(`Row ${line} has an invalid Rs. price.`);
      continue;
    }
    const normalizedSku = key(sku);
    if (seen.has(normalizedSku)) {
      errors.push(`Row ${line} repeats an SKU in this file; remove the duplicate before previewing.`);
      continue;
    }
    seen.add(normalizedSku);

    const groupMatch = existingGroups.get(key(group));
    const groupIdentity = groupMatch?.id ?? `new:${key(group)}`;
    const productMatch = existingProducts.get(`${groupIdentity}|${key(brand)}|${key(product)}`);
    const skuMatch = existingSkus.get(normalizedSku);
    rows.push({
      line,
      product: product!,
      group: group!,
      brand: brand!,
      variant: variant!,
      size,
      unit: unit!,
      sku: sku!,
      pricePaisa,
      quantity: "",
      action: skuMatch ? "update" : "create",
      groupAction: groupMatch ? "match" : "create",
      productAction: productMatch ? "match" : "create",
      existingSkuId: skuMatch?.id ?? null,
    });
  }

  return {
    clean: rows.length > 0 && errors.length === 0,
    rows,
    errors,
    creates: rows.filter((row) => row.action === "create").length,
    updates: rows.filter((row) => row.action === "update").length,
  };
}
