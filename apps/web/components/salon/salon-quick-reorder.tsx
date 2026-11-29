"use client";

import { useMemo, useState } from "react";
import { rupees } from "@/lib/money";
import {
  type CatalogueItem,
  computeUsualOrderData,
  type QuickReorderLine,
  type SalonOrderHistory,
  type SalonOrderHistoryLine,
} from "@/lib/salon/quick-reorder";

export type { CatalogueItem, QuickReorderLine, SalonOrderHistory, SalonOrderHistoryLine };
export { computeUsualOrderData };

export type SalonQuickReorderProps = {
  orders: SalonOrderHistory[];
  catalogue: CatalogueItem[];
  canOrder: boolean;
  onApplyUsual: (lines: Array<{ skuId: string; qty: string }>) => void;
};

/**
 * 1-Tap Quick Reorder component for client salons.
 * Analyzes previous confirmed orders to surface the salon's regular staples
 * and allows populating the shopping basket with a single click.
 */
export function SalonQuickReorder({ orders, catalogue, canOrder, onApplyUsual }: SalonQuickReorderProps) {
  const [applied, setApplied] = useState(false);

  // Find the most recent non-cancelled order that contains items
  const usualData = useMemo(() => computeUsualOrderData(orders, catalogue), [orders, catalogue]);

  if (!usualData || usualData.availableLines.length === 0) {
    return null;
  }

  const handle1TapReorder = () => {
    const payload = usualData.availableLines.map((l) => ({
      skuId: l.sku_id,
      qty: String(l.qty),
    }));
    onApplyUsual(payload);
    setApplied(true);
    setTimeout(() => setApplied(false), 4000);
  };

  return (
    <section
      className="card border-2 border-blue-200 bg-blue-50/40 p-4 rounded-lg my-4 shadow-sm"
      aria-labelledby="quick-reorder-h"
      data-testid="salon-quick-reorder"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-blue-100">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded bg-blue-600 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">
              1-Tap Reorder
            </span>
            <h2 id="quick-reorder-h" className="text-base font-bold text-slate-900 m-0">
              Reorder My Usual
            </h2>
          </div>
          <p className="text-xs text-slate-600 mt-1 mb-0">
            Based on your order from {usualData.orderDate} ·{" "}
            <span className="font-urdu text-slate-700 font-semibold">آخری آرڈر دہرائیں</span>
          </p>
        </div>

        <button
          type="button"
          onClick={handle1TapReorder}
          disabled={!canOrder}
          data-testid="btn-quick-reorder-tap"
          className="inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow hover:bg-blue-700 disabled:opacity-50 transition-colors"
        >
          {applied ? <span>✓ Added to Basket</span> : <span>⚡ Load {usualData.availableLines.length} Items into Basket</span>}
        </button>
      </div>

      <div className="mt-3">
        <p className="text-xs font-semibold text-slate-700 mb-2">Usual Items ({usualData.availableLines.length} available):</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {usualData.lines.map((l) => (
            <div
              key={l.sku_id}
              className={`flex items-center justify-between p-2 rounded border ${
                l.in_stock ? "bg-white border-slate-200" : "bg-slate-100 border-slate-200 opacity-60"
              }`}
            >
              <div>
                <span className="font-bold text-slate-900">{l.code}</span> · {l.product_name} ({l.variant})
                <br />
                <span className="text-[11px] text-slate-500">
                  Qty: {l.qty} × {rupees(l.unit_price_paisa)}
                </span>
              </div>
              <div className="text-right">
                <span className="font-semibold text-slate-900">{rupees(l.unit_price_paisa * l.qty)}</span>
                <br />
                <span className={`text-[10px] ${l.in_stock ? "text-emerald-600" : "text-amber-700"}`}>
                  {l.in_stock ? "In Stock" : "Out of Stock"}
                </span>
              </div>
            </div>
          ))}
        </div>

        {usualData.outOfStockCount > 0 && (
          <p className="mt-2 text-[11px] text-amber-700">
            ⚠️ {usualData.outOfStockCount} item(s) from your previous order are currently out of stock and excluded from 1-tap
            reorder.
          </p>
        )}

        <div className="mt-3 flex items-center justify-between pt-2 border-t border-blue-100 text-xs">
          <span className="text-slate-600 font-medium">Estimated Usual Subtotal:</span>
          <span className="text-sm font-bold text-slate-900" data-testid="quick-reorder-total">
            {rupees(usualData.estimatedTotalPaisa)}
          </span>
        </div>
      </div>
    </section>
  );
}
