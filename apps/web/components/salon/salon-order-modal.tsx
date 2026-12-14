"use client";

import posthog from "posthog-js";
import { useState } from "react";
import { rupees } from "@/lib/money";
import { rpc } from "@/lib/rpc";
import { BilingualTooltip } from "./bilingual-tooltip";

export type CartItem = {
  sku_id: string;
  code: string;
  product_name: string;
  variant: string;
  price_paisa: number;
  qty: number;
};

export type SalonOrderModalProps = {
  items: CartItem[];
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (result: { request_id: string; status: string; message: string; estimate_paisa: number }) => void;
};

export function SalonOrderModal({ items, isOpen, onClose, onSuccess }: SalonOrderModalProps) {
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const totalEstimatePaisa = items.reduce((acc, it) => acc + it.price_paisa * it.qty, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) return;

    setSubmitting(true);
    setError(null);

    try {
      const clientId = crypto.randomUUID();
      const lines = items.map((it) => ({
        sku_id: it.sku_id,
        qty: it.qty,
      }));

      const res = await rpc<{
        request_id: string;
        status: string;
        version: number;
        created_at: string;
        message: string;
        estimate_paisa: number;
      }>("salon_submit_order_request", {
        p_client_id: clientId,
        p_lines: lines,
        p_note: note.trim() || null,
      });

      posthog.capture("salon_order_request_submitted", {
        line_count: items.length,
        item_quantity: items.reduce((total, item) => total + item.qty, 0),
        estimate_paisa: res.estimate_paisa,
        status: res.status,
        has_note: Boolean(note.trim()),
      });
      onSuccess(res);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-order-title"
    >
      <div className="w-full max-w-lg rounded-lg bg-white p-6 shadow-xl border border-slate-200">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h2 id="modal-order-title" className="text-lg font-bold text-slate-900">
            <BilingualTooltip en="Confirm Order Placement" ur="آرڈر کی تصدیق" urRoman="Order ki tasdeeq" />
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 text-lg font-bold"
            disabled={submitting}
          >
            ×
          </button>
        </div>

        {error && (
          <div className="mt-3 p-3 rounded bg-red-50 border border-red-200 text-xs text-red-700" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 border rounded p-2">
            {items.map((it) => (
              <div key={it.sku_id} className="py-2 flex items-center justify-between text-xs">
                <div>
                  <span className="font-semibold text-slate-800">{it.product_name}</span>{" "}
                  <span className="text-slate-500">({it.variant})</span>
                  <div className="text-[11px] text-slate-400">
                    {it.code} · {rupees(it.price_paisa)} each
                  </div>
                </div>
                <div className="text-right">
                  <span className="font-semibold text-slate-800">× {it.qty}</span>
                  <div className="font-bold text-slate-900">{rupees(it.price_paisa * it.qty)}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-between items-center text-sm font-bold pt-2 border-t">
            <span>Estimated Subtotal:</span>
            <span className="text-emerald-700 text-base">{rupees(totalEstimatePaisa)}</span>
          </div>

          <div>
            <label htmlFor="order-note" className="block text-xs font-semibold text-slate-700 mb-1">
              Order Instructions / Note (Optional)
            </label>
            <textarea
              id="order-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={2000}
              rows={2}
              className="w-full text-xs rounded border border-slate-300 p-2 focus:ring-1 focus:ring-blue-500"
              placeholder="e.g. Urgent morning delivery request..."
              disabled={submitting}
            />
          </div>

          <div className="p-3 bg-amber-50 rounded border border-amber-200 text-[11px] text-amber-800">
            <strong>Order Lifecycle Notice:</strong> Placing this order moves it into <strong>Stage 1 (In Review)</strong>. You
            will see an immediate success banner and notifications will be sent to the Owner and Manager for verification.
          </div>

          <div className="flex justify-end space-x-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold rounded border border-slate-300 text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold rounded bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {submitting ? "Placing Order..." : "Place Order"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}