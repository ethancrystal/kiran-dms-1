/**
 * Centralized Inventory Availability Check (INV-12 / SEC-14 compliant).
 *
 * Enforces live stock validation across Salon Client Shop and Sales Rep Order Notes:
 * 1. If stock is < 1, marks as "Not Available" and blocks adding.
 * 2. If requested quantity exceeds available stock, blocks addition without leaking exact unit numbers.
 * 3. Never displays or leaks raw warehouse unit counts, internal bins, or supplier costs
 *    to salon clients or field sales reps.
 */

export interface ProductStockStatus {
  id?: string;
  sku_id?: string;
  name?: string;
  product_name?: string;
  code?: string;
  in_stock?: boolean | null;
  is_low_stock?: boolean | null;
  available_units?: number | bigint | null;
  [key: string]: unknown;
}

export interface AvailabilityResult {
  available: boolean;
  statusLabel: "In stock" | "Low stock" | "Not Available";
  error?: string;
}

/**
 * Checks if a product can be added or ordered at the requested quantity.
 * Keeps error messages qualitative so exact inventory numbers are never exposed.
 */
export function checkProductAvailability(product: ProductStockStatus | null | undefined, requestedQty = 1): AvailabilityResult {
  if (!product) {
    return {
      available: false,
      statusLabel: "Not Available",
      error: "Product is not available.",
    };
  }

  // Stock is unavailable if explicitly in_stock === false, or if available_units is 0
  const isZeroUnits =
    product.available_units !== undefined && product.available_units !== null && Number(product.available_units) <= 0;

  if (product.in_stock === false || isZeroUnits) {
    return {
      available: false,
      statusLabel: "Not Available",
      error: "Not Available",
    };
  }

  const qty = Number(requestedQty);
  if (!Number.isInteger(qty) || qty < 1) {
    return {
      available: false,
      statusLabel: "Not Available",
      error: "Please enter a valid quantity.",
    };
  }

  // If available_units is present, check limit without exposing the number
  if (product.available_units !== undefined && product.available_units !== null && qty > Number(product.available_units)) {
    return {
      available: false,
      statusLabel: "Low stock",
      error: "Requested quantity is not available.",
    };
  }

  return {
    available: true,
    statusLabel: product.is_low_stock ? "Low stock" : "In stock",
  };
}

/**
 * Validates a batch of selected items/lines against the catalogue availability.
 * Re-run before submitting order notes or salon requests.
 */
export function validateOrderLinesAvailability<T extends { skuId?: string; sku_id?: string; qty?: string | number }>(
  lines: T[],
  catalogLookup: Map<string, ProductStockStatus> | Record<string, ProductStockStatus>,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const getCatalogItem = (id: string): ProductStockStatus | undefined => {
    if (catalogLookup instanceof Map) return catalogLookup.get(id);
    return catalogLookup[id];
  };

  for (const line of lines) {
    const skuId = line.skuId ?? line.sku_id;
    if (!skuId) continue;
    const item = getCatalogItem(skuId);
    const qty = Number(line.qty || 1);
    const check = checkProductAvailability(item, qty);
    if (!check.available && check.error) {
      const label = item?.product_name || item?.name || item?.code || "Product";
      errors.push(`${label}: ${check.error}`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}