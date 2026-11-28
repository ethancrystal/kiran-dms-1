"use client";
import { useCallback, useEffect, useState } from "react";
import { ListState } from "@/components/confirm-action";
import { rupees } from "@/lib/money";
import { rpc } from "@/lib/rpc";

type EscalationItem = {
  installment_id: string;
  order_id: string;
  order_number: string;
  salon_id: string;
  salon_name: string;
  contact_person: string | null;
  phone: string | null;
  installment_number: number;
  total_installments: number;
  amount_paisa: number;
  remaining_paisa: number;
  due_date: string;
  days_overdue: number;
  escalation_tier: "tier_0_reminder" | "tier_1_rep" | "tier_2_manager" | "tier_3_hold" | "tier_4_blocked" | "tier_5_writeoff";
  action_required: string;
  credit_status: string;
  assigned_rep_name: string | null;
};

const TIER_LABELS: Record<string, { label: string; urdu: string; color: string; bg: string }> = {
  tier_0_reminder: { label: "Upcoming (Due in 2 days)", urdu: "آنے والی قسط", color: "#0369a1", bg: "#e0f2fe" },
  tier_1_rep: { label: "Tier 1: Rep Priority (+1–6d)", urdu: "سیلز نمائندہ وصولی", color: "#d97706", bg: "#fef3c7" },
  tier_2_manager: { label: "Tier 2: Manager Call (+7–14d)", urdu: "منیجر رابطہ", color: "#c2410c", bg: "#ffedd5" },
  tier_3_hold: { label: "Tier 3: Order Hold (+15–29d)", urdu: "نئے آرڈر پر پابندی", color: "#b91c1c", bg: "#fee2e2" },
  tier_4_blocked: { label: "Tier 4: Credit Blocked (>30d)", urdu: "ادھار مکمل بند", color: "#7f1d1d", bg: "#fecaca" },
  tier_5_writeoff: {
    label: "Tier 5: Recovery / Write-off (>60d)",
    urdu: "ڈوبتے قرضہ جات جائزہ",
    color: "#581c87",
    bg: "#f3e8ff",
  },
};

export default function OverdueEscalationBoard() {
  const [items, setItems] = useState<EscalationItem[]>([]);
  const [tierFilter, setTierFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await rpc<EscalationItem[]>("office_overdue_escalation_board");
      setItems(data ?? []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleEvaluate = async () => {
    setEvaluating(true);
    setError(null);
    setNotice(null);
    try {
      const res = await rpc<{ evaluated_count: number; blocked_salons_count: number }>("evaluate_overdue_escalations");
      setNotice(
        `Overdue timers evaluated! Checked ${res.evaluated_count} open installments. Salons automatically blocked (>30d): ${res.blocked_salons_count}`,
      );
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEvaluating(false);
    }
  };

  const filteredItems = tierFilter === "all" ? items : items.filter((i) => i.escalation_tier === tierFilter);

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
        <div>
          <h1>Overdue Escalations Ladder (قسطوں کے تقاضے کا نظام)</h1>
          <p className="muted">
            Automated 6-tier recovery ladder. Salons with payments delayed over 30 days are automatically blocked from credit.
          </p>
        </div>
        <button type="button" onClick={handleEvaluate} disabled={evaluating}>
          {evaluating ? "Evaluating..." : "Run Overdue Timers"}
        </button>
      </div>

      {notice && <output className="ok">{notice}</output>}
      {error && <output className="error">{error}</output>}

      <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "1.5rem" }}>
        <button
          type="button"
          onClick={() => setTierFilter("all")}
          style={{ fontWeight: tierFilter === "all" ? "bold" : "normal" }}
        >
          All ({items.length})
        </button>
        {Object.entries(TIER_LABELS).map(([tierKey, meta]) => {
          const count = items.filter((i) => i.escalation_tier === tierKey).length;
          return (
            <button
              key={tierKey}
              type="button"
              onClick={() => setTierFilter(tierKey)}
              style={{
                backgroundColor: meta.bg,
                color: meta.color,
                borderColor: meta.color,
                fontWeight: tierFilter === tierKey ? "bold" : "normal",
              }}
            >
              {meta.label} ({count})
            </button>
          );
        })}
      </div>

      <ListState
        loading={loading}
        error={error}
        empty={filteredItems.length === 0}
        emptyText="No overdue installments in this tier."
      />

      {!loading && !error && filteredItems.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Salon & Owner</th>
              <th>Order / Inst.</th>
              <th>Due Date</th>
              <th>Days Overdue</th>
              <th>Remaining Due</th>
              <th>Escalation Tier</th>
              <th>Action Required</th>
              <th>Assigned Rep</th>
            </tr>
          </thead>
          <tbody>
            {filteredItems.map((item) => {
              const tierMeta = TIER_LABELS[item.escalation_tier] || { label: item.escalation_tier, color: "#000", bg: "#eee" };
              return (
                <tr key={item.installment_id}>
                  <td data-label="Salon">
                    <strong>{item.salon_name}</strong>
                    {item.contact_person && (
                      <div className="muted">
                        {item.contact_person} ({item.phone ?? "No phone"})
                      </div>
                    )}
                  </td>
                  <td data-label="Order">
                    {item.order_number} (Inst #{item.installment_number}/{item.total_installments})
                  </td>
                  <td data-label="Due Date">{item.due_date}</td>
                  <td data-label="Overdue" style={{ fontWeight: "bold", color: item.days_overdue > 0 ? "#b91c1c" : "#0369a1" }}>
                    {item.days_overdue > 0 ? `+${item.days_overdue} days` : `${item.days_overdue} days`}
                  </td>
                  <td data-label="Amount" style={{ fontWeight: "bold" }}>
                    {rupees(item.remaining_paisa)}
                  </td>
                  <td data-label="Tier">
                    <span
                      style={{
                        padding: "3px 8px",
                        borderRadius: "4px",
                        fontSize: "0.85rem",
                        backgroundColor: tierMeta.bg,
                        color: tierMeta.color,
                        fontWeight: "bold",
                        display: "inline-block",
                      }}
                    >
                      {tierMeta.label}
                    </span>
                  </td>
                  <td data-label="Action" style={{ fontSize: "0.9rem" }}>
                    {item.action_required}
                  </td>
                  <td data-label="Rep">{item.assigned_rep_name ?? "Unassigned"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}
