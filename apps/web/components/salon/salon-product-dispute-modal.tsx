"use client";

import type { ProductDisputeLineReason } from "@kiran/shared";
import { useEffect, useRef, useState } from "react";
import { compressImageFile } from "@/lib/camera-compress";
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
}> = [
  { value: "damaged_on_delivery", labelEn: "Damaged Goods" },
  { value: "expired_stock", labelEn: "Expired / Short Expiry" },
  { value: "wrong_item_sent", labelEn: "Wrong Item Delivered" },
  { value: "short_delivered", labelEn: "Missing from Package" },
  { value: "quality_defect", labelEn: "Quality Defect" },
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

  // Dual-slot photo checklist evidence
  const [cartonPhotoUrl, setCartonPhotoUrl] = useState<string>("");
  const [bottlePhotoUrl, setBottlePhotoUrl] = useState<string>("");
  const [externalUrl, setExternalUrl] = useState<string>("");

  const [compressingSlot, setCompressingSlot] = useState<"carton" | "bottle" | null>(null);
  const [notes, setNotes] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const cartonInputRef = useRef<HTMLInputElement | null>(null);
  const bottleInputRef = useRef<HTMLInputElement | null>(null);

  // Live countdown timer state (ticks every 15 seconds)
  const [currentTime, setCurrentTime] = useState(() => Date.now());

  useEffect(() => {
    if (!isOpen) return;
    const interval = setInterval(() => {
      setCurrentTime(Date.now());
    }, 15_000);
    return () => clearInterval(interval);
  }, [isOpen]);

  if (!isOpen) return null;

  const invoiceTime = new Date(invoiceDate).getTime();
  const elapsedMs = !Number.isNaN(invoiceTime) ? currentTime - invoiceTime : 0;
  const remainingMs = SEVENTY_TWO_HOURS_MS - elapsedMs;
  const isExpired = Number.isNaN(invoiceTime) || remainingMs <= 0;

  const remainingHours = Math.max(0, Math.floor(remainingMs / (1000 * 60 * 60)));
  const remainingMinutes = Math.max(0, Math.floor((remainingMs % (1000 * 60 * 60)) / (1000 * 60)));

  const handlePhotoCapture = async (slot: "carton" | "bottle", e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setCompressingSlot(slot);
    try {
      const dataUrl = await compressImageFile(file, { maxWidth: 1280, maxHeight: 1280, quality: 0.8 });
      if (slot === "carton") {
        setCartonPhotoUrl(dataUrl);
      } else {
        setBottlePhotoUrl(dataUrl);
      }
    } catch (err) {
      setError(`Failed to compress photo: ${(err as Error).message}`);
    } finally {
      setCompressingSlot(null);
    }
  };

  const handleClearPhoto = (slot: "carton" | "bottle") => {
    if (slot === "carton") {
      setCartonPhotoUrl("");
      if (cartonInputRef.current) cartonInputRef.current.value = "";
    } else {
      setBottlePhotoUrl("");
      if (bottleInputRef.current) bottleInputRef.current.value = "";
    }
  };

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

    // Collect all provided photos (carton, bottle, and external url)
    const photos: string[] = [];
    if (cartonPhotoUrl) photos.push(cartonPhotoUrl);
    if (bottlePhotoUrl) photos.push(bottlePhotoUrl);
    if (externalUrl.trim()) photos.push(externalUrl.trim());

    if (photos.length === 0) {
      setError("Dated photographic evidence is mandatory. Please capture at least one clear photo.");
      return;
    }

    const hasValidFormat = photos.every(
      (p) => p.startsWith("data:image/") || p.startsWith("http://") || p.startsWith("https://"),
    );
    if (!hasValidFormat) {
      setError("Photo evidence must be a valid camera capture or web URL (http:// or https://).");
      return;
    }

    setSubmitting(true);

    try {
      const reasonLabel = DISPUTE_REASONS.find((r) => r.value === reason)?.labelEn || reason;
      await rpc("salon_submit_product_dispute", {
        p_client_id: crypto.randomUUID(),
        p_invoice_id: invoiceId,
        p_lines: disputeLines,
        p_photo_urls: photos,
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
      <div className="w-full max-w-lg rounded-lg bg-white p-6 shadow-xl border border-slate-200 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h2 id="modal-product-dispute-title" className="text-base font-bold text-slate-900 m-0">
              Report Damaged / Missing Item
            </h2>
            <p className="text-xs text-slate-500 m-0">
              Invoice #{invoiceNumber} · <span className="font-urdu">سامان کے نقص کی اطلاع</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 text-xl font-bold leading-none p-1"
            disabled={submitting}
          >
            ×
          </button>
        </div>

        {/* 72-Hour Live Countdown Banner */}
        {isExpired ? (
          <div className="mt-4 p-3 rounded bg-amber-50 border border-amber-200 text-xs text-amber-800" role="alert">
            <strong>72-Hour Window Expired:</strong> Disputes must be submitted within 72 hours of invoice issuance. For further
            inquiries, please contact the office accounts team directly.
          </div>
        ) : (
          <div
            className={`mt-3 p-2.5 rounded border text-xs flex flex-wrap items-center justify-between gap-2 ${
              remainingHours < 12 ? "bg-amber-50 border-amber-300 text-amber-900" : "bg-blue-50 border-blue-200 text-blue-900"
            }`}
            data-testid="countdown-banner"
          >
            <div className="flex items-center gap-1.5">
              <span className="font-bold">{remainingHours < 12 ? "⚠️ Urgent Claim Window:" : "⏱️ 72-Hour Claim Window:"}</span>
              <span>
                <strong>
                  {remainingHours}h {remainingMinutes}m
                </strong>{" "}
                remaining to report
              </span>
            </div>
            <span className="font-urdu text-[11px] font-semibold text-slate-700">
              {remainingHours < 12 ? "کم وقت باقی ہے" : "رپورٹ کا وقت"}
            </span>
          </div>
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
                  {r.labelEn}
                </option>
              ))}
            </select>
          </div>

          {/* Guided 2-Photo Checklist */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="block text-xs font-semibold text-slate-700">
                Dated Photographic Evidence (Checklist) <span className="text-red-600">*</span>
              </span>
              <span className="text-[11px] text-slate-500">At least 1 required</span>
            </div>
            <p className="text-[11px] text-slate-500 mb-2">
              For anti-manipulation audit and instant office verification, please provide photos of the package and item:
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Photo 1: Carton / Box label with lot code */}
              <div className="p-2.5 rounded border border-slate-200 bg-slate-50 text-xs">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-semibold text-slate-800">{cartonPhotoUrl ? "✓ " : "1. "}Carton & Batch Label</span>
                  {cartonPhotoUrl && (
                    <button
                      type="button"
                      onClick={() => handleClearPhoto("carton")}
                      className="text-red-600 hover:text-red-800 text-[11px] font-semibold"
                      disabled={submitting || isExpired}
                    >
                      Remove
                    </button>
                  )}
                </div>

                {cartonPhotoUrl ? (
                  <img
                    src={cartonPhotoUrl}
                    alt="Carton and batch label preview"
                    className="h-24 w-full rounded object-cover border border-slate-300"
                  />
                ) : (
                  <div>
                    <input
                      ref={cartonInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => handlePhotoCapture("carton", e)}
                      disabled={submitting || isExpired || compressingSlot === "carton"}
                      className="block w-full text-[11px] text-slate-500 file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-[11px] file:font-semibold file:bg-blue-100 file:text-blue-800 hover:file:bg-blue-200"
                    />
                    {compressingSlot === "carton" && (
                      <p className="text-[10px] text-blue-600 font-medium mt-1">Compressing photo...</p>
                    )}
                  </div>
                )}
                <span className="text-[10px] text-slate-500 block mt-1">Shows shipping label & lot number</span>
              </div>

              {/* Photo 2: Damaged / leaking item close-up */}
              <div className="p-2.5 rounded border border-slate-200 bg-slate-50 text-xs">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-semibold text-slate-800">{bottlePhotoUrl ? "✓ " : "2. "}Damaged / Leaking Item</span>
                  {bottlePhotoUrl && (
                    <button
                      type="button"
                      onClick={() => handleClearPhoto("bottle")}
                      className="text-red-600 hover:text-red-800 text-[11px] font-semibold"
                      disabled={submitting || isExpired}
                    >
                      Remove
                    </button>
                  )}
                </div>

                {bottlePhotoUrl ? (
                  <img
                    src={bottlePhotoUrl}
                    alt="Damaged item preview"
                    className="h-24 w-full rounded object-cover border border-slate-300"
                  />
                ) : (
                  <div>
                    <input
                      ref={bottleInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => handlePhotoCapture("bottle", e)}
                      disabled={submitting || isExpired || compressingSlot === "bottle"}
                      className="block w-full text-[11px] text-slate-500 file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-[11px] file:font-semibold file:bg-blue-100 file:text-blue-800 hover:file:bg-blue-200"
                    />
                    {compressingSlot === "bottle" && (
                      <p className="text-[10px] text-blue-600 font-medium mt-1">Compressing photo...</p>
                    )}
                  </div>
                )}
                <span className="text-[10px] text-slate-500 block mt-1">Shows seal, leak, or breakage</span>
              </div>
            </div>

            {/* URL Fallback */}
            <div className="mt-2">
              <input
                id="photo-evidence-url"
                type="text"
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
                placeholder="Or paste external photo link (https://...)"
                disabled={submitting || isExpired}
                className="w-full text-xs rounded border border-slate-300 p-2 focus:ring-1 focus:ring-blue-500"
              />
            </div>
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
              disabled={
                submitting ||
                isExpired ||
                Object.keys(selectedLines).length === 0 ||
                (!cartonPhotoUrl && !bottlePhotoUrl && !externalUrl.trim())
              }
              className="px-4 py-2 text-xs font-semibold rounded bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 transition-colors"
            >
              {submitting ? "Submitting..." : "Submit Product Dispute"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
