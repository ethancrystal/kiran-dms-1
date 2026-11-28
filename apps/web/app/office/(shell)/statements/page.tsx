"use client";
import { useCallback, useEffect, useState } from "react";
import { Notice } from "@/components/notice";
import { Loading } from "@/components/page-state";
import { rupees } from "@/lib/money";
import { rpc } from "@/lib/rpc";
import { when } from "@/lib/time";

type StatementSummary = {
  statement_id: string;
  statement_number: string;
  salon_id: string;
  salon_name: string;
  area_name: string;
  period_start: string;
  period_end: string;
  opening_balance_paisa: number;
  invoiced_paisa: number;
  payments_paisa: number;
  credit_notes_paisa: number;
  reversals_paisa: number;
  closing_balance_paisa: number;
  unpaid_installments_count: number;
  disputed: boolean;
  disputes_count: number;
  generated_at: string;
};

type StatementDetail = {
  statement_id: string;
  statement_number: string;
  salon_id: string;
  salon_name: string;
  area_name: string;
  period_start: string;
  period_end: string;
  opening_balance_paisa: number;
  invoiced_paisa: number;
  payments_paisa: number;
  credit_notes_paisa: number;
  reversals_paisa: number;
  closing_balance_paisa: number;
  unpaid_installments_count: number;
  disputed: boolean;
  generated_at: string;
  entries: Array<{
    date: string;
    type: string;
    ref_no: string;
    description: string;
    amount_paisa: number;
    direction: "debit" | "credit";
  }>;
  upcoming_installments: Array<{
    installment_id: string;
    invoice_number: string;
    seq: number;
    of_count: number;
    due_on: string;
    amount_due_paisa: number;
    remaining_paisa: number;
    status: string;
  }>;
  disputes: Array<{
    dispute_id: string;
    reason: string;
    status: "open" | "under_review" | "resolved" | "rejected";
    resolution_note: string | null;
    resolved_at: string | null;
    created_at: string;
  }>;
};

type ReconciliationRow = {
  salon_id: string;
  salon_name: string;
  area_name: string;
  live_balance_paisa: number;
  installment_sum_paisa: number;
  last_statement_number: string | null;
  last_statement_date: string | null;
  last_statement_closing_paisa: number;
  is_reconciled: boolean;
  discrepancy_paisa: number;
};

