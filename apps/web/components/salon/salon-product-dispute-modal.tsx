"use client";

import type { ProductDisputeLineReason } from "@kiran/shared";
import { useState } from "react";
import { rupees } from "@/lib/money";
import { rpc } from "@/lib/rpc";
import { BilingualTooltip } from "./bilingual-tooltip";

export type InvoiceLineDisputable = {
  line_id: string;
  sku_id: string;
  sku_code: string;
  product_name: string;
  variant: string;
  invoiced_qty: number;
  prior_claimed_qty?: number;
  unit_price_paisa: number;
};

export type SalonProductDisputeModalProps = {
  invoiceId: string;
  invoiceNumber: string;
  invoiceDate: string;
  lines: InvoiceLineDisputable[];
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
};

const DISPUTE_REASONS: Array<{
  value: ProductDisputeLineReason;
  labelEn: string;
  labelUr: string;
  labelRoman: string;
}> = [
  { value: "damaged_on_delivery", labelEn: "Damaged Goods", labelUr: "خراب سامان", labelRoman: "Kharab saman" },
  { value: "expired_stock", labelEn: "Expired / Short Expiry", labelUr: "میعاد ختم", labelRoman: "Expire shuda" },
  { value: "wrong_item_sent", labelEn: "Wrong Item Delivered", labelUr: "غلط سامان", labelRoman: "Ghalat saman" },
  { value: "short_delivered", labelEn: "Missing from Package", labelUr: "گم شدہ / کم", labelRoman: "Ghayab ya kam" },
  { value: "quality_defect", labelEn: "Quality Defect", labelUr: "معیاری نقص", labelRoman: "Quality kharab" },
];

const SEVENTY_TWO_HOURS_MS = 72 * 60 * 60 * 1000;

