"use client";

// Product lines of a request (D-34; migration 20261105150000): a SKU and a whole quantity per line,
// never a price. The database prices a request when the office converts it (the salon's own price,
// else the list price) and refuses any price sent with a line. Used by the rep's order card form, the
// rep's card edit and the salon's request edit.

import { type RepCatalogueAvailabilityItem, searchCatalogue } from "@kiran/shared";
import { useState } from "react";
import { rupees } from "@/lib/money";
import { rpc } from "@/lib/rpc";

const SKU_LIMIT = 1000;

/** The label a rep sees for a catalogue row: code, brand and name, category, line, kit/step, variant. */
function repLabel(item: RepCatalogueAvailabilityItem): string {
  const parts = [
    item.code,
    `${item.brand_label} ${item.product_name}`,
    item.group_name,
    item.line_name ?? "",
    item.is_kit ? "kit" : "",
    item.treatment_step ? `step ${item.treatment_step}` : "",
    item.variant,
    `${item.size_value ?? ""} ${item.unit}`.trim(),
    rupees(Number(item.list_price_paisa)),
    item.in_stock ? "In stock" : "Not available",
  ];
  return parts.filter((p) => p !== "").join(" · ");
}

/**
 * The products a rep may put on a card, using the allow-listed, quantity-blind catalogue RPC.
 */
export async function repProductOptions(): Promise<PickOption[]> {
  const list = await rpc("rep_catalogue_availability");
  return list.slice(0, SKU_LIMIT).map((item: RepCatalogueAvailabilityItem) => ({
    id: item.sku_id,
    label: repLabel(item),
    product_name: item.product_name,
    brand_label: item.brand_label,
    group_name: item.group_name,
    line_name: item.line_name,
    is_kit: item.is_kit,
    treatment_step: item.treatment_step,
    code: item.code,
    variant: item.variant,
    size_value: item.size_value,
    unit: item.unit,
    in_stock: item.in_stock,
    list_price_paisa: item.list_price_paisa,
  }));
}

/** One line as typed. */
export type PickLine = { key: string; skuId: string; qty: string };
/** A product the picker offers. */
export type PickOption = {
  id: string;
  label: string;
  product_name: string;
  brand_label: string;
  group_name: string;
  line_name?: string | null;
  is_kit?: boolean;
  treatment_step?: number | null;
  code: string;
  variant: string;
  size_value: number | null;
  unit: string;
  in_stock: boolean;
  price_paisa?: number;
  list_price_paisa?: number;
};

const MAX_LINES = 50; // app.assert_card_lines: a request has 1 to 50 lines.
const QTY_MAX = 10_000;

export const newPick = (skuId = "", qty = "1"): PickLine => ({ key: crypto.randomUUID(), skuId, qty });

/**
 * The lines as the request functions take them ([{sku_id, qty}]), or null when no product is chosen.
 * Throws a message for the page when a line is half filled.
 */
export function picksPayload(lines: PickLine[]): Array<{ sku_id: string; qty: number }> | null {
  const chosen = lines.filter((l) => l.skuId);
  if (chosen.length === 0) return null;
  if (chosen.some((l) => !Number.isInteger(Number(l.qty)) || Number(l.qty) < 1 || Number(l.qty) > QTY_MAX)) {
    throw new Error(`Enter a whole quantity from 1 to ${QTY_MAX} on every line.`);
  }
  return chosen.map((l) => ({ sku_id: l.skuId, qty: Number(l.qty) }));
}

function getFilteredOptions(options: PickOption[], query: string | undefined, selectedId: string): PickOption[] {
  const matched = searchCatalogue(options, query ?? "");
  if (selectedId && !matched.some((o) => o.id === selectedId)) {
    const sel = options.find((o) => o.id === selectedId);
    if (sel) return [sel, ...matched];
  }
  return matched;
}

/** The picker. `name` keeps the labels unique on a page with more than one picker. */
export function LinePicker({
  name,
  options,
  lines,
  onChange,
}: {
  name: string;
  options: PickOption[];
  lines: PickLine[];
  onChange: (lines: PickLine[]) => void;
}) {
  const [filters, setFilters] = useState<Record<string, string>>({});
  const set = (key: string, change: Partial<PickLine>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...change } : l)));
  return (
    <>
      {lines.map((l, n) => (
        <fieldset key={l.key} className="inline-form">
          <legend>
            {name} line {n + 1}
          </legend>
          <label htmlFor={`${name}-sku-${l.key}`}>
            {name} product {n + 1}
          </label>
          <input
            id={`${name}-search-${l.key}`}
            type="text"
            placeholder="Search products..."
            value={filters[l.key] ?? ""}
            onChange={(e) => setFilters((prev) => ({ ...prev, [l.key]: e.target.value }))}
            autoComplete="off"
            data-testid={`${name}-search-${n + 1}`}
          />
          <select id={`${name}-sku-${l.key}`} value={l.skuId} onChange={(e) => set(l.key, { skuId: e.target.value })}>
            <option value="">No product</option>
            {getFilteredOptions(options, filters[l.key], l.skuId).map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
          <label htmlFor={`${name}-qty-${l.key}`}>
            {name} quantity {n + 1}
          </label>
          <input
            id={`${name}-qty-${l.key}`}
            type="number"
            inputMode="numeric"
            min={1}
            max={QTY_MAX}
            step={1}
            value={l.qty}
            onChange={(e) => set(l.key, { qty: e.target.value })}
          />
          {lines.length > 1 && (
            <button type="button" className="inline link" onClick={() => onChange(lines.filter((x) => x.key !== l.key))}>
              Remove {name.toLowerCase()} line {n + 1}
            </button>
          )}
        </fieldset>
      ))}
      {lines.length < MAX_LINES && (
        <button type="button" className="inline" onClick={() => onChange([...lines, newPick()])}>
          Add a {name.toLowerCase()} line
        </button>
      )}
    </>
  );
}