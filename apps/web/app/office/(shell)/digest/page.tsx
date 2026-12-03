"use client";
import type { CriticalStockSku, ExecutiveDigestData, OperationalDigestData } from "@kiran/shared";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ListState } from "@/components/confirm-action";
import { rupees } from "@/lib/money";
import { mySession, type Role, rpc } from "@/lib/rpc";

export default function OwnerDigestPage() {
  const [digest, setDigest] = useState<ExecutiveDigestData | null>(null);
  const [opDigest, setOpDigest] = useState<OperationalDigestData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<string>("");

  const load = useCallback(async () => {
    setError(null);
    try {
      const me = await mySession();
      const currentRole = me?.role ?? null;
      setRole(currentRole);

      if (currentRole === "owner") {
        const res = await rpc<ExecutiveDigestData>("owner_digest", {});
        setDigest(res);
        setLastRefreshed(res.freshness_timestamp || new Date().toLocaleTimeString());
      } else if (currentRole === "manager") {
        const res = await rpc<OperationalDigestData>("office_operational_digest", {});
        setOpDigest(res);
        setLastRefreshed(res.freshness_timestamp || new Date().toLocaleTimeString());
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!loading && role !== "owner" && role !== "manager") {
    return (
      <main>
        <h1>Executive Morning Digest</h1>
        <p className="error" role="alert">
          This dashboard is reserved for business Owners and Office Managers.
        </p>
      </main>
    );
  }

  const isOwner = role === "owner";
  const criticalSkus: CriticalStockSku[] = isOwner ? (digest?.critical_stock_skus ?? []) : (opDigest?.critical_stock_skus ?? []);

  const pendingManifests = isOwner
    ? (digest?.pending_dispatch_manifests_count ?? 0)
    : (opDigest?.pending_dispatch_manifests_count ?? 0);

  const openDisputes = isOwner ? (digest?.open_product_disputes_count ?? 0) : (opDigest?.open_product_disputes_count ?? 0);

  const unmatchedLines = isOwner
    ? (digest?.unmatched_statement_lines_count ?? 0)
    : (opDigest?.unmatched_statement_lines_count ?? 0);

  const unpaidInvoices = isOwner ? (digest?.unpaid_aged_invoices_count ?? 0) : (opDigest?.unpaid_aged_invoices_count ?? 0);

  return (
    <>
      <style>{`
        @media print {
          nav, header, aside, .no-print, button {
            display: none !important;
          }
          body {
            font-size: 11pt;
            background: #ffffff !important;
            color: #000000 !important;
          }
          .digest-card {
            border: 1px solid #000000 !important;
            break-inside: avoid;
            margin-bottom: 1rem !important;
          }
        }
      `}</style>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "1rem" }}>
        <div>
          <h1 style={{ margin: "0 0 0.25rem 0", color: "#0f172a" }}>
            Morning Tea Executive Digest (صبح کی چائے ایگزیکٹو ڈائجسٹ)
          </h1>
          <p className="muted" style={{ margin: 0 }}>
            {isOwner
              ? "Confidential Owner Briefing · Live Cash Velocity, Receivables Aging, Inventory Scarcity, and Risk Watch."
              : "Office Operations Briefing · Live Dispatches, Customer Disputes, Bank Feeds, and Inventory Stock."}
          </p>
        </div>

        <div className="no-print" style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          {lastRefreshed && (
            <span style={{ fontSize: "0.8rem", color: "#64748b" }}>
              As of: <strong>{lastRefreshed.replace("T", " ").slice(0, 19)} PKT</strong>
            </span>
          )}
          <button type="button" onClick={() => void load()} style={{ fontSize: "0.85rem", padding: "0.4rem 0.8rem" }}>
            Refresh HUD
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            style={{ fontSize: "0.85rem", padding: "0.4rem 0.8rem", backgroundColor: "#0f172a", color: "#ffffff" }}
          >
            Print Daily Sheet
          </button>
        </div>
      </div>

      <ListState
        loading={loading}
        error={error}
        empty={!digest && !opDigest}
        emptyText="No daily digest data available for today."
      />

      {!loading && !error && (digest || opDigest) && (
        <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem", marginTop: "1.25rem" }}>
          {/* Row 1: Key Executive KPI Metrics */}
          <section aria-labelledby="kpi-heading">
            <h2 id="kpi-heading" style={{ fontSize: "1.1rem", marginBottom: "0.75rem", color: "#1e293b" }}>
              Daily Financial & Operational Velocity (روزانہ کی مالی رفتار)
            </h2>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: "1rem",
              }}
            >
              {isOwner && digest && (
                <>
                  {/* Today Cash Collected */}
                  <div
                    className="digest-card"
                    style={{
                      padding: "1rem",
                      backgroundColor: "#f0fdf4",
                      border: "1px solid #bbf7d0",
                      borderRadius: "8px",
                    }}
                  >
                    <div style={{ fontSize: "0.8rem", color: "#166534", fontWeight: 600 }}>TODAY'S COLLECTIONS</div>
                    <div style={{ fontSize: "1.6rem", fontWeight: 700, color: "#15803d", margin: "0.25rem 0" }}>
                      {rupees(Number(digest.today_cash_collected_paisa))}
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "#4ade80" }}>
                      Yesterday: <strong>{rupees(Number(digest.yesterday_cash_collected_paisa))}</strong>
                    </div>
                  </div>

                  {/* Total Receivables */}
                  <div
                    className="digest-card"
                    style={{
                      padding: "1rem",
                      backgroundColor: "#eff6ff",
                      border: "1px solid #bfdbfe",
                      borderRadius: "8px",
                    }}
                  >
                    <div style={{ fontSize: "0.8rem", color: "#1e40af", fontWeight: 600 }}>TOTAL RECEIVABLES OWED</div>
                    <div style={{ fontSize: "1.6rem", fontWeight: 700, color: "#1d4ed8", margin: "0.25rem 0" }}>
                      {rupees(Number(digest.receivables_aging.total_receivables_paisa))}
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "#3b82f6" }}>
                      Overdue &gt;30d:{" "}
                      <strong style={{ color: digest.receivables_aging.overdue_31_plus_days_paisa > 0 ? "#dc2626" : "inherit" }}>
                        {rupees(Number(digest.receivables_aging.overdue_31_plus_days_paisa))}
                      </strong>
                    </div>
                  </div>
                </>
              )}

              {/* Pending Courier Dispatches */}
              <div
                className="digest-card"
                style={{
                  padding: "1rem",
                  backgroundColor: pendingManifests > 0 ? "#fef3c7" : "#f8fafc",
                  border: pendingManifests > 0 ? "1px solid #fde68a" : "1px solid #e2e8f0",
                  borderRadius: "8px",
                }}
              >
                <div style={{ fontSize: "0.8rem", color: pendingManifests > 0 ? "#92400e" : "#475569", fontWeight: 600 }}>
                  PENDING COURIER MANIFESTS
                </div>
                <div
                  style={{
                    fontSize: "1.6rem",
                    fontWeight: 700,
                    color: pendingManifests > 0 ? "#b45309" : "#0f172a",
                    margin: "0.25rem 0",
                  }}
                >
                  {pendingManifests}
                </div>
                <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                  <Link href="/office/deliveries">Manage dispatches &amp; manifests &rarr;</Link>
                </div>
              </div>

              {/* Active Product Disputes */}
              <div
                className="digest-card"
                style={{
                  padding: "1rem",
                  backgroundColor: openDisputes > 0 ? "#fee2e2" : "#f8fafc",
                  border: openDisputes > 0 ? "1px solid #fecaca" : "1px solid #e2e8f0",
                  borderRadius: "8px",
                }}
              >
                <div style={{ fontSize: "0.8rem", color: openDisputes > 0 ? "#991b1b" : "#475569", fontWeight: 600 }}>
                  ACTIVE DAMAGE DISPUTES (72h)
                </div>
                <div
                  style={{
                    fontSize: "1.6rem",
                    fontWeight: 700,
                    color: openDisputes > 0 ? "#dc2626" : "#0f172a",
                    margin: "0.25rem 0",
                  }}
                >
                  {openDisputes}
                </div>
                <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                  <Link href="/office/disputes">Inspect salon bottle damage &rarr;</Link>
                </div>
              </div>

              {/* Unmatched Bank Lines */}
              <div
                className="digest-card"
                style={{
                  padding: "1rem",
                  backgroundColor: unmatchedLines > 0 ? "#fef9c3" : "#f8fafc",
                  border: unmatchedLines > 0 ? "1px solid #fef08a" : "1px solid #e2e8f0",
                  borderRadius: "8px",
                }}
              >
                <div style={{ fontSize: "0.8rem", color: unmatchedLines > 0 ? "#854d0e" : "#475569", fontWeight: 600 }}>
                  UNMATCHED BANK ENTRIES
                </div>
                <div
                  style={{
                    fontSize: "1.6rem",
                    fontWeight: 700,
                    color: unmatchedLines > 0 ? "#a16207" : "#0f172a",
                    margin: "0.25rem 0",
                  }}
                >
                  {unmatchedLines}
                </div>
                <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                  <Link href="/office/reconciliation">Match bank statement lines &rarr;</Link>
                </div>
              </div>
            </div>
          </section>

          {/* Row 2: Receivables Aging Breakdown (Owner Only) */}
          {isOwner && digest && (
            <section className="card digest-card" aria-labelledby="aging-heading">
              <h2 id="aging-heading" style={{ fontSize: "1rem", margin: "0 0 0.5rem 0" }}>
                Receivables Aging Schedule (ادائیگیوں کی مدت)
              </h2>
              <p className="muted" style={{ fontSize: "0.85rem", margin: "0 0 1rem 0" }}>
                Aging breakdown of all unpaid customer salon invoice installments across all sales territories.
              </p>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                  gap: "0.75rem",
                  textAlign: "center",
                }}
              >
                <div style={{ padding: "0.75rem", backgroundColor: "#f8fafc", borderRadius: "6px", border: "1px solid #e2e8f0" }}>
                  <div style={{ fontSize: "0.75rem", color: "#64748b", fontWeight: 600 }}>CURRENT (NOT OVERDUE)</div>
                  <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "#16a34a", marginTop: "0.25rem" }}>
                    {rupees(Number(digest.receivables_aging.current_paisa))}
                  </div>
                </div>
                <div style={{ padding: "0.75rem", backgroundColor: "#f8fafc", borderRadius: "6px", border: "1px solid #e2e8f0" }}>
                  <div style={{ fontSize: "0.75rem", color: "#64748b", fontWeight: 600 }}>1–15 DAYS OVERDUE</div>
                  <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "#d97706", marginTop: "0.25rem" }}>
                    {rupees(Number(digest.receivables_aging.overdue_1_15_days_paisa))}
                  </div>
                </div>
                <div style={{ padding: "0.75rem", backgroundColor: "#f8fafc", borderRadius: "6px", border: "1px solid #e2e8f0" }}>
                  <div style={{ fontSize: "0.75rem", color: "#64748b", fontWeight: 600 }}>16–30 DAYS OVERDUE</div>
                  <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "#ea580c", marginTop: "0.25rem" }}>
                    {rupees(Number(digest.receivables_aging.overdue_16_30_days_paisa))}
                  </div>
                </div>
                <div style={{ padding: "0.75rem", backgroundColor: "#f8fafc", borderRadius: "6px", border: "1px solid #e2e8f0" }}>
                  <div style={{ fontSize: "0.75rem", color: "#64748b", fontWeight: 600 }}>&gt;30 DAYS OVERDUE</div>
                  <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "#dc2626", marginTop: "0.25rem" }}>
                    {rupees(Number(digest.receivables_aging.overdue_31_plus_days_paisa))}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Row 3: Critical Inventory Depletion / Stockout Alert */}
          <section className="card digest-card" aria-labelledby="stock-heading">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
              <h2 id="stock-heading" style={{ fontSize: "1rem", margin: 0, color: "#991b1b" }}>
                Critical Stock Scarcity Alert (کم ترین اسٹاک کی تنبیہ · &le; 1 Unit)
              </h2>
              <span
                style={{
                  fontSize: "0.75rem",
                  padding: "2px 8px",
                  borderRadius: "9999px",
                  backgroundColor: criticalSkus.length > 0 ? "#fee2e2" : "#dcfce7",
                  color: criticalSkus.length > 0 ? "#991b1b" : "#166534",
                  fontWeight: 600,
                }}
              >
                {criticalSkus.length} SKU{criticalSkus.length === 1 ? "" : "s"} at Risk
              </span>
            </div>
            <p className="muted" style={{ fontSize: "0.85rem", margin: "0 0 0.75rem 0" }}>
              Items with 1 or fewer units remaining in warehouse inventory. Urgent replenishment or supplier purchase order
              required.
            </p>

            {criticalSkus.length === 0 ? (
              <p className="ok" style={{ margin: 0 }}>
                All catalog items have healthy warehouse inventory levels.
              </p>
            ) : (
              <div style={{ maxHeight: "280px", overflowY: "auto", border: "1px solid #e2e8f0", borderRadius: "6px" }}>
                <table style={{ width: "100%", margin: 0, fontSize: "0.85rem" }}>
                  <thead>
                    <tr style={{ backgroundColor: "#f8fafc" }}>
                      <th style={{ textAlign: "left", padding: "0.5rem 0.75rem" }}>SKU Code</th>
                      <th style={{ textAlign: "left", padding: "0.5rem 0.75rem" }}>Product &amp; Variant</th>
                      <th style={{ textAlign: "left", padding: "0.5rem 0.75rem" }}>Brand</th>
                      <th style={{ textAlign: "right", padding: "0.5rem 0.75rem" }}>Warehouse Units</th>
                    </tr>
                  </thead>
                  <tbody>
                    {criticalSkus.map((sku) => (
                      <tr key={sku.sku_id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                        <td style={{ padding: "0.4rem 0.75rem", fontFamily: "monospace", fontWeight: 600 }}>{sku.sku_code}</td>
                        <td style={{ padding: "0.4rem 0.75rem" }}>
                          {sku.product_name} <span className="muted">({sku.variant})</span>
                        </td>
                        <td style={{ padding: "0.4rem 0.75rem" }}>{sku.brand}</td>
                        <td style={{ padding: "0.4rem 0.75rem", textAlign: "right" }}>
                          <span
                            style={{
                              padding: "2px 8px",
                              borderRadius: "4px",
                              fontWeight: 700,
                              backgroundColor: sku.current_stock === 0 ? "#fee2e2" : "#fef3c7",
                              color: sku.current_stock === 0 ? "#991b1b" : "#92400e",
                            }}
                          >
                            {sku.current_stock} unit{sku.current_stock === 1 ? "" : "s"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Row 4: Security, Audit & Anti-Leakage Controls */}
          {isOwner && digest && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "1rem" }}>
              {/* Phone Reveals at Cap */}
              <section className="card digest-card" aria-labelledby="reveals-heading">
                <h2 id="reveals-heading" style={{ fontSize: "1rem", margin: "0 0 0.5rem 0" }}>
                  Staff Phone Number Views (Daily Cap: 20)
                </h2>
                <p className="muted" style={{ fontSize: "0.85rem", margin: "0 0 0.75rem 0" }}>
                  Anti-scraping control: alerts if any rep viewed &ge; 20 salon numbers today.
                </p>
                {digest.reveals_at_cap.length === 0 ? (
                  <p className="ok" style={{ margin: 0, fontSize: "0.85rem" }}>
                    No staff member reached the 20-number daily reveal cap today.
                  </p>
                ) : (
                  <ul className="plain" style={{ margin: 0, fontSize: "0.85rem" }}>
                    {digest.reveals_at_cap.map((r) => (
                      <li key={r.actor_id} style={{ padding: "0.4rem 0", borderBottom: "1px solid var(--border)" }}>
                        <strong>{r.rep_name}</strong> viewed <strong>{r.count} numbers</strong> today.
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Large Payment Reversals */}
              <section className="card digest-card" aria-labelledby="reversals-heading">
                <h2 id="reversals-heading" style={{ fontSize: "1rem", margin: "0 0 0.5rem 0" }}>
                  Large Reversals (&gt; Rs 10,000)
                </h2>
                <p className="muted" style={{ fontSize: "0.85rem", margin: "0 0 0.75rem 0" }}>
                  Cash leakage prevention: high-value reversals flagged for owner review.
                </p>
                {digest.reversals_above_10k.length === 0 ? (
                  <p className="ok" style={{ margin: 0, fontSize: "0.85rem" }}>
                    No payment reversals over Rs 10,000 recorded today.
                  </p>
                ) : (
                  <ul className="plain" style={{ margin: 0, fontSize: "0.85rem" }}>
                    {digest.reversals_above_10k.map((rev) => (
                      <li key={rev.payment_id} style={{ padding: "0.4rem 0", borderBottom: "1px solid var(--border)" }}>
                        <div>
                          <strong>Amount: {rupees(Number(rev.amount_paisa))}</strong>
                        </div>
                        <div className="muted">Reason: {rev.reason}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Cryptographic Ledger Health */}
              <section className="card digest-card" aria-labelledby="audit-heading">
                <h2 id="audit-heading" style={{ fontSize: "1rem", margin: "0 0 0.5rem 0" }}>
                  Cryptographic Ledger Integrity
                </h2>
                <p className="muted" style={{ fontSize: "0.85rem", margin: "0 0 0.75rem 0" }}>
                  Append-only SHA-256 audit chain continuity across all money and stock events.
                </p>
                {digest.audit_chain_valid ? (
                  <p className="ok" style={{ margin: 0, fontSize: "0.85rem" }}>
                    Audit chain is 100% intact and cryptographically unbroken.
                  </p>
                ) : (
                  <p className="error" role="alert" style={{ margin: 0, fontSize: "0.85rem" }}>
                    Warning: Discrepancy detected in audit ledger hash chain!
                  </p>
                )}
                <div style={{ marginTop: "0.5rem", fontSize: "0.8rem" }}>
                  <Link href="/office/audit">Open Visual Merkle Audit Explorer &rarr;</Link>
                </div>
              </section>
            </div>
          )}

          {/* Operational Overdue Bills Card (Manager View) */}
          {!isOwner && opDigest && (
            <section className="card digest-card" aria-labelledby="overdue-heading">
              <h2 id="overdue-heading" style={{ fontSize: "1rem", margin: "0 0 0.5rem 0" }}>
                Overdue Customer Invoices
              </h2>
              <p className="muted" style={{ fontSize: "0.85rem", margin: "0 0 0.5rem 0" }}>
                Invoices requiring staff phone follow-up or payment collection.
              </p>
              {unpaidInvoices === 0 ? (
                <p className="ok" style={{ margin: 0, fontSize: "0.85rem" }}>
                  No overdue bills pending collection.
                </p>
              ) : (
                <p style={{ margin: 0, fontSize: "0.9rem" }}>
                  <strong>{unpaidInvoices} overdue invoice(s)</strong> awaiting payment.{" "}
                  <Link href="/office/receivables">Open receivables tracking &rarr;</Link>
                </p>
              )}
            </section>
          )}
        </div>
      )}
    </>
  );
}
