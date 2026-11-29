"use client";

import { useState } from "react";
import { rpc } from "@/lib/rpc";
import { BilingualTooltip } from "./bilingual-tooltip";

export type SalonDisputeModalProps = {
  statementId: string;
  statementNumber: string;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
};

export function SalonDisputeModal({ statementId, statementNumber, isOpen, onClose, onSuccess }: SalonDisputeModalProps) {
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 5) {
      setError("Please describe the discrepancy (at least 5 characters).");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      await rpc("salon_dispute_statement", {
        p_statement_id: statementId,
        p_reason: reason.trim(),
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
      aria-labelledby="modal-dispute-title"
    >
      <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl border border-slate-200">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h2 id="modal-dispute-title" className="text-base font-bold text-slate-900">
            <BilingualTooltip en="Dispute Statement" ur="یہ غلط ہے" urRoman="Yeh ghalat hai" />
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
          <p className="text-xs text-slate-600">
            Reporting discrepancy on statement <strong>{statementNumber}</strong>. Our office accounts team will review your
            ledger and reach out to resolve any mismatch.
          </p>

          <div>
            <label htmlFor="dispute-reason" className="block text-xs font-semibold text-slate-700 mb-1">
              Discrepancy Details
            </label>
            <textarea
              id="dispute-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              minLength={5}
              maxLength={1000}
              rows={4}
              required
              className="w-full text-xs rounded border border-slate-300 p-2 focus:ring-1 focus:ring-blue-500"
              placeholder="e.g. Payment made on 12th was Rs 25,000 via Meezan bank transfer but reflected as Rs 15,000..."
              disabled={submitting}
            />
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
              className="px-4 py-2 text-xs font-semibold rounded bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
            >
              {submitting ? "Submitting..." : "Submit Dispute"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
