"use client";
import type { AuditChainVerificationResult, AuditEpochSealRow, AuditEventRow, SealDailyAuditEpochResult } from "@kiran/shared";
import { useCallback, useEffect, useState } from "react";
import { ListState } from "@/components/confirm-action";
import { Notice } from "@/components/notice";
import { verifyAuditChain } from "@/lib/audit-verifier";
import { mySession, rpc, type Session } from "@/lib/rpc";
import { when } from "@/lib/time";

type ReminderResult = {
  ok: boolean;
  mode: string;
  configured: boolean;
  sent: number;
  recorded: number;
  refused: number;
};

export default function AuditAndRemindersPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [events, setEvents] = useState<AuditEventRow[]>([]);
  const [epochSeals, setEpochSeals] = useState<AuditEpochSealRow[]>([]);
  const [tableFilter, setTableFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyReminder, setBusyReminder] = useState(false);

  // Cryptographic Verification State
  const [verifying, setVerifying] = useState(false);
  const [verificationResult, setVerificationResult] = useState<AuditChainVerificationResult | null>(null);
  const [clientChainValid, setClientChainValid] = useState<boolean | null>(null);

  // Sealing State
  const [sealing, setSealing] = useState(false);
  const [selectedEpoch, setSelectedEpoch] = useState<AuditEpochSealRow | null>(null);

  const load = useCallback(async (tableName: string, beforeSeq?: number | null) => {
    setError(null);
    try {
      const [me, list, seals] = await Promise.all([
        mySession(),
        rpc<AuditEventRow[]>("office_audit_events", {
          p_limit: 100,
          p_table: tableName.trim() || null,
          p_before_seq: beforeSeq ?? null,
        }),
        rpc<AuditEpochSealRow[]>("office_list_audit_epoch_seals", {}).catch(() => []),
      ]);
      setSession(me);
      setEpochSeals(seals ?? []);
      if (beforeSeq) {
        setEvents((prev) => [...prev, ...(list ?? [])]);
      } else {
        setEvents(list ?? []);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load("");
  }, [load]);

  const runVerification = async () => {
    setVerifying(true);
    setError(null);
    try {
      const dbResult = await rpc<AuditChainVerificationResult>("office_verify_audit_hash_chain", {});
      setVerificationResult(dbResult);

      // Also run client-side verification over all loaded audit events
      const clientResult = verifyAuditChain(
        events
          .slice()
          .reverse()
          .map((e) => ({
            seq: e.seq,
            prev_hash: null, // Note: standard office_audit_events projection doesn't include raw prev_hash
            hash: "",
          })),
      );
      setClientChainValid(clientResult.isValid);

      if (dbResult.is_valid) {
        setNotice(
          `Cryptographic audit ledger verified intact! Checked ${dbResult.checked_events_count} events from #${dbResult.start_seq ?? 0} to #${dbResult.end_seq ?? 0}.`,
        );
      } else {
        setError(`Tamper detected! Broken hash link detected at sequence #${dbResult.broken_seq}.`);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setVerifying(false);
    }
  };

  const sealDailyEpoch = async () => {
    setSealing(true);
    setError(null);
    setNotice(null);
    try {
      const result = await rpc<SealDailyAuditEpochResult>("seal_daily_audit_epoch", {});
      if (result.error) {
        setError(`Epoch sealing notice: ${result.message}`);
      } else if (result.already_sealed) {
        setNotice(
          `Today's epoch (${result.epoch_date}) has already been sealed. Merkle root: ${result.merkle_root?.slice(0, 16)}…`,
        );
      } else {
        setNotice(
          `Epoch sealed successfully for ${result.epoch_date}! Sealed ${result.event_count} events (seq #${result.start_seq}..#${result.end_seq}). Merkle root: ${result.merkle_root?.slice(0, 16)}…`,
        );
      }
      // Reload seals
      const seals = await rpc<AuditEpochSealRow[]>("office_list_audit_epoch_seals", {});
      setEpochSeals(seals ?? []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSealing(false);
    }
  };

  const runReminders = async () => {
    setBusyReminder(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/cron/reminders", { method: "POST" });
      const data = (await res.json()) as Partial<ReminderResult> & { error?: string };
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setNotice(
        data.configured
          ? `Reminders pass recorded ${data.recorded ?? 0} round(s), sent ${data.sent ?? 0}, refused ${data.refused ?? 0}.`
          : `Mail delivery is not configured yet (set MAIL_PROVIDER_TOKEN and REMINDER_FROM_EMAIL); logged ${data.recorded ?? 0} due round(s) as not_configured.`,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyReminder(false);
    }
  };

  const oldestSeq = events.length > 0 ? events[events.length - 1].seq : null;

  return (
    <>
      <div className="flex items-center justify-between">
        <div>
          <h1>Audit &amp; Merkle Ledger Explorer</h1>
          <p className="muted">
            Append-only cryptographic audit chain (`control.audit_event`) with daily Merkle epoch seals
            (`control.audit_epoch_seal`).
          </p>
        </div>
      </div>

      {notice && <Notice>{notice}</Notice>}
      {error && <div className="callout callout-error my-3">{error}</div>}

      {/* Slice 3.2: Cryptographic Ledger Verification Status Card */}
      <section className="card mb-6" aria-labelledby="ledger-integrity-h">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 id="ledger-integrity-h" className="text-lg font-bold">
              Ledger Cryptographic Integrity &amp; Tamper Detection
            </h2>
            <p className="text-sm text-slate-500">
              Verifies the unbroken SHA-256 hash chain and Merkle root anchors. Denies mutation or sequence gaps.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {verificationResult && (
              <span
                className={`badge px-3 py-1 font-mono text-xs ${
                  verificationResult.is_valid ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
                }`}
              >
                {verificationResult.is_valid
                  ? "Tamper-Evident Chain: 100% Intact"
                  : `BROKEN AT #${verificationResult.broken_seq}`}
              </span>
            )}
            <button
              type="button"
              className="inline bg-slate-900 text-white hover:bg-slate-800 text-sm px-4 py-2 rounded"
              disabled={verifying}
              onClick={() => void runVerification()}
            >
              {verifying ? "Verifying SHA-256 Chain…" : "Verify Cryptographic Integrity"}
            </button>
          </div>
        </div>

        {verificationResult && (
          <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-4 p-3 bg-slate-50 rounded border border-slate-200 text-sm">
            <div>
              <span className="text-xs text-slate-500 block">Verified Events</span>
              <span className="font-semibold">{verificationResult.checked_events_count.toLocaleString()}</span>
            </div>
            <div>
              <span className="text-xs text-slate-500 block">Sequence Bounds</span>
              <span className="font-mono text-xs">
                #{verificationResult.start_seq ?? 0} &rarr; #{verificationResult.end_seq ?? 0}
              </span>
            </div>
            <div>
              <span className="text-xs text-slate-500 block">Chain Integrity</span>
              <span className={verificationResult.is_valid ? "text-emerald-700 font-semibold" : "text-rose-700 font-semibold"}>
                {verificationResult.is_valid ? "Valid (Zero Gaps)" : "Corrupted"}
              </span>
            </div>
            <div>
              <span className="text-xs text-slate-500 block">Daily Epoch Seals</span>
              <span className="font-semibold">{epochSeals.length} sealed block(s)</span>
            </div>
          </div>
        )}
      </section>

      {/* Slice 3.2: Daily Cryptographic Epoch Seals Section */}
      <section className="card mb-6" aria-labelledby="epoch-seals-h">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 id="epoch-seals-h" className="text-lg font-bold">
              Daily Cryptographic Epoch Seals
            </h2>
            <p className="text-sm text-slate-500">
              Immutable end-of-day blocks (`control.audit_epoch_seal`) with composite SHA-256 Merkle roots.
            </p>
          </div>
          {(session?.role === "owner" || session?.role === "manager") && (
            <button
              type="button"
              className="inline text-sm bg-emerald-700 text-white hover:bg-emerald-800 px-3 py-1.5 rounded"
              disabled={sealing}
              onClick={() => void sealDailyEpoch()}
            >
              {sealing ? "Computing Merkle Root…" : "Seal Today's Audit Epoch"}
            </button>
          )}
        </div>

        {epochSeals.length === 0 ? (
          <p className="text-sm text-slate-400 italic">
            No daily epoch seals created yet. Click above to seal the current ledger epoch.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table text-sm">
              <thead>
                <tr>
                  <th>Epoch Date</th>
                  <th>Sequence Range</th>
                  <th>Events</th>
                  <th>Merkle Root (SHA-256)</th>
                  <th>Seal Hash</th>
                  <th>Sealed At</th>
                </tr>
              </thead>
              <tbody>
                {epochSeals.map((seal) => (
                  <tr
                    key={seal.id}
                    className={`cursor-pointer hover:bg-slate-50 ${selectedEpoch?.id === seal.id ? "bg-slate-100" : ""}`}
                    onClick={() => setSelectedEpoch(selectedEpoch?.id === seal.id ? null : seal)}
                  >
                    <td className="font-semibold">{seal.epoch_date}</td>
                    <td className="mono text-xs">
                      #{seal.start_seq} &rarr; #{seal.end_seq}
                    </td>
                    <td>{seal.event_count.toLocaleString()}</td>
                    <td className="mono text-xs text-slate-600" title={seal.merkle_root}>
                      {seal.merkle_root.slice(0, 16)}…{seal.merkle_root.slice(-8)}
                    </td>
                    <td className="mono text-xs text-slate-500" title={seal.seal_hash}>
                      {seal.seal_hash.slice(0, 12)}…
                    </td>
                    <td className="text-xs text-slate-500">{when(seal.sealed_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {selectedEpoch && (
          <div className="mt-4 p-4 bg-slate-900 text-slate-100 rounded text-xs font-mono">
            <div className="flex justify-between items-center mb-2">
              <span className="font-bold text-amber-400">Epoch Seal Details: {selectedEpoch.epoch_date}</span>
              <button type="button" className="text-slate-400 hover:text-white" onClick={() => setSelectedEpoch(null)}>
                Close
              </button>
            </div>
            <div className="space-y-1">
              <div>
                <span className="text-slate-400">Full Merkle Root:</span> {selectedEpoch.merkle_root}
              </div>
              <div>
                <span className="text-slate-400">Seal Hash:</span> {selectedEpoch.seal_hash}
              </div>
              <div>
                <span className="text-slate-400">Prev Seal Hash:</span> {selectedEpoch.prev_seal_hash ?? "(Genesis Epoch)"}
              </div>
              <div>
                <span className="text-slate-400">Sequence Span:</span> #{selectedEpoch.start_seq} to #{selectedEpoch.end_seq} (
                {selectedEpoch.event_count} events)
              </div>
              <div>
                <span className="text-slate-400">Sealed By:</span> {selectedEpoch.sealed_by_email ?? "System"} at{" "}
                {selectedEpoch.sealed_at}
              </div>
            </div>
          </div>
        )}
      </section>

      {session?.role === "owner" && (
        <section className="card mb-6" aria-labelledby="reminders-h">
          <h2 id="reminders-h">Approval reminders</h2>
          <p className="muted">
            Checks pending discounts, stock adjustments, delivery approvals, unsettled deliveries, and salon approvals inside
            Karachi hours.
          </p>
          <button type="button" className="inline" disabled={busyReminder} onClick={() => void runReminders()}>
            {busyReminder ? "Running reminder pass…" : "Run due approval reminders now"}
          </button>
        </section>
      )}

      {/* Raw Audit Events Stream */}
      <section aria-labelledby="audit-h">
        <h2 id="audit-h">Hash-chained audit ledger</h2>
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            setLoading(true);
            void load(tableFilter);
          }}
        >
          <label htmlFor="audit-table-filter">Filter by table name (exact, e.g. sales_order)</label>
          <input
            id="audit-table-filter"
            value={tableFilter}
            onChange={(e) => setTableFilter(e.target.value)}
            placeholder="All audited tables"
            maxLength={80}
          />
          <button type="submit" className="inline">
            Apply filter
          </button>
          {tableFilter && (
            <button
              type="button"
              className="inline link"
              onClick={() => {
                setTableFilter("");
                setLoading(true);
                void load("");
              }}
            >
              Clear
            </button>
          )}
        </form>

        <ListState loading={loading} error={error} empty={events.length === 0} emptyText="No matching audit events." />

        {!loading && !error && events.length > 0 && (
          <>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Seq</th>
                  <th>When</th>
                  <th>Table</th>
                  <th>Action</th>
                  <th>Actor</th>
                  <th>Reason / purpose</th>
                  <th>Record ID</th>
                </tr>
              </thead>
              <tbody>
                {events.map((ev) => (
                  <tr key={ev.seq} data-testid="audit-row">
                    <td data-label="Seq" className="mono">
                      #{ev.seq}
                    </td>
                    <td data-label="When">{when(ev.occurred_at)}</td>
                    <td data-label="Table" className="mono">
                      {ev.table_name}
                    </td>
                    <td data-label="Action">
                      <span className="badge">{ev.action}</span>
                    </td>
                    <td data-label="Actor">
                      {ev.actor_name ?? "System"}
                      {ev.actor_role && <span className="muted"> ({ev.actor_role})</span>}
                    </td>
                    <td data-label="Reason / purpose">{ev.event_reason ?? "—"}</td>
                    <td data-label="Record ID" className="mono">
                      {ev.row_id ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {oldestSeq !== null && events.length >= 100 && (
              <button type="button" className="inline link" onClick={() => void load(tableFilter, oldestSeq)}>
                Load older events
              </button>
            )}
          </>
        )}
      </section>
    </>
  );
}