export default function MonthlyStatementsPage() {
  const [statements, setStatements] = useState<StatementSummary[]>([]);
  const [reconciliations, setReconciliations] = useState<ReconciliationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Tab view
  const [tab, setTab] = useState<"statements" | "reconciliation">("statements");

  // Filters
  const [filterDisputed, setFilterDisputed] = useState(false);
  const [selectedStatementId, setSelectedStatementId] = useState<string | null>(null);
  const [detail, setDetail] = useState<StatementDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Generation Modal
  const [showGenModal, setShowGenModal] = useState(false);
  const [periodStart, setPeriodStart] = useState(() => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - 1);
    return d.toISOString().split("T")[0];
  });
  const [periodEnd, setPeriodEnd] = useState(() => {
    const d = new Date();
    d.setDate(0);
    return d.toISOString().split("T")[0];
  });
  const [generating, setGenerating] = useState(false);

  // Dispute Resolution Modal
  const [disputeModal, setDisputeModal] = useState<{
    disputeId: string;
    status: "resolved" | "rejected";
    salonName: string;
    reason: string;
  } | null>(null);
  const [resolutionNote, setResolutionNote] = useState("");
  const [resolvingDispute, setResolvingDispute] = useState(false);
  const [disputeError, setDisputeError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [stmts, recons] = await Promise.all([
        rpc<StatementSummary[]>("office_get_salon_statements", {
          p_disputed_only: filterDisputed,
        }),
        rpc<ReconciliationRow[]>("office_reconcile_all_statements"),
      ]);
      setStatements(stmts ?? []);
      setReconciliations(recons ?? []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [filterDisputed]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const loadDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    try {
      const data = await rpc<StatementDetail>("salon_get_statement_detail", { p_statement_id: id });
      setDetail(data);
      setSelectedStatementId(id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setError(null);
    setNotice(null);
    try {
      const res = await rpc<{
        statements_generated: number;
        total_invoiced_paisa: number;
        total_payments_paisa: number;
        total_closing_paisa: number;
      }>("office_generate_salon_statements", {
        p_period_start: periodStart,
        p_period_end: periodEnd,
      });
      setNotice(
        `Generated ${res.statements_generated} statements (Total Invoiced: ${rupees(Number(res.total_invoiced_paisa))}, Collected: ${rupees(Number(res.total_payments_paisa))})`,
      );
      setShowGenModal(false);
      await loadData();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGenerating(false);
    }
  };

  const handleOpenDisputeModal = (disputeId: string, status: "resolved" | "rejected", salonName: string, reason: string) => {
    setDisputeModal({ disputeId, status, salonName, reason });
    setResolutionNote("");
    setDisputeError(null);
  };

  const handleResolveDisputeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeModal || !resolutionNote.trim()) return;
    setResolvingDispute(true);
    setDisputeError(null);
    try {
      await rpc("office_resolve_statement_dispute", {
        p_dispute_id: disputeModal.disputeId,
        p_status: disputeModal.status,
        p_resolution_note: resolutionNote.trim(),
      });
      setNotice(`Dispute marked as ${disputeModal.status}.`);
      setDisputeModal(null);
      if (selectedStatementId) {
        await loadDetail(selectedStatementId);
      }
      await loadData();
    } catch (e) {
      setDisputeError((e as Error).message);
    } finally {
      setResolvingDispute(false);
    }
  };

  const unreconciledCount = reconciliations.filter((r) => !r.is_reconciled).length;
  const disputedCount = statements.filter((s) => s.disputed).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold">Monthly Statements & Reconciliation</h1>
          <p className="text-sm text-muted-foreground">
            Mahana Hisaab Kitaab · Automated ledger statement generation, disputes and balance reconciliation
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-primary" onClick={() => setShowGenModal(true)}>
            Generate Monthly Statements
          </button>
        </div>
      </div>

      {notice && <Notice tone="success">{notice}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}

      {/* Navigation tabs */}
      <div className="flex border-b border-border gap-4">
        <button
          type="button"
          onClick={() => setTab("statements")}
          className={`pb-2 px-1 text-sm font-medium border-b-2 transition-colors ${
            tab === "statements"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          Statements ({statements.length})
          {disputedCount > 0 && (
            <span className="ml-2 px-2 py-0.5 text-xs bg-red-100 text-red-800 rounded-full font-bold">
              {disputedCount} Disputed
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab("reconciliation")}
          className={`pb-2 px-1 text-sm font-medium border-b-2 transition-colors ${
            tab === "reconciliation"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          Integrity Reconciliation ({reconciliations.length})
          {unreconciledCount > 0 && (
            <span className="ml-2 px-2 py-0.5 text-xs bg-amber-100 text-amber-800 rounded-full font-bold">
              {unreconciledCount} Discrepancies
            </span>
          )}
        </button>
      </div>

      {loading ? (
        <Loading />
      ) : tab === "statements" ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={filterDisputed}
                  onChange={(e) => setFilterDisputed(e.target.checked)}
                  className="rounded border-border"
                />
                Show disputed statements only ({disputedCount})
              </label>
            </div>

            {statements.length === 0 ? (
              <div className="text-sm text-muted-foreground py-8 text-center border border-border rounded-lg">
                No statements found for the selected filter.
              </div>
            ) : (
              <div className="border border-border rounded-lg overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-muted/50 text-muted-foreground border-b border-border">
                    <tr>
                      <th className="p-3">Statement #</th>
                      <th className="p-3">Salon & Area</th>
                      <th className="p-3">Period</th>
                      <th className="p-3 text-right">Opening</th>
                      <th className="p-3 text-right">Invoiced</th>
                      <th className="p-3 text-right">Payments</th>
                      <th className="p-3 text-right">Closing</th>
                      <th className="p-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {statements.map((s) => (
                      <tr
                        key={s.statement_id}
                        onClick={() => void loadDetail(s.statement_id)}
                        className={`hover:bg-muted/30 cursor-pointer transition-colors ${
                          selectedStatementId === s.statement_id ? "bg-muted/50 font-medium" : ""
                        }`}
                      >
                        <td className="p-3 font-mono text-xs font-semibold">{s.statement_number}</td>
                        <td className="p-3">
                          <div className="font-medium">{s.salon_name}</div>
                          <div className="text-xs text-muted-foreground">{s.area_name}</div>
                        </td>
                        <td className="p-3 text-xs whitespace-nowrap">
                          {s.period_start} to {s.period_end}
                        </td>
                        <td className="p-3 text-right">{rupees(Number(s.opening_balance_paisa))}</td>
                        <td className="p-3 text-right text-emerald-700">+{rupees(Number(s.invoiced_paisa))}</td>
                        <td className="p-3 text-right text-blue-700">-{rupees(Number(s.payments_paisa))}</td>
                        <td className="p-3 text-right font-bold">{rupees(Number(s.closing_balance_paisa))}</td>
                        <td className="p-3 text-center">
                          {s.disputed ? (
                            <span className="inline-block px-2 py-0.5 text-xs rounded bg-red-100 text-red-800 font-bold">
                              Yeh ghalat hai ({s.disputes_count})
                            </span>
                          ) : (
                            <span className="inline-block px-2 py-0.5 text-xs rounded bg-green-100 text-green-800">
                              Reconciled
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Statement Detail Drawer / Panel */}
          <div className="border border-border rounded-lg p-5 bg-card space-y-4">
            <h2 className="text-lg font-bold">Statement Detail</h2>
            {detailLoading ? (
              <Loading />
            ) : !detail ? (
              <div className="text-sm text-muted-foreground py-10 text-center">
                Select a statement to inspect entries, dispute history, and upcoming installments schedule.
              </div>
            ) : (
              <div className="space-y-4 text-sm">
                <div className="p-3 bg-muted/40 rounded border border-border space-y-1">
                  <div className="flex justify-between items-center">
                    <span className="font-mono font-bold text-base">{detail.statement_number}</span>
                    {detail.disputed ? (
                      <span className="text-xs px-2 py-0.5 bg-red-100 text-red-800 rounded font-semibold">Disputed</span>
                    ) : (
                      <span className="text-xs px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded">Clean</span>
                    )}
                  </div>
                  <div className="font-medium text-base">{detail.salon_name}</div>
                  <div className="text-xs text-muted-foreground">
                    {detail.area_name} · Generated {when(detail.generated_at)}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Period: {detail.period_start} to {detail.period_end}
                  </div>
                </div>

                {/* Balance summary */}
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2 border border-border rounded bg-muted/20">
                    <div className="text-muted-foreground">Pichla Baqaya (Opening)</div>
                    <div className="font-bold text-sm">{rupees(Number(detail.opening_balance_paisa))}</div>
                  </div>
                  <div className="p-2 border border-border rounded bg-muted/20">
                    <div className="text-muted-foreground">Naya Bill (Invoiced)</div>
                    <div className="font-bold text-sm text-emerald-700">+{rupees(Number(detail.invoiced_paisa))}</div>
                  </div>
                  <div className="p-2 border border-border rounded bg-muted/20">
                    <div className="text-muted-foreground">Wasooli (Payments)</div>
                    <div className="font-bold text-sm text-blue-700">-{rupees(Number(detail.payments_paisa))}</div>
                  </div>
                  <div className="p-2 border border-border rounded bg-muted/20">
                    <div className="text-muted-foreground">Abhi Ka Baqaya (Closing)</div>
                    <div className="font-bold text-sm text-foreground">{rupees(Number(detail.closing_balance_paisa))}</div>
                  </div>
                </div>

                {/* Disputes Section */}
                {detail.disputes && detail.disputes.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="font-bold text-xs uppercase tracking-wider text-muted-foreground">
                      Disputes (Yeh Ghalat Hai)
                    </h3>
                    {detail.disputes.map((disp) => (
                      <div
                        key={disp.dispute_id}
                        className={`p-3 rounded border text-xs space-y-1 ${
                          disp.status === "open"
                            ? "border-red-300 bg-red-50/50"
                            : disp.status === "resolved"
                              ? "border-green-300 bg-green-50/50"
                              : "border-border bg-muted/20"
                        }`}
                      >
                        <div className="flex justify-between items-center">
                          <span className="font-semibold uppercase text-[10px]">{disp.status}</span>
                          <span className="text-muted-foreground">{when(disp.created_at)}</span>
                        </div>
                        <div className="font-medium text-foreground">"{disp.reason}"</div>
                        {disp.resolution_note && <div className="text-muted-foreground italic">Note: {disp.resolution_note}</div>}
                        {disp.status === "open" && (
                          <div className="pt-2 flex gap-2">
                            <button
                              type="button"
                              onClick={() => handleOpenDisputeModal(disp.dispute_id, "resolved", detail.salon_name, disp.reason)}
                              className="px-2 py-1 text-xs bg-emerald-600 text-white rounded hover:bg-emerald-700"
                            >
                              Resolve
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenDisputeModal(disp.dispute_id, "rejected", detail.salon_name, disp.reason)}
                              className="px-2 py-1 text-xs bg-rose-600 text-white rounded hover:bg-rose-700"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Entries table */}
                <div className="space-y-2">
                  <h3 className="font-bold text-xs uppercase tracking-wider text-muted-foreground">Period Entries</h3>
                  <div className="border border-border rounded max-h-48 overflow-y-auto divide-y divide-border text-xs">
                    {detail.entries.length === 0 ? (
                      <div className="p-3 text-muted-foreground text-center">No transactions in period</div>
                    ) : (
                      detail.entries.map((e) => (
                        <div
                          key={`entry-${e.ref_no}-${e.date}-${e.type}-${e.direction}-${e.amount_paisa}`}
                          className="p-2 flex justify-between items-center"
                        >
                          <div>
                            <div className="font-medium">{e.description}</div>
                            <div className="text-[10px] text-muted-foreground font-mono">
                              {e.date} · Ref: {e.ref_no}
                            </div>
                          </div>
                          <div className={`font-semibold ${e.direction === "debit" ? "text-emerald-700" : "text-blue-700"}`}>
                            {e.direction === "debit" ? "+" : "-"}
                            {rupees(Number(e.amount_paisa))}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Upcoming installments */}
                <div className="space-y-2">
                  <h3 className="font-bold text-xs uppercase tracking-wider text-muted-foreground">
                    Aainda Qistain (Upcoming Installments)
                  </h3>
                  <div className="border border-border rounded max-h-40 overflow-y-auto divide-y divide-border text-xs">
                    {detail.upcoming_installments.length === 0 ? (
                      <div className="p-3 text-muted-foreground text-center">No outstanding installments</div>
                    ) : (
                      detail.upcoming_installments.map((inst) => (
                        <div key={inst.installment_id} className="p-2 flex justify-between items-center">
                          <div>
                            <div className="font-medium">
                              Invoice {inst.invoice_number} (Qist {inst.seq}/{inst.of_count})
                            </div>
                            <div className="text-[10px] text-muted-foreground">Due: {inst.due_on}</div>
                          </div>
                          <div className="font-bold">{rupees(Number(inst.remaining_paisa))}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Reconciliation View */
        <div className="space-y-4">
          <div className="border border-border rounded-lg overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-muted/50 text-muted-foreground border-b border-border">
                <tr>
                  <th className="p-3">Salon & Area</th>
                  <th className="p-3 text-right">Live Ledger Balance</th>
                  <th className="p-3 text-right">Unpaid Installments Sum</th>
                  <th className="p-3">Last Statement</th>
                  <th className="p-3 text-right">Statement Closing</th>
                  <th className="p-3 text-right">Discrepancy</th>
                  <th className="p-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {reconciliations.map((r) => (
                  <tr key={r.salon_id} className={`hover:bg-muted/30 ${!r.is_reconciled ? "bg-amber-50/40" : ""}`}>
                    <td className="p-3">
                      <div className="font-medium">{r.salon_name}</div>
                      <div className="text-xs text-muted-foreground">{r.area_name}</div>
                    </td>
                    <td className="p-3 text-right font-bold">{rupees(Number(r.live_balance_paisa))}</td>
                    <td className="p-3 text-right">{rupees(Number(r.installment_sum_paisa))}</td>
                    <td className="p-3 text-xs font-mono">
                      {r.last_statement_number ? (
                        <div>
                          <div>{r.last_statement_number}</div>
                          <div className="text-muted-foreground">{r.last_statement_date}</div>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">None generated</span>
                      )}
                    </td>
                    <td className="p-3 text-right">
                      {r.last_statement_number ? rupees(Number(r.last_statement_closing_paisa)) : "-"}
                    </td>
                    <td className="p-3 text-right font-bold">
                      {r.discrepancy_paisa > 0 ? (
                        <span className="text-rose-600">{rupees(Number(r.discrepancy_paisa))}</span>
                      ) : (
                        <span className="text-emerald-600">0</span>
                      )}
                    </td>
                    <td className="p-3 text-center">
                      {r.is_reconciled ? (
                        <span className="px-2 py-0.5 text-xs rounded bg-emerald-100 text-emerald-800 font-semibold">
                          Reconciled
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 text-xs rounded bg-rose-100 text-rose-800 font-bold">Discrepancy</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Generate Statements Modal */}
      {showGenModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-card border border-border rounded-lg p-6 max-w-md w-full space-y-4">
            <h2 className="text-lg font-bold">Generate Monthly Statements</h2>
            <p className="text-xs text-muted-foreground">
              Computes opening balance, all period transactions (invoices, payments, credit notes, reversals), and closing
              balances for all active salons.
            </p>
            <form onSubmit={handleGenerate} className="space-y-4 text-sm">
              <div>
                <label htmlFor="gen-period-start" className="block text-xs font-medium mb-1">
                  Period Start Date
                </label>
                <input
                  id="gen-period-start"
                  type="date"
                  value={periodStart}
                  onChange={(e) => setPeriodStart(e.target.value)}
                  className="w-full p-2 border border-border rounded bg-background"
                  required
                />
              </div>
              <div>
                <label htmlFor="gen-period-end" className="block text-xs font-medium mb-1">
                  Period End Date
                </label>
                <input
                  id="gen-period-end"
                  type="date"
                  value={periodEnd}
                  onChange={(e) => setPeriodEnd(e.target.value)}
                  className="w-full p-2 border border-border rounded bg-background"
                  required
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowGenModal(false)}
                  className="px-4 py-2 border border-border rounded hover:bg-muted"
                >
                  Cancel
                </button>
                <button type="submit" disabled={generating} className="btn btn-primary">
                  {generating ? "Generating..." : "Generate Statements"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dispute Resolution Modal */}
      {disputeModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-card border border-border rounded-lg p-6 max-w-md w-full space-y-4 shadow-xl">
            <h2 className="text-lg font-bold">{disputeModal.status === "resolved" ? "Resolve Dispute" : "Reject Dispute"}</h2>
            <div className="text-xs space-y-1 p-3 bg-muted/40 rounded border border-border">
              <div className="text-muted-foreground">
                Salon: <span className="font-medium text-foreground">{disputeModal.salonName}</span>
              </div>
              <div className="text-muted-foreground">
                Claim: <span className="font-medium text-foreground">"{disputeModal.reason}"</span>
              </div>
            </div>
            {disputeError && <Notice tone="error">{disputeError}</Notice>}
            <form onSubmit={handleResolveDisputeSubmit} className="space-y-4 text-sm">
              <div>
                <label htmlFor="dispute-resolution-note" className="block text-xs font-medium mb-1">
                  Resolution Note <span className="text-rose-600">*</span>
                </label>
                <textarea
                  id="dispute-resolution-note"
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  placeholder={`Explain why this dispute is being marked as ${disputeModal.status}...`}
                  rows={3}
                  className="w-full p-2 border border-border rounded bg-background text-sm"
                  required
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDisputeModal(null)}
                  disabled={resolvingDispute}
                  className="px-4 py-2 border border-border rounded hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resolvingDispute || !resolutionNote.trim()}
                  className={`btn ${
                    disputeModal.status === "resolved"
                      ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                      : "bg-rose-600 hover:bg-rose-700 text-white"
                  }`}
                >
                  {resolvingDispute
                    ? "Submitting..."
                    : disputeModal.status === "resolved"
                      ? "Confirm Resolution"
                      : "Confirm Rejection"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