export function SalonProductDisputeModal({
  invoiceId,
  invoiceNumber,
  invoiceDate,
  lines,
  isOpen,
  onClose,
  onSuccess,
}: SalonProductDisputeModalProps) {
  const [selectedLines, setSelectedLines] = useState<Record<string, number>>({});
  const [reason, setReason] = useState<ProductDisputeLineReason>("damaged_on_delivery");
  const [photoEvidenceUrl, setPhotoEvidenceUrl] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const invoiceTime = new Date(invoiceDate).getTime();
  const isExpired = !Number.isNaN(invoiceTime) && Date.now() - invoiceTime > SEVENTY_TWO_HOURS_MS;

  const handleQtyChange = (skuId: string, maxQty: number, val: string) => {
    const num = Number.parseInt(val, 10);
    if (Number.isNaN(num) || num <= 0) {
      const copy = { ...selectedLines };
      delete copy[skuId];
      setSelectedLines(copy);
    } else {
      const clamped = Math.min(num, maxQty);
      setSelectedLines({ ...selectedLines, [skuId]: clamped });
    }
  };

  const handleToggleLine = (skuId: string, maxQty: number) => {
    if (selectedLines[skuId]) {
      const copy = { ...selectedLines };
      delete copy[skuId];
      setSelectedLines(copy);
    } else {
      setSelectedLines({ ...selectedLines, [skuId]: Math.min(1, maxQty) });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isExpired) {
      setError("The 72-hour window for submitting product disputes on this invoice has expired.");
      return;
    }

    const disputeLines = Object.entries(selectedLines)
      .filter(([_, qty]) => qty > 0)
      .map(([sku_id, qty]) => ({
        sku_id,
        qty,
        reason,
        notes: notes.trim() || null,
      }));

    if (disputeLines.length === 0) {
      setError("Please select at least one product line item to dispute.");
      return;
    }

    if (!photoEvidenceUrl.trim() || !photoEvidenceUrl.startsWith("http")) {
      setError("Dated photographic evidence is mandatory. Please provide a valid photo URL.");
      return;
    }

    setSubmitting(true);

    try {
      const reasonLabel = DISPUTE_REASONS.find((r) => r.value === reason)?.labelEn || reason;
      await rpc("salon_submit_product_dispute", {
        p_client_id: crypto.randomUUID(),
        p_invoice_id: invoiceId,
        p_lines: disputeLines,
        p_photo_urls: [photoEvidenceUrl.trim()],
        p_reason: notes.trim() ? `${reasonLabel}: ${notes.trim()}` : reasonLabel,
      });

      onSuccess();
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
      aria-labelledby="modal-product-dispute-title"
    >
      <div className="w-full max-w-lg rounded-lg bg-white p-6 shadow-xl border border-slate-200 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h2 id="modal-product-dispute-title" className="text-base font-bold text-slate-900">
            <BilingualTooltip en="Report Damaged / Wrong Item" ur="خراب یا غلط سامان کی اطلاع" urRoman="Kharab ya ghalat saman" />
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

        {isExpired ? (
          <div className="mt-4 p-3 rounded bg-amber-50 border border-amber-200 text-xs text-amber-800" role="alert">
            <strong>72-Hour Window Expired:</strong> Disputes must be submitted within 72 hours of invoice issuance. For further
            inquiries, please contact the office accounts team directly.
          </div>
        ) : (
          <p className="mt-2 text-xs text-slate-600">
            Disputing items on Invoice <strong>{invoiceNumber}</strong> (issued {new Date(invoiceDate).toLocaleDateString()}).
            Submissions require dated photo evidence and are reviewed directly by the office.
          </p>
        )}

        {error && (
          <div className="mt-3 p-3 rounded bg-red-50 border border-red-200 text-xs text-red-700" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <p className="block text-xs font-semibold text-slate-700 mb-2">Select Affected Items & Quantities</p>
            <div className="space-y-2 border border-slate-200 rounded p-2 max-h-48 overflow-y-auto">
              {lines.length === 0 && <p className="text-xs text-slate-500">No disputable line items found.</p>}
              {lines.map((l) => {
                const prior = l.prior_claimed_qty ?? 0;
                const available = Math.max(0, l.invoiced_qty - prior);
                const isSelected = Boolean(selectedLines[l.sku_id]);
                const qtyVal = selectedLines[l.sku_id] ?? 1;

                if (available <= 0) {
                  return (
                    <div key={l.sku_id} className="text-xs text-slate-400 flex justify-between p-1 bg-slate-50 rounded">
                      <span>
                        {l.sku_code} · {l.product_name} {l.variant}
                      </span>
                      <span>Fully Claimed</span>
                    </div>
                  );
                }

                return (
                  <div
                    key={l.sku_id}
                    className={`flex items-center justify-between p-2 rounded text-xs border ${
                      isSelected ? "border-red-300 bg-red-50/50" : "border-slate-100 bg-white"
                    }`}
                  >
                    <label className="flex items-center space-x-2 cursor-pointer flex-1">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleToggleLine(l.sku_id, available)}
                        disabled={submitting || isExpired}
                      />
                      <span>
                        <strong>{l.sku_code}</strong> · {l.product_name} ({l.variant})
                        <br />
                        <span className="text-[11px] text-slate-500">
                          {rupees(l.unit_price_paisa)} each · Invoiced: {l.invoiced_qty} (Max claim: {available})
                        </span>
                      </span>
                    </label>

                    {isSelected && (
                      <div className="flex items-center space-x-1 pl-2">
                        <label htmlFor={`qty-${l.sku_id}`} className="text-[11px] text-slate-600">
                          Qty:
                        </label>
                        <input
                          id={`qty-${l.sku_id}`}
                          type="number"
                          min={1}
                          max={available}
                          value={qtyVal}
                          onChange={(e) => handleQtyChange(l.sku_id, available, e.target.value)}
                          className="w-16 p-1 border rounded text-center text-xs"
                          disabled={submitting || isExpired}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="dispute-reason-select" className="block text-xs font-semibold text-slate-700 mb-1">
              Reason for Dispute
            </label>
            <select
              id="dispute-reason-select"
              value={reason}
              onChange={(e) => setReason(e.target.value as ProductDisputeLineReason)}
              disabled={submitting || isExpired}
              className="w-full text-xs rounded border border-slate-300 p-2 bg-white"
            >
              {DISPUTE_REASONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.labelEn} ({r.labelRoman})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="photo-evidence-url" className="block text-xs font-semibold text-slate-700 mb-1">
              Dated Photographic Evidence URL <span className="text-red-600">*</span>
            </label>
            <input
              id="photo-evidence-url"
              type="url"
              value={photoEvidenceUrl}
              onChange={(e) => setPhotoEvidenceUrl(e.target.value)}
              placeholder="https://..."
              required
              disabled={submitting || isExpired}
              className="w-full text-xs rounded border border-slate-300 p-2 focus:ring-1 focus:ring-blue-500"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Photo showing the damage, batch lot code, or discrepancy is mandatory for anti-manipulation audit.
            </p>
          </div>

          <div>
            <label htmlFor="dispute-notes" className="block text-xs font-semibold text-slate-700 mb-1">
              Additional Notes (Optional)
            </label>
            <textarea
              id="dispute-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              maxLength={500}
              placeholder="e.g. Carton arrived crushed on top right corner with 2 broken bottles..."
              disabled={submitting || isExpired}
              className="w-full text-xs rounded border border-slate-300 p-2"
            />
          </div>

          <div className="bg-slate-50 p-2.5 rounded border border-slate-200 text-[11px] text-slate-600">
            <strong>Important Policy:</strong> Field sales representatives do not carry stock or collect physical returns.
            Disputed claims are evaluated by the office; approved refunds are issued strictly as official credit notes.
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
              disabled={submitting || isExpired || Object.keys(selectedLines).length === 0}
              className="px-4 py-2 text-xs font-semibold rounded bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
            >
              {submitting ? "Submitting..." : "Submit Product Dispute"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
