"use client";
import type { ReconciliationCandidateResult, ReconciliationCandidateRow } from "@kiran/shared";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { ListState } from "@/components/confirm-action";
import { parseCsvStatement } from "@/lib/bank-parser";
import { rupees } from "@/lib/money";
import { rpc } from "@/lib/rpc";
import { when } from "@/lib/time";

type ReconSummary = {
  import_id: string;
  bank_account_name: string;
  statement_period_start: string;
  statement_period_end: string;
  total_lines: number;
  matched_lines: number;
  unmatched_lines: number;
  ignored_lines: number;
  matched_amount_paisa: number;
  unmatched_amount_paisa: number;
  created_at: string;
};

type StatementLine = {
  line_id: string;
  import_id: string;
  line_number: number;
  transaction_date: string;
  value_date: string | null;
  description: string;
  reference_no: string | null;
  debit_paisa: number;
  credit_paisa: number;
  balance_paisa: number | null;
  match_status: "unmatched" | "auto_matched" | "manual_matched" | "ignored";
  matched_payment_id: string | null;
  matched_deposit_id: string | null;
  match_note: string | null;
  matched_at: string | null;
};

export default function BankReconciliation() {
  const [summaries, setSummaries] = useState<ReconSummary[]>([]);
  const [selectedImportId, setSelectedImportId] = useState<string | null>(null);
  const [lines, setLines] = useState<StatementLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [linesLoading, setLinesLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Line filtering & search state
  const [lineFilter, setLineFilter] = useState<"all" | "unmatched" | "matched" | "credits" | "debits">("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Import form state
  const [bankName, setBankName] = useState("Meezan Bank - Main Collection");
  const [accountNo, setAccountNo] = useState("PK00MEZN0012345678901234");
  const [csvContent, setCsvContent] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Candidate matching state (Maker != Checker H-12)
  const [expandedLineId, setExpandedLineId] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<ReconciliationCandidateRow[]>([]);
  const [candidatesLoading, setCandidatesLoading] = useState(false);
  const [matchingCandidateId, setMatchingCandidateId] = useState<string | null>(null);

  // Parsed CSV preview
  const parsedPreview = useMemo(() => {
    if (!csvContent.trim()) return null;
    try {
      return parseCsvStatement(csvContent);
    } catch {
      return null;
    }
  }, [csvContent]);

  const toggleCandidates = async (lineId: string) => {
    if (expandedLineId === lineId) {
      setExpandedLineId(null);
      setCandidates([]);
      return;
    }
    setExpandedLineId(lineId);
    setCandidatesLoading(true);
    setError(null);
    try {
      const res = await rpc<ReconciliationCandidateResult>("office_find_reconciliation_candidates", {
        p_line_id: lineId,
      });
      setCandidates(res?.candidates ?? []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCandidatesLoading(false);
    }
  };

  const handleMatchCandidate = async (lineId: string, candidate: ReconciliationCandidateRow) => {
    setMatchingCandidateId(candidate.candidate_id);
    setError(null);
    setNotice(null);
    try {
      await rpc("office_match_statement_line", {
        p_line_id: lineId,
        p_payment_id: candidate.candidate_type === "payment" ? candidate.candidate_id : null,
        p_deposit_id: candidate.candidate_type === "deposit" ? candidate.candidate_id : null,
        p_notes: `Manual reconciliation with ${candidate.entity_name} (${candidate.score_reason})`,
      });
      setNotice(`Successfully matched line to ${candidate.entity_name}!`);
      setExpandedLineId(null);
      setCandidates([]);
      if (selectedImportId) await loadLines(selectedImportId);
      await loadSummaries();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setMatchingCandidateId(null);
    }
  };

  const loadSummaries = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await rpc<ReconSummary[]>("office_reconciliation_summary");
      setSummaries(data ?? []);
      if (data && data.length > 0 && !selectedImportId) {
        setSelectedImportId(data[0].import_id);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [selectedImportId]);

  const loadLines = useCallback(async (importId: string) => {
    setLinesLoading(true);
    try {
      const data = await rpc<StatementLine[]>("office_list_statement_lines", { p_import_id: importId });
      setLines(data ?? []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLinesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummaries();
  }, [loadSummaries]);

  useEffect(() => {
    if (selectedImportId) {
      void loadLines(selectedImportId);
    }
  }, [selectedImportId, loadLines]);

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvContent.trim()) {
      setError("Please paste CSV data or choose a bank statement file.");
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await rpc<{ import_id: string; total_lines: number; auto_matched_lines: number }>(
        "office_import_bank_statement",
        {
          p_bank_account_name: bankName.trim(),
          p_account_number: accountNo.trim(),
          p_file_name: "statement-upload.csv",
          p_csv_content: csvContent,
        },
      );
      setNotice(`Statement imported successfully! Total lines: ${res.total_lines}, Auto-matched: ${res.auto_matched_lines}`);
      setCsvContent("");
      await loadSummaries();
      if (res.import_id) {
        setSelectedImportId(res.import_id);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleIgnore = async (lineId: string) => {
    const reason = window.prompt("Reason for ignoring (e.g. Bank charges, Tax deduction, Non-DMS transaction):");
    if (!reason) return;
    try {
      await rpc("office_ignore_statement_line", { p_line_id: lineId, p_reason: reason });
      setNotice("Statement line marked as ignored.");
      if (selectedImportId) await loadLines(selectedImportId);
      await loadSummaries();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleUnmatch = async (lineId: string) => {
    if (!window.confirm("Are you sure you want to unmatch this statement line?")) return;
    try {
      await rpc("office_unmatch_statement_line", { p_line_id: lineId });
      setNotice("Statement line unmatched.");
      if (selectedImportId) await loadLines(selectedImportId);
      await loadSummaries();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <>
      <h1>Bank Reconciliation (بینک کھاتہ موازنہ)</h1>
      <p className="muted">
        Upload bank statement CSVs to automatically verify customer bank transfers and cash deposits against real bank records.
        Lines match by exact amount and date window (±3 days).
      </p>

      {notice && <output className="ok">{notice}</output>}
      {error && <output className="error">{error}</output>}

      <section style={{ marginBottom: "2rem", border: "1px solid #e2e8f0", padding: "1.25rem", borderRadius: "8px" }}>
        <h2>Upload Bank Statement (CSV)</h2>
        <form onSubmit={handleImport}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "1rem" }}>
            <div>
              <label htmlFor="bankName">Bank Account Name</label>
              <input id="bankName" type="text" value={bankName} onChange={(e) => setBankName(e.target.value)} required />
            </div>
            <div>
              <label htmlFor="accountNo">Account Number / IBAN</label>
              <input id="accountNo" type="text" value={accountNo} onChange={(e) => setAccountNo(e.target.value)} />
            </div>
          </div>
          <div style={{ marginBottom: "1rem" }}>
            <label htmlFor="csvContent">
              CSV Content (Headers: <code>Date, Description, Reference, Debit, Credit, Balance</code>)
            </label>
            <textarea
              id="csvContent"
              rows={4}
              placeholder="Date,Description,Reference,Debit,Credit,Balance&#10;2026-11-28,FT from Gul Ahmed Salon,FT-987123,0,15000.00,115000.00&#10;2026-11-28,Cash Deposit Meezan Branch,DEP-001,0,50000.00,165000.00"
              value={csvContent}
              onChange={(e) => setCsvContent(e.target.value)}
              style={{ width: "100%", fontFamily: "monospace" }}
            />
          </div>

          {parsedPreview && (
            <div
              style={{
                padding: "0.75rem",
                backgroundColor: "#f8fafc",
                border: "1px solid #cbd5e1",
                borderRadius: "6px",
                marginBottom: "1rem",
                fontSize: "0.85rem",
              }}
            >
              <div style={{ fontWeight: 600, color: "#0f172a", marginBottom: "0.25rem" }}>
                Statement Preview ({parsedPreview.length} lines parsed)
              </div>
              <div style={{ color: "#334155" }}>
                Total Inflow (Deposits):{" "}
                <strong style={{ color: "#16a34a" }}>{rupees(parsedPreview.reduce((acc, l) => acc + l.creditPaisa, 0))}</strong> |
                Total Outflow (Withdrawals):{" "}
                <strong style={{ color: "#dc2626" }}>{rupees(parsedPreview.reduce((acc, l) => acc + l.debitPaisa, 0))}</strong>
              </div>
              <div style={{ fontSize: "0.75rem", color: "#64748b", marginTop: "0.25rem" }}>
                Channels detected: IBFT, 1LINK, Branch Cash Deposits, and Bank Fees.
              </div>
            </div>
          )}

          <button type="submit" disabled={submitting}>
            {submitting ? "Processing Statement..." : "Import & Auto-Match Statement"}
          </button>
        </form>
      </section>

      <h2>Statement Imports History</h2>
      <ListState loading={loading} error={null} empty={summaries.length === 0} emptyText="No bank statements imported yet." />

      {!loading && summaries.length > 0 && (
        <div style={{ marginBottom: "1.5rem" }}>
          <table>
            <thead>
              <tr>
                <th>Bank Account</th>
                <th>Period</th>
                <th>Total Lines</th>
                <th>Matched</th>
                <th>Unmatched</th>
                <th>Ignored</th>
                <th>Matched Amount</th>
                <th>Import Date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {summaries.map((s) => (
                <tr
                  key={s.import_id}
                  style={{
                    backgroundColor: selectedImportId === s.import_id ? "#f1f5f9" : "transparent",
                    fontWeight: selectedImportId === s.import_id ? "bold" : "normal",
                  }}
                >
                  <td data-label="Bank">{s.bank_account_name}</td>
                  <td data-label="Period">
                    {s.statement_period_start} to {s.statement_period_end}
                  </td>
                  <td data-label="Total">{s.total_lines}</td>
                  <td data-label="Matched" style={{ color: "#16a34a" }}>
                    {s.matched_lines}
                  </td>
                  <td data-label="Unmatched" style={{ color: s.unmatched_lines > 0 ? "#dc2626" : "#64748b" }}>
                    {s.unmatched_lines}
                  </td>
                  <td data-label="Ignored">{s.ignored_lines}</td>
                  <td data-label="Amount">{rupees(s.matched_amount_paisa)}</td>
                  <td data-label="Date">{when(s.created_at)}</td>
                  <td>
                    <button
                      type="button"
                      onClick={() => setSelectedImportId(s.import_id)}
                      disabled={selectedImportId === s.import_id}
                    >
                      {selectedImportId === s.import_id ? "Viewing" : "View Lines"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedImportId && (
        <section style={{ marginTop: "2rem" }}>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-3">
            <h3>Statement Lines Breakdown</h3>

            {/* Quick Search Input */}
            <div className="flex items-center space-x-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search description / ref..."
                className="text-xs p-1.5 border rounded border-slate-300 w-48"
              />
              {searchQuery && (
                <button type="button" onClick={() => setSearchQuery("")} className="text-xs text-slate-500 hover:text-slate-800">
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Filter Pills Toolbar */}
          <div className="flex flex-wrap gap-2 mb-3">
            <button
              type="button"
              onClick={() => setLineFilter("all")}
              className={`px-2.5 py-1 text-xs rounded-full font-medium ${
                lineFilter === "all" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              All ({lines.length})
            </button>
            <button
              type="button"
              onClick={() => setLineFilter("unmatched")}
              className={`px-2.5 py-1 text-xs rounded-full font-medium ${
                lineFilter === "unmatched" ? "bg-red-700 text-white" : "bg-red-50 text-red-700 hover:bg-red-100"
              }`}
            >
              Unmatched ({lines.filter((l) => l.match_status === "unmatched").length})
            </button>
            <button
              type="button"
              onClick={() => setLineFilter("matched")}
              className={`px-2.5 py-1 text-xs rounded-full font-medium ${
                lineFilter === "matched" ? "bg-emerald-700 text-white" : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
              }`}
            >
              Matched ({lines.filter((l) => l.match_status === "auto_matched" || l.match_status === "manual_matched").length})
            </button>
            <button
              type="button"
              onClick={() => setLineFilter("credits")}
              className={`px-2.5 py-1 text-xs rounded-full font-medium ${
                lineFilter === "credits" ? "bg-blue-700 text-white" : "bg-blue-50 text-blue-700 hover:bg-blue-100"
              }`}
            >
              Deposits (Cr) ({lines.filter((l) => l.credit_paisa > 0).length})
            </button>
            <button
              type="button"
              onClick={() => setLineFilter("debits")}
              className={`px-2.5 py-1 text-xs rounded-full font-medium ${
                lineFilter === "debits" ? "bg-purple-700 text-white" : "bg-purple-50 text-purple-700 hover:bg-purple-100"
              }`}
            >
              Withdrawals (Dr) ({lines.filter((l) => l.debit_paisa > 0).length})
            </button>
          </div>

          <ListState loading={linesLoading} error={null} empty={lines.length === 0} emptyText="No lines in this statement." />
          {!linesLoading && lines.length > 0 && (
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Date</th>
                  <th>Description</th>
                  <th>Reference</th>
                  <th>Deposit (Cr)</th>
                  <th>Withdrawal (Dr)</th>
                  <th>Status</th>
                  <th>Matched Record</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {lines
                  .filter((l) => {
                    if (lineFilter === "unmatched") return l.match_status === "unmatched";
                    if (lineFilter === "matched") return l.match_status === "auto_matched" || l.match_status === "manual_matched";
                    if (lineFilter === "credits") return l.credit_paisa > 0;
                    if (lineFilter === "debits") return l.debit_paisa > 0;
                    return true;
                  })
                  .filter((l) => {
                    if (!searchQuery.trim()) return true;
                    const q = searchQuery.toLowerCase();
                    return (
                      l.description.toLowerCase().includes(q) || (l.reference_no && l.reference_no.toLowerCase().includes(q))
                    );
                  })
                  .map((l) => (
                    <Fragment key={l.line_id}>
                      <tr>
                        <td data-label="#">{l.line_number}</td>
                        <td data-label="Date">{l.transaction_date}</td>
                        <td data-label="Description">{l.description}</td>
                        <td data-label="Ref">{l.reference_no ?? "—"}</td>
                        <td
                          data-label="Credit"
                          style={{
                            fontWeight: l.credit_paisa > 0 ? "bold" : "normal",
                            color: l.credit_paisa > 0 ? "#16a34a" : "inherit",
                          }}
                        >
                          {l.credit_paisa > 0 ? rupees(l.credit_paisa) : "—"}
                        </td>
                        <td data-label="Debit">{l.debit_paisa > 0 ? rupees(l.debit_paisa) : "—"}</td>
                        <td data-label="Status">
                          <span
                            style={{
                              padding: "2px 8px",
                              borderRadius: "4px",
                              fontSize: "0.85rem",
                              backgroundColor:
                                l.match_status === "auto_matched" || l.match_status === "manual_matched"
                                  ? "#dcfce7"
                                  : l.match_status === "ignored"
                                    ? "#f1f5f9"
                                    : "#fee2e2",
                              color:
                                l.match_status === "auto_matched" || l.match_status === "manual_matched"
                                  ? "#166534"
                                  : l.match_status === "ignored"
                                    ? "#475569"
                                    : "#991b1b",
                            }}
                          >
                            {l.match_status.replace("_", " ")}
                          </span>
                        </td>
                        <td data-label="Matched">
                          {l.matched_payment_id ? (
                            <span className="muted">Payment: {l.matched_payment_id.slice(0, 8)}...</span>
                          ) : null}
                          {l.matched_deposit_id ? (
                            <span className="muted">Bank Deposit: {l.matched_deposit_id.slice(0, 8)}...</span>
                          ) : null}
                          {l.match_note ? <span className="muted"> ({l.match_note})</span> : null}
                          {!l.matched_payment_id && !l.matched_deposit_id && !l.match_note ? "—" : null}
                        </td>
                        <td data-label="Actions">
                          {l.match_status !== "unmatched" ? (
                            <button type="button" onClick={() => handleUnmatch(l.line_id)} style={{ fontSize: "0.8rem" }}>
                              Unmatch
                            </button>
                          ) : (
                            <div style={{ display: "flex", gap: "0.5rem" }}>
                              <button
                                type="button"
                                onClick={() => void toggleCandidates(l.line_id)}
                                style={{
                                  fontSize: "0.8rem",
                                  backgroundColor: expandedLineId === l.line_id ? "#0f172a" : "#2563eb",
                                  color: "#ffffff",
                                }}
                              >
                                {expandedLineId === l.line_id ? "Close Matches" : "Find Match"}
                              </button>
                              <button type="button" onClick={() => handleIgnore(l.line_id)} style={{ fontSize: "0.8rem" }}>
                                Ignore
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                      {expandedLineId === l.line_id && (
                        <tr key={`${l.line_id}-candidates`}>
                          <td
                            colSpan={9}
                            style={{ backgroundColor: "#f8fafc", padding: "1rem", borderBottom: "2px solid #cbd5e1" }}
                          >
                            <div style={{ maxWidth: "900px", margin: "0 auto" }}>
                              <h4 style={{ margin: "0 0 0.5rem 0", fontSize: "0.95rem", color: "#0f172a" }}>
                                Potential Matching Transactions in Kiran DMS (امکانی مماثلت)
                              </h4>
                              {candidatesLoading ? (
                                <p className="muted" style={{ fontSize: "0.85rem" }}>
                                  Searching candidate payments and bank deposits...
                                </p>
                              ) : candidates.length === 0 ? (
                                <p className="muted" style={{ fontSize: "0.85rem" }}>
                                  No matching transactions found with matching amount or within date range.
                                </p>
                              ) : (
                                <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                                  {candidates.map((cand) => (
                                    <div
                                      key={cand.candidate_id}
                                      style={{
                                        padding: "0.75rem",
                                        backgroundColor: "#ffffff",
                                        borderRadius: "6px",
                                        border: "1px solid #e2e8f0",
                                        display: "flex",
                                        justifyContent: "space-between",
                                        alignItems: "center",
                                        flexWrap: "wrap",
                                        gap: "0.5rem",
                                      }}
                                    >
                                      <div>
                                        <div
                                          style={{
                                            display: "flex",
                                            alignItems: "center",
                                            gap: "0.5rem",
                                            marginBottom: "0.25rem",
                                          }}
                                        >
                                          <span
                                            style={{
                                              fontSize: "0.75rem",
                                              padding: "2px 6px",
                                              borderRadius: "4px",
                                              fontWeight: 600,
                                              backgroundColor: cand.candidate_type === "payment" ? "#dbeafe" : "#fef3c7",
                                              color: cand.candidate_type === "payment" ? "#1e40af" : "#92400e",
                                            }}
                                          >
                                            {cand.candidate_type === "payment" ? "Customer Payment" : "Office Bank Deposit"}
                                          </span>
                                          <span style={{ fontWeight: 600, fontSize: "0.9rem" }}>{cand.entity_name}</span>
                                          <span style={{ fontSize: "0.8rem", color: "#64748b" }}>({cand.transaction_date})</span>
                                          <span
                                            style={{
                                              fontSize: "0.75rem",
                                              padding: "1px 6px",
                                              borderRadius: "9999px",
                                              backgroundColor: cand.match_score >= 80 ? "#dcfce7" : "#f1f5f9",
                                              color: cand.match_score >= 80 ? "#166534" : "#475569",
                                              fontWeight: 600,
                                            }}
                                          >
                                            {cand.match_score}% Match
                                          </span>
                                        </div>
                                        <div style={{ fontSize: "0.85rem", color: "#334155" }}>
                                          Amount: <strong>{rupees(cand.amount_paisa)}</strong>
                                          {cand.reference && (
                                            <span>
                                              {" "}
                                              | Ref: <code>{cand.reference}</code>
                                            </span>
                                          )}
                                          {cand.recorder_name && (
                                            <span>
                                              {" "}
                                              | Recorded by: <em>{cand.recorder_name}</em>
                                            </span>
                                          )}
                                        </div>
                                        <div style={{ fontSize: "0.75rem", color: "#64748b", marginTop: "2px" }}>
                                          {cand.score_reason}
                                        </div>
                                      </div>

                                      <div>
                                        {cand.is_maker ? (
                                          <div style={{ textAlign: "right" }}>
                                            <div
                                              style={{
                                                fontSize: "0.75rem",
                                                color: "#b45309",
                                                backgroundColor: "#fef3c7",
                                                padding: "4px 8px",
                                                borderRadius: "4px",
                                                marginBottom: "4px",
                                                maxWidth: "280px",
                                                lineHeight: 1.2,
                                              }}
                                            >
                                              <strong>Maker ≠ Checker (H-12):</strong> You recorded this transaction. Reconciling
                                              it requires another authorized user or owner.
                                            </div>
                                            <button
                                              type="button"
                                              disabled
                                              title="Self-reconciliation blocked by Maker != Checker rule (H-12)"
                                              style={{ fontSize: "0.8rem", opacity: 0.5, cursor: "not-allowed" }}
                                            >
                                              Match Blocked
                                            </button>
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            disabled={matchingCandidateId === cand.candidate_id}
                                            onClick={() => void handleMatchCandidate(l.line_id, cand)}
                                            style={{
                                              fontSize: "0.8rem",
                                              backgroundColor: "#16a34a",
                                              color: "#ffffff",
                                            }}
                                          >
                                            {matchingCandidateId === cand.candidate_id ? "Matching..." : "Confirm Match"}
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </>
  );
}
