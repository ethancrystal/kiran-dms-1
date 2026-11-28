"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ListState } from "@/components/confirm-action";
import { Notice } from "@/components/notice";
import { rupees } from "@/lib/money";
import { mySession, type Role, rpc } from "@/lib/rpc";

type RevealCapItem = {
  actor_id: string;
  rep_name: string;
  count: number;
};

type ReversalItem = {
  payment_id: string;
  amount_paisa: number;
  reversed_by: string;
  reason: string;
};

type DigestData = {
  date: string;
  reveals_at_cap: RevealCapItem[];
  reversals_above_10k: ReversalItem[];
  unpaid_aged_invoices_count: number;
  audit_chain_valid: boolean;
};

export default function OwnerDigestPage() {
  const [digest, setDigest] = useState<DigestData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<Role | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [me, res] = await Promise.all([mySession(), rpc<DigestData>("owner_digest", {})]);
      setRole(me?.role ?? null);
      setDigest(res);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!loading && role !== "owner") {
    return (
      <main>
        <h1>Owner Daily Digest</h1>
        <p className="error" role="alert">
          This page is only for the business owner.
        </p>
      </main>
    );
  }

  return (
    <>
      <h1>Daily Business & Security Check</h1>
      <p className="muted">
        A simple daily summary of important checks: staff phone reveals, large cash reversals, and unpaid bills.
      </p>

      <ListState loading={loading} error={error} empty={!digest} emptyText="No daily digest available." />

      {!loading && !error && digest && (
        <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem", marginTop: "1rem" }}>
          {/* Card 1: Phone reveals at cap */}
          <section className="card" aria-labelledby="reveals-heading">
            <h2 id="reveals-heading">Phone Number Views (Staff Daily Limit: 20)</h2>
            <p className="muted">
              Sales staff can view up to 20 salon phone numbers per day. Anyone who reached or passed this limit today is listed
              below.
            </p>
            {digest.reveals_at_cap.length === 0 ? (
              <p className="ok">No sales rep reached the daily 20-number limit today. Everything looks normal.</p>
            ) : (
              <ul className="plain">
                {digest.reveals_at_cap.map((r) => (
                  <li key={r.actor_id} style={{ padding: "0.5rem 0", borderBottom: "1px solid var(--border)" }}>
                    <strong>{r.rep_name}</strong> viewed <strong>{r.count} phone numbers</strong> today.
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Card 2: Cash reversals > 10,000 */}
          <section className="card" aria-labelledby="reversals-heading">
            <h2 id="reversals-heading">Large Cash Return Reversals (Over Rs 10,000)</h2>
            <p className="muted">
              Any cash receipt reversal over Rs 10,000 requires direct owner authorization to ensure zero cash leakage.
            </p>
            {digest.reversals_above_10k.length === 0 ? (
              <p className="ok">No large cash payment reversals recorded today.</p>
            ) : (
              <ul className="plain">
                {digest.reversals_above_10k.map((rev) => (
                  <li key={rev.payment_id} style={{ padding: "0.5rem 0", borderBottom: "1px solid var(--border)" }}>
                    <p>
                      <strong>Amount: {rupees(Number(rev.amount_paisa))}</strong>
                    </p>
                    <p className="muted">Reason given: {rev.reason}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Card 3: Overdue unpaid invoices */}
          <section className="card" aria-labelledby="overdue-heading">
            <h2 id="overdue-heading">Overdue Unpaid Bills</h2>
            <p className="muted">Invoices that have passed their payment due date and still have an unpaid balance.</p>
            {digest.unpaid_aged_invoices_count === 0 ? (
              <p className="ok">There are no overdue unpaid bills today.</p>
            ) : (
              <p>
                <strong>{digest.unpaid_aged_invoices_count} bill(s)</strong> are currently overdue.{" "}
                <Link href="/office/receivables">View unpaid balances and customer statements</Link>
              </p>
            )}
          </section>

          {/* Card 4: Audit chain integrity */}
          <section className="card" aria-labelledby="audit-heading">
            <h2 id="audit-heading">System History & Accountability Log</h2>
            <p className="muted">Every money, stock, and approval action is permanently sealed in an append-only audit trail.</p>
            {digest.audit_chain_valid ? (
              <p className="ok">System audit history is completely intact and verified.</p>
            ) : (
              <p className="error" role="alert">
                Warning: Please check the system audit log.
              </p>
            )}
          </section>
        </div>
      )}
    </>
  );
}
