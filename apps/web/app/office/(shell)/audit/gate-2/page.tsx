"use client";
import type { DigestReviewRow, Gate2EvaluationResult, GateSignoffRow } from "@kiran/shared";
import { useCallback, useEffect, useState } from "react";
import { Notice } from "@/components/notice";
import { Loading } from "@/components/page-state";
import { mySession, type Role, rpc } from "@/lib/rpc";
import { when } from "@/lib/time";

export default function Gate2AuditAndSignoffPage() {
  const [role, setRole] = useState<Role | null>(null);
  const [asOfDate, setAsOfDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [evaluation, setEvaluation] = useState<Gate2EvaluationResult | null>(null);
  const [digestReviews, setDigestReviews] = useState<DigestReviewRow[]>([]);
  const [gateSignoffs, setGateSignoffs] = useState<GateSignoffRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Modal: Owner Daily Digest Acknowledgment
  const [showDigestModal, setShowDigestModal] = useState(false);
  const [digestReviewDate, setDigestReviewDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [digestFindingsCount, setDigestFindingsCount] = useState("0");
  const [digestSummaryNotes, setDigestSummaryNotes] = useState("");
  const [submittingDigest, setSubmittingDigest] = useState(false);

  // Modal: Owner Gate 2 Sign-off
  const [showSignoffModal, setShowSignoffModal] = useState(false);
  const [signoffNotes, setSignoffNotes] = useState("");
  const [signoffConfirmed, setSignoffConfirmed] = useState(false);
  const [submittingSignoff, setSubmittingSignoff] = useState(false);

  // Load telemetry data & sign-off history
  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [session, evalRes, reviews, signoffs] = await Promise.all([
        mySession(),
        rpc<Gate2EvaluationResult>("office_evaluate_gate2_metrics", { p_as_of_date: asOfDate }),
        rpc<DigestReviewRow[]>("office_get_digest_review_history", { p_limit: 25 }),
        rpc<GateSignoffRow[]>("office_get_gate_signoffs", { p_gate_code: "GATE_2" }),
      ]);
      setRole(session?.role ?? null);
      setEvaluation(evalRes);
      setDigestReviews(reviews);
      setGateSignoffs(signoffs);
    } catch (err: unknown) {
      setError((err as Error).message || "Failed to load Gate 2 telemetry data");
    } finally {
      setLoading(false);
      setEvaluating(false);
    }
  }, [asOfDate]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Handle live re-evaluation
  const handleEvaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    setEvaluating(true);
    await loadData();
    setNotice(`Live Gate 2 metrics evaluated as of ${asOfDate}`);
  };

  // Submit Daily Digest Review Acknowledgment
  const handleAcknowledgeDigest = async (e: React.FormEvent) => {
    e.preventDefault();
    const count = Number.parseInt(digestFindingsCount, 10);
    if (Number.isNaN(count) || count < 0) {
      setError("Findings count must be a non-negative integer.");
      return;
    }
    setSubmittingDigest(true);
    setError(null);
    try {
      const res = await rpc("owner_acknowledge_digest", {
        p_review_date: digestReviewDate,
        p_findings_count: count,
        p_summary: { notes: digestSummaryNotes.trim() || "Normal operational checks completed" },
      });
      setNotice(`Digest for ${digestReviewDate} acknowledged at AAL2. Review ID: ${res.review_id.slice(0, 8)}...`);
      setShowDigestModal(false);
      setDigestSummaryNotes("");
      await loadData();
    } catch (err: unknown) {
      setError((err as Error).message || "Failed to acknowledge digest");
    } finally {
      setSubmittingDigest(false);
    }
  };

  // Submit Formal Gate 2 Sign-off
  const handleSignoffGate2 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signoffNotes.trim() || signoffNotes.trim().length < 3) {
      setError("Sign-off commentary must be at least 3 characters long.");
      return;
    }
    if (!signoffConfirmed) {
      setError("You must confirm verification before signing off.");
      return;
    }
    setSubmittingSignoff(true);
    setError(null);
    try {
      const res = await rpc("owner_signoff_gate2", {
        p_notes: signoffNotes.trim(),
      });
      setNotice(`Gate 2 formal sign-off executed successfully! Sign-off ID: ${res.signoff_id.slice(0, 8)}...`);
      setShowSignoffModal(false);
      setSignoffNotes("");
      setSignoffConfirmed(false);
      await loadData();
    } catch (err: unknown) {
      setError((err as Error).message || "Gate 2 sign-off refused by server");
    } finally {
      setSubmittingSignoff(false);
    }
  };

  if (loading) {
    return <Loading label="Loading Gate 2 telemetry engine & audit logs..." />;
  }

  const isOwner = role === "owner";
  const criteria = evaluation?.criteria;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {notice && <Notice tone="success">{notice}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}

      {/* Header and Controls */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: "1rem",
        }}
      >
        <div>
          <h1 style={{ margin: 0 }}>Gate 2: Growth Engine Validation</h1>
          <p className="muted" style={{ margin: "0.25rem 0 0" }}>
            Institutional telemetry, live exit criteria validation, and tamper-evident AAL2 sign-off log.
          </p>
        </div>

        <form onSubmit={handleEvaluate} style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <label htmlFor="as-of-date-input" style={{ margin: 0, fontSize: "0.875rem", fontWeight: 600 }}>
            As Of Date:
          </label>
          <input
            id="as-of-date-input"
            type="date"
            value={asOfDate}
            onChange={(e) => setAsOfDate(e.target.value)}
            style={{ width: "auto", minHeight: "38px", padding: "0.4rem 0.6rem" }}
          />
          <button
            type="submit"
            disabled={evaluating}
            style={{ width: "auto", margin: 0, padding: "0.4rem 1rem", minHeight: "38px" }}
          >
            {evaluating ? "Evaluating..." : "Re-evaluate"}
          </button>
        </form>
      </div>

      {/* Executive Status Banner */}
      <section
        className="card"
        aria-labelledby="exec-banner-heading"
        style={{
          borderLeft: `6px solid ${evaluation?.passed ? "var(--ok)" : "var(--warning)"}`,
          background: evaluation?.passed ? "rgba(6, 118, 71, 0.04)" : "rgba(181, 71, 8, 0.04)",
          padding: "1.25rem",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "0.25rem" }}>
              <h2 id="exec-banner-heading" style={{ margin: 0, fontSize: "1.25rem" }}>
                Gate 2 Readiness Status
              </h2>
              <span
                style={{
                  display: "inline-block",
                  padding: "0.25rem 0.75rem",
                  borderRadius: "999px",
                  fontSize: "0.875rem",
                  fontWeight: 700,
                  background: evaluation?.passed ? "var(--ok)" : "var(--warning)",
                  color: "#fff",
                }}
              >
                {evaluation?.passed ? "VERIFIED READY" : "BLOCKED — CRITERIA UNMET"}
              </span>
            </div>
            <p style={{ margin: 0, fontSize: "0.95rem" }}>
              <strong>Evaluation Summary:</strong> {evaluation?.summary} (as of {evaluation?.as_of_date})
            </p>
          </div>

          <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
            {isOwner && (
              <button
                type="button"
                onClick={() => setShowDigestModal(true)}
                className="btn"
                style={{
                  width: "auto",
                  margin: 0,
                  padding: "0.5rem 1rem",
                  background: "transparent",
                  color: "var(--accent)",
                  border: "1px solid var(--accent)",
                  boxShadow: "none",
                }}
              >
                Acknowledge Daily Digest
              </button>
            )}

            {isOwner && (
              <button
                type="button"
                onClick={() => setShowSignoffModal(true)}
                disabled={!evaluation?.passed}
                style={{
                  width: "auto",
                  margin: 0,
                  padding: "0.5rem 1.25rem",
                  background: evaluation?.passed ? "var(--ok)" : "var(--muted)",
                  color: "#fff",
                }}
              >
                Formal Gate 2 Sign-off (AAL2)
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 5 Criteria KPI Cards Grid */}
      {criteria && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
            gap: "1rem",
          }}
        >
          {/* Criterion 1: Active Field Reps */}
          <section className="card" aria-labelledby="crit-1-heading" style={{ margin: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "0.5rem" }}>
              <span style={{ fontSize: "0.8rem", textTransform: "uppercase", fontWeight: 700, color: "var(--muted)" }}>
                Criterion 1 · Scaling
              </span>
              <span
                style={{
                  padding: "0.15rem 0.5rem",
                  borderRadius: "4px",
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  background: criteria.active_reps.passed ? "var(--ok)" : "var(--danger)",
                  color: "#fff",
                }}
              >
                {criteria.active_reps.passed ? "PASS" : "FAIL"}
              </span>
            </div>
            <h3 id="crit-1-heading" style={{ margin: "0 0 0.5rem", fontSize: "1.1rem" }}>
              Active Field Reps
            </h3>
            <div style={{ fontSize: "1.75rem", fontWeight: 700, margin: "0.25rem 0" }}>
              {criteria.active_reps.count}{" "}
              <span style={{ fontSize: "1rem", fontWeight: 400, color: "var(--muted)" }}>
                / target {criteria.active_reps.target}
              </span>
            </div>
            <p className="muted" style={{ margin: "0.5rem 0 0", fontSize: "0.875rem" }}>
              {criteria.active_reps.details}
            </p>
          </section>

          {/* Criterion 2: Route Cycles */}
          <section className="card" aria-labelledby="crit-2-heading" style={{ margin: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "0.5rem" }}>
              <span style={{ fontSize: "0.8rem", textTransform: "uppercase", fontWeight: 700, color: "var(--muted)" }}>
                Criterion 2 · Operations
              </span>
              <span
                style={{
                  padding: "0.15rem 0.5rem",
                  borderRadius: "4px",
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  background: criteria.route_cycles.passed ? "var(--ok)" : "var(--danger)",
                  color: "#fff",
                }}
              >
                {criteria.route_cycles.passed ? "PASS" : "FAIL"}
              </span>
            </div>
            <h3 id="crit-2-heading" style={{ margin: "0 0 0.5rem", fontSize: "1.1rem" }}>
              System Route Cycles
            </h3>
            <div style={{ fontSize: "1.75rem", fontWeight: 700, margin: "0.25rem 0" }}>
              {criteria.route_cycles.routes_7d_count}{" "}
              <span style={{ fontSize: "1rem", fontWeight: 400, color: "var(--muted)" }}>routes in 7d</span>
            </div>
            <p className="muted" style={{ margin: "0.5rem 0 0", fontSize: "0.875rem" }}>
              {criteria.route_cycles.details}
            </p>
          </section>

          {/* Criterion 3: Reorder Follow-Through */}
          <section className="card" aria-labelledby="crit-3-heading" style={{ margin: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "0.5rem" }}>
              <span style={{ fontSize: "0.8rem", textTransform: "uppercase", fontWeight: 700, color: "var(--muted)" }}>
                Criterion 3 · Sales Velocity
              </span>
              <span
                style={{
                  padding: "0.15rem 0.5rem",
                  borderRadius: "4px",
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  background: criteria.reorder_followthrough.passed ? "var(--ok)" : "var(--danger)",
                  color: "#fff",
                }}
              >
                {criteria.reorder_followthrough.passed ? "PASS" : "FAIL"}
              </span>
            </div>
            <h3 id="crit-3-heading" style={{ margin: "0 0 0.5rem", fontSize: "1.1rem" }}>
              Reorder Follow-Through
            </h3>
            <div style={{ fontSize: "1.75rem", fontWeight: 700, margin: "0.25rem 0" }}>
              {(criteria.reorder_followthrough.rate * 100).toFixed(1)}%{" "}
              <span style={{ fontSize: "1rem", fontWeight: 400, color: "var(--muted)" }}>/ target ≥ 85.0%</span>
            </div>
            {/* Visual Gauge Bar */}
            <div
              style={{
                background: "var(--border)",
                borderRadius: "4px",
                height: "8px",
                overflow: "hidden",
                margin: "0.5rem 0",
              }}
            >
              <div
                style={{
                  width: `${Math.min(100, criteria.reorder_followthrough.rate * 100)}%`,
                  background: criteria.reorder_followthrough.passed ? "var(--ok)" : "var(--danger)",
                  height: "100%",
                }}
              />
            </div>
            <p className="muted" style={{ margin: "0.25rem 0 0", fontSize: "0.875rem" }}>
              {criteria.reorder_followthrough.salons_ordered} of {criteria.reorder_followthrough.salons_due} salons ordered within
              7d window.
            </p>
          </section>

          {/* Criterion 4: Receivables Aging */}
          <section className="card" aria-labelledby="crit-4-heading" style={{ margin: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "0.5rem" }}>
              <span style={{ fontSize: "0.8rem", textTransform: "uppercase", fontWeight: 700, color: "var(--muted)" }}>
                Criterion 4 · Credit Health
              </span>
              <span
                style={{
                  padding: "0.15rem 0.5rem",
                  borderRadius: "4px",
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  background: criteria.receivables_aging.passed ? "var(--ok)" : "var(--danger)",
                  color: "#fff",
                }}
              >
                {criteria.receivables_aging.passed ? "PASS" : "FAIL"}
              </span>
            </div>
            <h3 id="crit-4-heading" style={{ margin: "0 0 0.5rem", fontSize: "1.1rem" }}>
              Overdue Aging Curve
            </h3>
            <div style={{ fontSize: "1.75rem", fontWeight: 700, margin: "0.25rem 0" }}>
              {(criteria.receivables_aging.current_ratio * 100).toFixed(1)}%{" "}
              <span style={{ fontSize: "1rem", fontWeight: 400, color: "var(--muted)" }}>/ target ≤ 15.0%</span>
            </div>
            <div style={{ fontSize: "0.875rem", color: criteria.receivables_aging.slope <= 0 ? "var(--ok)" : "var(--danger)" }}>
              Slope: {criteria.receivables_aging.slope <= 0 ? "Improving (" : "Deteriorating ("}
              {(criteria.receivables_aging.slope * 100).toFixed(1)}%)
            </div>
            <p className="muted" style={{ margin: "0.5rem 0 0", fontSize: "0.875rem" }}>
              {criteria.receivables_aging.details}
            </p>
          </section>

          {/* Criterion 5: Daily Digest Reviews */}
          <section className="card" aria-labelledby="crit-5-heading" style={{ margin: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "0.5rem" }}>
              <span style={{ fontSize: "0.8rem", textTransform: "uppercase", fontWeight: 700, color: "var(--muted)" }}>
                Criterion 5 · Governance
              </span>
              <span
                style={{
                  padding: "0.15rem 0.5rem",
                  borderRadius: "4px",
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  background: criteria.daily_digest.passed ? "var(--ok)" : "var(--danger)",
                  color: "#fff",
                }}
              >
                {criteria.daily_digest.passed ? "PASS" : "FAIL"}
              </span>
            </div>
            <h3 id="crit-5-heading" style={{ margin: "0 0 0.5rem", fontSize: "1.1rem" }}>
              Daily Anomaly Digest
            </h3>
            <div style={{ fontSize: "1.75rem", fontWeight: 700, margin: "0.25rem 0" }}>
              {criteria.daily_digest.consecutive_reviewed_days}{" "}
              <span style={{ fontSize: "1rem", fontWeight: 400, color: "var(--muted)" }}>
                / target ≥ {criteria.daily_digest.target_days} days
              </span>
            </div>
            {/* Visual Streak Progress Bar */}
            <div
              style={{
                background: "var(--border)",
                borderRadius: "4px",
                height: "8px",
                overflow: "hidden",
                margin: "0.5rem 0",
              }}
            >
              <div
                style={{
                  width: `${Math.min(100, (criteria.daily_digest.consecutive_reviewed_days / criteria.daily_digest.target_days) * 100)}%`,
                  background: criteria.daily_digest.passed ? "var(--ok)" : "var(--warning)",
                  height: "100%",
                }}
              />
            </div>
            <p className="muted" style={{ margin: "0.25rem 0 0", fontSize: "0.875rem" }}>
              {criteria.daily_digest.details}
            </p>
          </section>
        </div>
      )}

      {/* Rolling 4-Week Aging Curve Detailed Breakdown */}
      {criteria && (
        <section className="card" aria-labelledby="aging-breakdown-heading">
          <h2 id="aging-breakdown-heading" style={{ margin: "0 0 0.5rem", fontSize: "1.15rem" }}>
            Rolling 4-Week Overdue Receivables Aging Trend
          </h2>
          <p className="muted" style={{ margin: "0 0 1rem", fontSize: "0.875rem" }}>
            Instituted under CTL-14 to guarantee credit discipline before scaling. Ratios reflect overdue debt (&gt;30 days)
            relative to total receivables.
          </p>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(4, 1fr)",
              gap: "1rem",
              textAlign: "center",
            }}
          >
            {criteria.receivables_aging.rolling_weeks.map((val, idx) => {
              const weekLabel = idx === 3 ? "Current Week" : `Week -${3 - idx}`;
              const pct = (val * 100).toFixed(1);
              return (
                <div
                  key={`week-card-${weekLabel}`}
                  style={{
                    padding: "0.75rem",
                    borderRadius: "var(--radius-s)",
                    background: "var(--bg)",
                    border: "1px solid var(--border)",
                  }}
                >
                  <div style={{ fontSize: "0.8rem", color: "var(--muted)", fontWeight: 600 }}>{weekLabel}</div>
                  <div style={{ fontSize: "1.35rem", fontWeight: 700, margin: "0.25rem 0" }}>{pct}%</div>
                  <div
                    style={{
                      height: "6px",
                      background: "var(--border)",
                      borderRadius: "3px",
                      overflow: "hidden",
                      marginTop: "0.5rem",
                    }}
                  >
                    <div
                      style={{
                        height: "100%",
                        width: `${Math.min(100, val * 100)}%`,
                        background: val <= 0.15 ? "var(--ok)" : "var(--danger)",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Daily Digest Review History Table */}
      <section className="card" aria-labelledby="digest-history-heading">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "0.75rem",
            flexWrap: "wrap",
            gap: "0.5rem",
          }}
        >
          <div>
            <h2 id="digest-history-heading" style={{ margin: 0, fontSize: "1.15rem" }}>
              Owner Anomaly Digest Review Log (CTL-10)
            </h2>
            <p className="muted" style={{ margin: "0.25rem 0 0", fontSize: "0.875rem" }}>
              Append-only audit trail of daily operational reviews signed at AAL2.
            </p>
          </div>
          {isOwner && (
            <button
              type="button"
              onClick={() => setShowDigestModal(true)}
              style={{ width: "auto", margin: 0, padding: "0.4rem 0.8rem", fontSize: "0.875rem" }}
            >
              + Acknowledge Daily Digest
            </button>
          )}
        </div>

        {digestReviews.length === 0 ? (
          <p className="muted" style={{ fontStyle: "italic", margin: "1rem 0" }}>
            No daily digest review logs recorded yet.
          </p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border)", textAlign: "left" }}>
                  <th scope="col" style={{ padding: "0.5rem" }}>
                    Operational Date
                  </th>
                  <th scope="col" style={{ padding: "0.5rem" }}>
                    Findings
                  </th>
                  <th scope="col" style={{ padding: "0.5rem" }}>
                    Reviewer
                  </th>
                  <th scope="col" style={{ padding: "0.5rem" }}>
                    Acknowledged At
                  </th>
                  <th scope="col" style={{ padding: "0.5rem" }}>
                    Tamper-Evident Hash
                  </th>
                </tr>
              </thead>
              <tbody>
                {digestReviews.map((r) => (
                  <tr key={r.id} style={{ borderBottom: "1px solid var(--border)" }}>
                    <td style={{ padding: "0.5rem", fontWeight: 600 }}>{r.review_date}</td>
                    <td style={{ padding: "0.5rem" }}>
                      <span
                        style={{
                          display: "inline-block",
                          padding: "0.1rem 0.4rem",
                          borderRadius: "4px",
                          fontSize: "0.75rem",
                          fontWeight: 700,
                          background: r.findings_count === 0 ? "rgba(6, 118, 71, 0.1)" : "rgba(181, 71, 8, 0.1)",
                          color: r.findings_count === 0 ? "var(--ok)" : "var(--warning)",
                        }}
                      >
                        {r.findings_count} anomalies
                      </span>
                    </td>
                    <td style={{ padding: "0.5rem" }}>{r.reviewer_name || r.reviewer_id.slice(0, 8)}</td>
                    <td style={{ padding: "0.5rem" }}>{when(r.acknowledged_at)}</td>
                    <td style={{ padding: "0.5rem", fontFamily: "monospace", fontSize: "0.75rem", color: "var(--muted)" }}>
                      {r.hash_value.slice(0, 16)}...
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Historical Gate Sign-offs Table */}
      <section className="card" aria-labelledby="signoff-history-heading">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "0.75rem",
            flexWrap: "wrap",
            gap: "0.5rem",
          }}
        >
          <div>
            <h2 id="signoff-history-heading" style={{ margin: 0, fontSize: "1.15rem" }}>
              Gate 2 Formal Sign-off History (CTL-14)
            </h2>
            <p className="muted" style={{ margin: "0.25rem 0 0", fontSize: "0.875rem" }}>
              Immutable records of formal Gate exit certifications and governance notes.
            </p>
          </div>
        </div>

        {gateSignoffs.length === 0 ? (
          <p className="muted" style={{ fontStyle: "italic", margin: "1rem 0" }}>
            No formal Gate 2 sign-offs executed yet.
          </p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border)", textAlign: "left" }}>
                  <th scope="col" style={{ padding: "0.5rem" }}>
                    Gate
                  </th>
                  <th scope="col" style={{ padding: "0.5rem" }}>
                    Status
                  </th>
                  <th scope="col" style={{ padding: "0.5rem" }}>
                    Evaluated At
                  </th>
                  <th scope="col" style={{ padding: "0.5rem" }}>
                    Signed By
                  </th>
                  <th scope="col" style={{ padding: "0.5rem" }}>
                    Notes & Remarks
                  </th>
                  <th scope="col" style={{ padding: "0.5rem" }}>
                    Audit Hash
                  </th>
                </tr>
              </thead>
              <tbody>
                {gateSignoffs.map((s) => (
                  <tr key={s.id} style={{ borderBottom: "1px solid var(--border)" }}>
                    <td style={{ padding: "0.5rem", fontWeight: 700 }}>{s.gate_code}</td>
                    <td style={{ padding: "0.5rem" }}>
                      <span
                        style={{
                          display: "inline-block",
                          padding: "0.15rem 0.5rem",
                          borderRadius: "4px",
                          fontSize: "0.75rem",
                          fontWeight: 700,
                          background: s.passed ? "var(--ok)" : "var(--danger)",
                          color: "#fff",
                        }}
                      >
                        {s.passed ? "PASSED" : "FAILED"}
                      </span>
                    </td>
                    <td style={{ padding: "0.5rem" }}>{when(s.evaluated_at)}</td>
                    <td style={{ padding: "0.5rem" }}>{s.signed_by_name || s.signed_by.slice(0, 8)}</td>
                    <td style={{ padding: "0.5rem" }}>{s.notes}</td>
                    <td style={{ padding: "0.5rem", fontFamily: "monospace", fontSize: "0.75rem", color: "var(--muted)" }}>
                      {s.hash_value.slice(0, 16)}...
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Modal: Acknowledge Daily Digest */}
      {showDigestModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="digest-modal-title"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.6)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "1rem",
          }}
        >
          <div
            className="card"
            style={{
              maxWidth: "480px",
              width: "100%",
              margin: 0,
              background: "var(--card)",
              boxShadow: "var(--shadow-lg)",
            }}
          >
            <h2 id="digest-modal-title" style={{ marginTop: 0 }}>
              Acknowledge Daily Anomaly Digest
            </h2>
            <p className="muted" style={{ fontSize: "0.875rem" }}>
              CTL-10 requirement. Logs an immutable record that the Owner has reviewed the daily anomalies and phone reveals.
            </p>

            <form onSubmit={handleAcknowledgeDigest}>
              <div style={{ marginBottom: "1rem" }}>
                <label htmlFor="digest-modal-date">Operational Date</label>
                <input
                  id="digest-modal-date"
                  type="date"
                  value={digestReviewDate}
                  onChange={(e) => setDigestReviewDate(e.target.value)}
                  required
                />
              </div>

              <div style={{ marginBottom: "1rem" }}>
                <label htmlFor="digest-modal-count">Findings Count</label>
                <input
                  id="digest-modal-count"
                  type="number"
                  min="0"
                  step="1"
                  value={digestFindingsCount}
                  onChange={(e) => setDigestFindingsCount(e.target.value)}
                  required
                />
              </div>

              <div style={{ marginBottom: "1.25rem" }}>
                <label htmlFor="digest-modal-notes">Review Summary Notes</label>
                <textarea
                  id="digest-modal-notes"
                  rows={3}
                  value={digestSummaryNotes}
                  onChange={(e) => setDigestSummaryNotes(e.target.value)}
                  placeholder="e.g. Reviewed disputes, phone view caps, and cash handovers. No unverified variances."
                />
              </div>

              <div style={{ display: "flex", gap: "0.75rem" }}>
                <button
                  type="button"
                  onClick={() => setShowDigestModal(false)}
                  className="btn"
                  style={{
                    background: "transparent",
                    color: "var(--fg)",
                    border: "1px solid var(--border)",
                    boxShadow: "none",
                  }}
                >
                  Cancel
                </button>
                <button type="submit" disabled={submittingDigest}>
                  {submittingDigest ? "Recording..." : "Acknowledge at AAL2"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Owner Gate 2 Formal Sign-off */}
      {showSignoffModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="signoff-modal-title"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.6)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "1rem",
          }}
        >
          <div
            className="card"
            style={{
              maxWidth: "520px",
              width: "100%",
              margin: 0,
              background: "var(--card)",
              boxShadow: "var(--shadow-lg)",
            }}
          >
            <h2 id="signoff-modal-title" style={{ marginTop: 0, color: "var(--ok)" }}>
              Formal Gate 2 Sign-off Certification
            </h2>
            <p className="muted" style={{ fontSize: "0.875rem" }}>
              CTL-14 governance milestone. Executing this sign-off creates an immutable audit record sealing Phase 2 and
              authorizing multi-rep territory scaling.
            </p>

            <form onSubmit={handleSignoffGate2}>
              <div
                style={{
                  padding: "0.75rem",
                  borderRadius: "var(--radius-s)",
                  background: "rgba(6, 118, 71, 0.08)",
                  border: "1px solid rgba(6, 118, 71, 0.2)",
                  marginBottom: "1rem",
                  fontSize: "0.875rem",
                }}
              >
                <strong>Validated Telemetry Snapshot:</strong>
                <ul style={{ margin: "0.25rem 0 0", paddingLeft: "1.25rem" }}>
                  <li>Active Reps: {criteria?.active_reps.count} (Target: ≥ 3)</li>
                  <li>Routes in 7d: {criteria?.route_cycles.routes_7d_count}</li>
                  <li>Reorder Follow-Through: {(Number(criteria?.reorder_followthrough.rate) * 100).toFixed(1)}%</li>
                  <li>Overdue Aging Curve: {(Number(criteria?.receivables_aging.current_ratio) * 100).toFixed(1)}%</li>
                  <li>Daily Digest Streak: {criteria?.daily_digest.consecutive_reviewed_days} days</li>
                </ul>
              </div>

              <div style={{ marginBottom: "1rem" }}>
                <label htmlFor="signoff-notes-input">Owner Commentary & Audit Remarks</label>
                <textarea
                  id="signoff-notes-input"
                  rows={3}
                  value={signoffNotes}
                  onChange={(e) => setSignoffNotes(e.target.value)}
                  placeholder="e.g. Verified multi-rep field performance and credit discipline. Ready for Gate 2 transition."
                  required
                />
              </div>

              <div style={{ marginBottom: "1.25rem", display: "flex", alignItems: "flex-start", gap: "0.5rem" }}>
                <input
                  id="signoff-confirm-checkbox"
                  type="checkbox"
                  checked={signoffConfirmed}
                  onChange={(e) => setSignoffConfirmed(e.target.checked)}
                  style={{ width: "auto", minHeight: "auto", marginTop: "0.25rem" }}
                  required
                />
                <label htmlFor="signoff-confirm-checkbox" style={{ margin: 0, fontSize: "0.85rem", fontWeight: 500 }}>
                  I certify as Business Owner (AAL2) that all 5 Gate 2 exit criteria have been verified against live server
                  telemetry and comply with Kiran DMS governance rules.
                </label>
              </div>

              <div style={{ display: "flex", gap: "0.75rem" }}>
                <button
                  type="button"
                  onClick={() => setShowSignoffModal(false)}
                  className="btn"
                  style={{
                    background: "transparent",
                    color: "var(--fg)",
                    border: "1px solid var(--border)",
                    boxShadow: "none",
                  }}
                >
                  Cancel
                </button>
                <button type="submit" disabled={submittingSignoff || !signoffConfirmed}>
                  {submittingSignoff ? "Sealing Sign-off..." : "Certify Gate 2 Sign-off"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}