"use client";

import type { ProductDisputeLineRow, ProductDisputeResolutionResult, ProductDisputeRow } from "@kiran/shared";
import { useCallback, useEffect, useState } from "react";
import { Notice } from "@/components/notice";
import { Loading } from "@/components/page-state";
import { BilingualTooltip } from "@/components/salon/bilingual-tooltip";
import { rupees } from "@/lib/money";
import { rpc } from "@/lib/rpc";
import { when } from "@/lib/time";

const HIGH_VALUE_THRESHOLD_PAISA = 1_000_000; // Rs 10,000

export default function OfficeDisputesPage() {
  const [disputes, setDisputes] = useState<ProductDisputeRow[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>("all");

  // Inspection & Resolution modal
  const [selectedDispute, setSelectedDispute] = useState<ProductDisputeRow | null>(null);
  const [resolutionAction, setResolutionAction] = useState<"approve_credit" | "reject" | "investigate">("approve_credit");
  const [approvedAmountRupees, setApprovedAmountRupees] = useState<string>("");
  const [resolutionNotes, setResolutionNotes] = useState<string>("");
  const [resolving, setResolving] = useState<boolean>(false);
  const [resolveError, setResolveError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await rpc<ProductDisputeRow[]>("office_list_product_disputes", {
        p_status: filterStatus === "all" ? null : filterStatus,
      });
      setDisputes(data ?? []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [filterStatus]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleOpenResolve = (d: ProductDisputeRow) => {
    setSelectedDispute(d);
    setResolutionAction("approve_credit");
    const totalClaimPaisa =
      d.total_disputed_paisa ||
      (d.lines ?? []).reduce(
        (sum: number, l: ProductDisputeLineRow) => sum + (l.line_total_paisa || l.disputed_qty * l.unit_price_paisa),
        0,
      );
    setApprovedAmountRupees(String(totalClaimPaisa / 100));
    setResolutionNotes("");
    setResolveError(null);
  };

  const handleResolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDispute) return;

    setResolving(true);
    setResolveError(null);

    try {
      let amountPaisa: number | null = null;
      if (resolutionAction === "approve_credit") {
        const parsed = Number.parseFloat(approvedAmountRupees);
        if (Number.isNaN(parsed) || parsed <= 0) {
          throw new Error("Please enter a valid credit amount in rupees.");
        }
        amountPaisa = Math.round(parsed * 100);
      }

      if (resolutionAction === "reject" && !resolutionNotes.trim()) {
        throw new Error("Please provide resolution notes explaining why this dispute is rejected.");
      }

      const noteText = resolutionNotes.trim() || (resolutionAction === "approve_credit" ? "Credit approved" : "Under review");

      const res = await rpc<ProductDisputeResolutionResult>("office_resolve_product_dispute", {
        p_client_id: crypto.randomUUID(),
        p_dispute_id: selectedDispute.id,
        p_action: resolutionAction,
        p_resolution_note: noteText,
        p_credit_amount_paisa: amountPaisa,
      });

      setNotice(
        `Dispute ${selectedDispute.dispute_number} updated to ${res.status}.${
          res.credit_note_number
            ? ` Credit Note ${res.credit_note_number} (${rupees(res.total_credited_paisa ?? 0)}) issued.`
            : ""
        }`,
      );
      setSelectedDispute(null);
      await load();
    } catch (err) {
      setResolveError((err as Error).message);
    } finally {
      setResolving(false);
    }
  };

  const pendingCount = disputes.filter((d) => d.status === "submitted").length;
  const underReviewCount = disputes.filter((d) => d.status === "under_review").length;
  const approvedCount = disputes.filter((d) => d.status === "credit_approved").length;
  const totalCreditedPaisa = disputes.reduce((sum, d) => sum + (d.total_credited_paisa ?? 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold">
            <BilingualTooltip
              en="Product Disputes & Quality Claims"
              ur="سامان کے تنازعات اور معائنہ"
              urRoman="Saman ke tanazaat"
            />
          </h1>
          <p className="text-sm text-slate-500">
            Salon 72-hour delivery dispute queue · Mandatory dated photo verification · Credit Note creation (CRN-YY-NNNNNN)
          </p>
        </div>
      </div>

      {notice && <Notice tone="success">{notice}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}

      <section className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
          <div className="text-xs text-slate-500 font-medium">Total Disputes Lodged</div>
          <div className="text-xl font-bold mt-1 text-slate-900">{disputes.length}</div>
        </div>
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg">
          <div className="text-xs text-amber-800 font-medium">Pending Review</div>
          <div className="text-xl font-bold mt-1 text-amber-900">{pendingCount}</div>
        </div>
        <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
          <div className="text-xs text-blue-800 font-medium">Under Investigation</div>
          <div className="text-xl font-bold mt-1 text-blue-900">{underReviewCount}</div>
        </div>
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg">
          <div className="text-xs text-emerald-800 font-medium">Credit Notes Issued</div>
          <div className="text-xl font-bold mt-1 text-emerald-900">
            {approvedCount} ({rupees(totalCreditedPaisa)})
          </div>
        </div>
      </section>

      {/* Filter Tabs */}
      <div className="flex items-center space-x-2 border-b border-slate-200 pb-2">
        {["all", "submitted", "under_review", "credit_approved", "rejected"].map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setFilterStatus(s)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              filterStatus === s ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            {s.replace("_", " ").toUpperCase()}
          </button>
        ))}
      </div>

      {loading ? (
        <Loading />
      ) : disputes.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500 border border-dashed border-slate-300 rounded-lg">
          No product disputes found for this filter.
        </div>
      ) : (
        <div className="border border-slate-200 rounded-lg overflow-x-auto bg-white">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="p-3">Dispute #</th>
                <th className="p-3">Salon</th>
                <th className="p-3">Invoice</th>
                <th className="p-3">Reason</th>
                <th className="p-3">Submitted</th>
                <th className="p-3">Photo Evidence</th>
                <th className="p-3">Status</th>
                <th className="p-3">Credit Note</th>
                <th className="p-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {disputes.map((d) => (
                <tr key={d.id} className="hover:bg-slate-50/50">
                  <td className="p-3 font-mono font-bold text-slate-900">{d.dispute_number}</td>
                  <td className="p-3 font-semibold text-slate-900">{d.salon_name ?? d.salon_id.slice(0, 8)}</td>
                  <td className="p-3 font-mono text-slate-700">{d.invoice_number ?? d.invoice_id.slice(0, 8)}</td>
                  <td className="p-3 capitalize">{d.reason.replace("_", " ")}</td>
                  <td className="p-3 text-slate-500">{when(d.created_at)}</td>
                  <td className="p-3">
                    {d.photo_urls && d.photo_urls.length > 0 ? (
                      <a
                        href={d.photo_urls[0]}
                        target="_blank"
                        rel="noreferrer"
                        className="text-blue-600 hover:underline font-medium"
                      >
                        View Photo ({d.photo_urls.length}) ↗
                      </a>
                    ) : (
                      <span className="text-slate-400">None</span>
                    )}
                  </td>
                  <td className="p-3">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${
                        d.status === "submitted"
                          ? "bg-amber-100 text-amber-800"
                          : d.status === "under_review"
                            ? "bg-blue-100 text-blue-800"
                            : d.status === "credit_approved"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-red-100 text-red-800"
                      }`}
                    >
                      {d.status.replace("_", " ").toUpperCase()}
                    </span>
                  </td>
                  <td className="p-3 font-mono">
                    {d.credit_note_number ? (
                      <span className="text-emerald-700 font-bold">
                        {d.credit_note_number} ({rupees(d.total_credited_paisa ?? 0)})
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="p-3">
                    <button
                      type="button"
                      onClick={() => handleOpenResolve(d)}
                      className="px-2.5 py-1 text-xs font-semibold rounded bg-slate-100 hover:bg-slate-200 text-slate-800"
                    >
                      Inspect & Resolve
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Inspection & Resolution Modal */}
      {selectedDispute && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-2xl rounded-lg bg-white p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">
                Dispute Review: {selectedDispute.dispute_number} (
                {selectedDispute.salon_name ?? selectedDispute.salon_id.slice(0, 8)})
              </h2>
              <button
                type="button"
                onClick={() => setSelectedDispute(null)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
                disabled={resolving}
              >
                ×
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-4 text-xs bg-slate-50 p-3 rounded border border-slate-200">
              <div>
                <span className="text-slate-500">Invoice:</span>{" "}
                <strong>{selectedDispute.invoice_number ?? selectedDispute.invoice_id}</strong>
              </div>
              <div>
                <span className="text-slate-500">Reason:</span>{" "}
                <strong className="capitalize">{selectedDispute.reason.replace("_", " ")}</strong>
              </div>
              <div>
                <span className="text-slate-500">Submitted:</span> {new Date(selectedDispute.created_at).toLocaleString()}
              </div>
              <div>
                <span className="text-slate-500">Current Status:</span>{" "}
                <span className="font-bold uppercase">{selectedDispute.status.replace("_", " ")}</span>
              </div>
              {selectedDispute.photo_urls && selectedDispute.photo_urls.length > 0 && (
                <div className="col-span-2 space-y-1">
                  <span className="text-slate-500">Photo Evidence:</span>{" "}
                  {selectedDispute.photo_urls.map((url: string, idx: number) => (
                    <a
                      key={url}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-blue-600 hover:underline font-semibold block"
                    >
                      Photo #{idx + 1}: {url} ↗
                    </a>
                  ))}
                </div>
              )}
              {selectedDispute.resolution_note && (
                <div className="col-span-2 text-slate-700 italic">
                  Resolution Note: &ldquo;{selectedDispute.resolution_note}&rdquo;
                </div>
              )}
            </div>

            <div className="mt-4">
              <h3 className="text-xs font-bold text-slate-700 mb-2">Disputed Line Items</h3>
              <table className="w-full text-left text-xs border border-slate-200 rounded">
                <thead className="bg-slate-100 text-slate-600">
                  <tr>
                    <th className="p-2">SKU Code</th>
                    <th className="p-2">Product Name</th>
                    <th className="p-2 text-center">Claim Qty</th>
                    <th className="p-2 text-right">Unit Price</th>
                    <th className="p-2 text-right">Claim Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(selectedDispute.lines ?? []).map((l: ProductDisputeLineRow) => (
                    <tr key={l.id ?? l.sku_id}>
                      <td className="p-2 font-mono font-semibold">{l.sku_code}</td>
                      <td className="p-2">
                        {l.product_name} ({l.variant})
                      </td>
                      <td className="p-2 text-center font-bold text-red-600">{l.disputed_qty}</td>
                      <td className="p-2 text-right">{rupees(l.unit_price_paisa)}</td>
                      <td className="p-2 text-right font-bold">
                        {rupees(l.line_total_paisa || l.disputed_qty * l.unit_price_paisa)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {resolveError && (
              <div className="mt-3 p-3 rounded bg-red-50 border border-red-200 text-xs text-red-700">{resolveError}</div>
            )}

            <form onSubmit={handleResolveSubmit} className="mt-6 space-y-4 border-t border-slate-200 pt-4">
              <h3 className="text-xs font-bold text-slate-800">Resolution Action</h3>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setResolutionAction("approve_credit")}
                  className={`p-2 text-xs font-semibold rounded border text-center transition-colors ${
                    resolutionAction === "approve_credit"
                      ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                      : "border-slate-200 bg-white text-slate-700"
                  }`}
                >
                  ✓ Approve Credit Note
                </button>
                <button
                  type="button"
                  onClick={() => setResolutionAction("investigate")}
                  className={`p-2 text-xs font-semibold rounded border text-center transition-colors ${
                    resolutionAction === "investigate"
                      ? "border-blue-600 bg-blue-50 text-blue-800"
                      : "border-slate-200 bg-white text-slate-700"
                  }`}
                >
                  ⏳ Mark Under Review
                </button>
                <button
                  type="button"
                  onClick={() => setResolutionAction("reject")}
                  className={`p-2 text-xs font-semibold rounded border text-center transition-colors ${
                    resolutionAction === "reject"
                      ? "border-red-600 bg-red-50 text-red-800"
                      : "border-slate-200 bg-white text-slate-700"
                  }`}
                >
                  ✕ Reject Dispute
                </button>
              </div>

              {resolutionAction === "approve_credit" && (
                <div>
                  <label htmlFor="approved-amount" className="block text-xs font-semibold text-slate-700 mb-1">
                    Credit Note Amount (PKR Rupees)
                  </label>
                  <input
                    id="approved-amount"
                    type="number"
                    step="0.01"
                    min={1}
                    value={approvedAmountRupees}
                    onChange={(e) => setApprovedAmountRupees(e.target.value)}
                    required
                    disabled={resolving}
                    className="w-full text-xs rounded border border-slate-300 p-2"
                  />
                  {Number(approvedAmountRupees) * 100 > HIGH_VALUE_THRESHOLD_PAISA && (
                    <div className="mt-2 p-2.5 rounded bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
                      <strong>Zero-Trust Financial Authority:</strong> Credit note exceeds Rs 10,000. Verified under Owner AAL2
                      session.
                    </div>
                  )}
                </div>
              )}

              <div>
                <label htmlFor="resolution-notes" className="block text-xs font-semibold text-slate-700 mb-1">
                  Resolution Notes {resolutionAction === "reject" ? "(Mandatory)" : "(Optional)"}
                </label>
                <textarea
                  id="resolution-notes"
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  rows={2}
                  maxLength={500}
                  required={resolutionAction === "reject"}
                  placeholder="e.g. Courier confirmed damaged box on delivery; issued credit note against invoice."
                  disabled={resolving}
                  className="w-full text-xs rounded border border-slate-300 p-2"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedDispute(null)}
                  disabled={resolving}
                  className="px-4 py-2 text-xs font-semibold rounded border border-slate-300 text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resolving}
                  className={`px-4 py-2 text-xs font-semibold rounded text-white ${
                    resolutionAction === "approve_credit"
                      ? "bg-emerald-600 hover:bg-emerald-700"
                      : resolutionAction === "reject"
                        ? "bg-red-600 hover:bg-red-700"
                        : "bg-blue-600 hover:bg-blue-700"
                  }`}
                >
                  {resolving ? "Processing..." : "Confirm Resolution"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
