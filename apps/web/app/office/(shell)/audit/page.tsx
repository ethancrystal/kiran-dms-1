"use client";
import type { AuditEventRow } from "@kiran/shared";
import { useCallback, useEffect, useState } from "react";
import { ListState } from "@/components/confirm-action";
import { Notice } from "@/components/notice";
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
  const [tableFilter, setTableFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyReminder, setBusyReminder] = useState(false);

  const load = useCallback(async (tableName: string, beforeSeq?: number | null) => {
    setError(null);
    try {
      const [me, list] = await Promise.all([
        mySession(),
        rpc<AuditEventRow[]>("office_audit_events", {
          p_limit: 100,
          p_table: tableName.trim() || null,
          p_before_seq: beforeSeq ?? null,
        }),
      ]);
      setSession(me);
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
      <h1>Audit &amp; reminders</h1>
      <p className="muted">
        Append-only audit chain recorded automatically by the database (`control.audit_event`), plus manual approval reminder
        dispatch. Owner at AAL2 only.
      </p>

      {session?.role === "owner" && (
        <section className="card" aria-labelledby="reminders-h">
          <h2 id="reminders-h">Approval reminders</h2>
          <p className="muted">
            Checks pending discounts, stock adjustments, delivery approvals, unsettled deliveries, and salon approvals inside
            Karachi hours. When mail credentials are not set, due items are recorded cleanly without external sending.
          </p>
          <button type="button" className="inline" disabled={busyReminder} onClick={() => void runReminders()}>
            {busyReminder ? "Running reminder pass…" : "Run due approval reminders now"}
          </button>
          {notice && <Notice>{notice}</Notice>}
        </section>
      )}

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
