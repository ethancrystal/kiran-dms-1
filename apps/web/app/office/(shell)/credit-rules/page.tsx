"use client";
import { useCallback, useEffect, useState } from "react";
import { ListState } from "@/components/confirm-action";
import { rupees } from "@/lib/money";
import { rpc } from "@/lib/rpc";

type CreditSuggestion = {
  salon_id: string;
  salon_name: string;
  tier: "A" | "B" | "C";
  credit_status: "good" | "warning" | "blocked";
  payment_term: "CASH" | "INST2" | "INST4";
  current_limit_paisa: number;
  total_completed_cycles: number;
  consecutive_on_time_cycles: number;
  late_installments_60d: number;
  unpaid_overdue_count: number;
  suggested_action: "graduate_limit" | "reduce_limit" | "block_credit" | "maintain";
  suggested_limit_paisa: number;
  suggested_term: "CASH" | "INST2" | "INST4";
  reason: string;
};

export default function CreditRulesPage() {
  const [suggestions, setSuggestions] = useState<CreditSuggestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [recalculating, setRecalculating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await rpc<CreditSuggestion[]>("office_credit_suggestions");
      setSuggestions(data ?? []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRecalculate = async () => {
    setRecalculating(true);
    setError(null);
    setNotice(null);
    try {
      const res = await rpc<{
        evaluated_salons: number;
        graduated_salons: number;
        reduced_salons: number;
        blocked_salons: number;
      }>("recalculate_all_credit_rules");
      setNotice(
        `Credit health calculated across ${res.evaluated_salons} salons. Graduations: ${res.graduated_salons}, Reductions: ${res.reduced_salons}, Blocks: ${res.blocked_salons}`,
      );
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRecalculating(false);
    }
  };

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
        <div>
          <h1>Automatic Credit Rules & Limits (ادھار کی حد اور ترقی کے اصول)</h1>
          <p className="muted">
            Transparent credit progression: 3 on-time cycles graduate a salon to 4 installments and +25% credit limit. Late
            payments (&gt;30d) trigger automatic credit block.
          </p>
        </div>
        <button type="button" onClick={handleRecalculate} disabled={recalculating}>
          {recalculating ? "Recalculating..." : "Recalculate All Credit Limits"}
        </button>
      </div>

      {notice && <output className="ok">{notice}</output>}
      {error && <output className="error">{error}</output>}

      <section
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: "1rem",
          marginBottom: "2rem",
        }}
      >
        <div style={{ padding: "1rem", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
          <div className="muted" style={{ fontSize: "0.85rem" }}>
            Starting Tier A Limit
          </div>
          <strong style={{ fontSize: "1.2rem" }}>Rs 100,000</strong>
          <div className="muted" style={{ fontSize: "0.8rem" }}>
            Cap: Rs 500,000 (Top Salons)
          </div>
        </div>
        <div style={{ padding: "1rem", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
          <div className="muted" style={{ fontSize: "0.85rem" }}>
            Starting Tier B Limit
          </div>
          <strong style={{ fontSize: "1.2rem" }}>Rs 50,000</strong>
          <div className="muted" style={{ fontSize: "0.8rem" }}>
            Cap: Rs 250,000 (Medium Salons)
          </div>
        </div>
        <div style={{ padding: "1rem", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
          <div className="muted" style={{ fontSize: "0.85rem" }}>
            Starting Tier C Limit
          </div>
          <strong style={{ fontSize: "1.2rem" }}>Rs 25,000</strong>
          <div className="muted" style={{ fontSize: "0.8rem" }}>
            Cap: Rs 100,000 (Small Salons)
          </div>
        </div>
        <div style={{ padding: "1rem", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
          <div className="muted" style={{ fontSize: "0.85rem" }}>
            Graduation Bonus
          </div>
          <strong style={{ fontSize: "1.2rem", color: "#16a34a" }}>+25% Limit + 4 Inst.</strong>
          <div className="muted" style={{ fontSize: "0.8rem" }}>
            After 3 consecutive on-time orders
          </div>
        </div>
      </section>

      <h2>Salon Credit Health & Progression Suggestions</h2>
      <ListState loading={loading} error={error} empty={suggestions.length === 0} emptyText="No salons found." />

      {!loading && !error && suggestions.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Salon Name</th>
              <th>Tier</th>
              <th>Current Terms</th>
              <th>Current Limit</th>
              <th>On-Time Cycles</th>
              <th>Late (60d)</th>
              <th>Health / Suggestion</th>
              <th>Suggested Limit</th>
              <th>Reason (تفصیل)</th>
            </tr>
          </thead>
          <tbody>
            {suggestions.map((s) => (
              <tr key={s.salon_id}>
                <td data-label="Salon">
                  <strong>{s.salon_name}</strong>
                </td>
                <td data-label="Tier">Tier {s.tier}</td>
                <td data-label="Terms">{s.payment_term}</td>
                <td data-label="Limit">{rupees(s.current_limit_paisa)}</td>
                <td
                  data-label="On-time"
                  style={{ color: s.consecutive_on_time_cycles >= 3 ? "#16a34a" : "inherit", fontWeight: "bold" }}
                >
                  {s.consecutive_on_time_cycles} / 3
                </td>
                <td data-label="Late" style={{ color: s.late_installments_60d > 0 ? "#dc2626" : "inherit" }}>
                  {s.late_installments_60d}
                </td>
                <td data-label="Suggestion">
                  <span
                    style={{
                      padding: "3px 8px",
                      borderRadius: "4px",
                      fontSize: "0.85rem",
                      fontWeight: "bold",
                      backgroundColor:
                        s.suggested_action === "graduate_limit"
                          ? "#dcfce7"
                          : s.suggested_action === "reduce_limit"
                            ? "#fef3c7"
                            : s.suggested_action === "block_credit"
                              ? "#fee2e2"
                              : "#f1f5f9",
                      color:
                        s.suggested_action === "graduate_limit"
                          ? "#166534"
                          : s.suggested_action === "reduce_limit"
                            ? "#92400e"
                            : s.suggested_action === "block_credit"
                              ? "#991b1b"
                              : "#475569",
                    }}
                  >
                    {s.suggested_action.replace("_", " ").toUpperCase()}
                  </span>
                </td>
                <td data-label="Suggested Limit" style={{ fontWeight: "bold" }}>
                  {rupees(s.suggested_limit_paisa)} ({s.suggested_term})
                </td>
                <td data-label="Reason" style={{ fontSize: "0.85rem" }}>
                  {s.reason}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
