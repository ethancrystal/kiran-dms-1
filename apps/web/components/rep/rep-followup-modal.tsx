"use client";

import { useState } from "react";
import { BilingualTooltip } from "@/components/salon/bilingual-tooltip";
import { scheduleFollowupInput } from "@/lib/outbox/actions";
import { submitWithOutbox } from "@/lib/outbox/submit-feedback";

export type RepFollowupModalProps = {
  salonId: string;
  salonName: string;
  visitId?: string | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
};

export function RepFollowupModal({ salonId, salonName, visitId, isOpen, onClose, onSuccess }: RepFollowupModalProps) {
  // Default to tomorrow 11:00 AM
  const defaultDue = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(11, 0, 0, 0);
    return d.toISOString().slice(0, 16);
  };

  const [followupDueAt, setFollowupDueAt] = useState<string>(defaultDue);
  const [notes, setNotes] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!followupDueAt) {
      setError("Please select a date and time for the follow-up visit.");
      return;
    }

    const dueDate = new Date(followupDueAt);
    if (Number.isNaN(dueDate.getTime()) || dueDate.getTime() <= Date.now()) {
      setError("Follow-up due date must be scheduled for a future time.");
      return;
    }

    setSubmitting(true);

    try {
      await submitWithOutbox(
        scheduleFollowupInput({
          salonId,
          visitId: visitId ?? null,
          dueAt: dueDate.toISOString(),
          notes: notes.trim() || null,
          capturedAt: new Date().toISOString(),
        }),
        "Follow-up scheduled successfully.",
        "Follow-up saved on this phone: it is sent when the signal is back.",
      );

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
      aria-labelledby="modal-followup-title"
    >
      <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl border border-slate-200">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h2 id="modal-followup-title" className="text-base font-bold text-slate-900">
            <BilingualTooltip en="Schedule Visit Follow-up" ur="دوبارہ ملاقات کا وقت" urRoman="Dobara mulaqat ka waqt" />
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

        <p className="mt-2 text-xs text-slate-600">
          Decision-maker unavailable at <strong>{salonName}</strong>. Schedule an automated reminder for your next visit.
        </p>

        {error && (
          <div className="mt-3 p-3 rounded bg-red-50 border border-red-200 text-xs text-red-700" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="followup-due-at" className="block text-xs font-semibold text-slate-700 mb-1">
              Follow-up Due Date & Time
            </label>
            <input
              id="followup-due-at"
              type="datetime-local"
              value={followupDueAt}
              onChange={(e) => setFollowupDueAt(e.target.value)}
              required
              disabled={submitting}
              className="w-full text-xs rounded border border-slate-300 p-2 focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div>
            <label htmlFor="followup-notes" className="block text-xs font-semibold text-slate-700 mb-1">
              Context Notes (e.g. Owner timings, callback reason)
            </label>
            <textarea
              id="followup-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              maxLength={500}
              placeholder="e.g. Owner was out at training academy; requested callback on Friday afternoon..."
              disabled={submitting}
              className="w-full text-xs rounded border border-slate-300 p-2"
            />
          </div>

          <div className="bg-amber-50 p-2.5 rounded border border-amber-200 text-[11px] text-amber-800">
            <strong>Automated Alert:</strong> An in-app reminder badge and email notification will be dispatched when this
            follow-up is due.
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
              className="px-4 py-2 text-xs font-semibold rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting ? "Saving..." : "Save Follow-up"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}