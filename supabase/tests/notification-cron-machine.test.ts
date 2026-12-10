/**
 * Notification cron machine helpers (migration 20261205200000; docs/api/cron-notifications.md).
 *
 * /api/cron/notifications has no user session. It reads and writes control.notification_queue over
 * the pg DATABASE_URL machine connection (the table owner) through three control.* helpers. No API
 * role may execute them: not anon, not authenticated, not service_role. The app.* functions keep
 * their office gate for signed-in callers. Every queue row here is made inside a rolled-back
 * transaction.
 */
import { describe, expect, it } from "vitest";
import { MANAGER, OWNER, REP_A, run, sqlstate, type Who } from "./helpers/db";

const DENIED = "42501";
const HELPERS = [
  "control.notification_pending(integer)",
  "control.notification_mark_sent(uuid, text)",
  "control.enqueue_due_rep_followups_tx()",
];
const CALLS = [
  "select * from control.notification_pending(25)",
  "select control.notification_mark_sent(gen_random_uuid(), null)",
  "select control.enqueue_due_rep_followups_tx()",
];
const API_ROLES: Who[] = ["anon", "service_role", OWNER, MANAGER, REP_A];

const ROW = "00000000-0000-4000-8000-0000000c0de1";
const seed = `
  insert into control.notification_queue (id, event_kind, recipient_role, recipient_email, subject, body_text, metadata)
  values ('${ROW}', 'order_approved_in_progress', 'salon', 'test-salon@example.com', '[Test] Order approved', '[Test] body', '{}'::jsonb);`;

type Multi = Array<{ rows: Array<Record<string, unknown>> }>;
const last = (r: unknown) =>
  Array.isArray(r) ? ((r as Multi).at(-1)?.rows ?? []) : (r as { rows: Array<Record<string, unknown>> }).rows;

describe("control.* notification helpers: machine connection only", () => {
  it("no API role holds EXECUTE on any helper, and PUBLIC does not either", async () => {
    const { rows } = await run(
      "postgres",
      `select f as fn, r as role, has_function_privilege(r, f, 'execute') as can
       from unnest($1::text[]) f, unnest(array['anon', 'authenticated', 'service_role']) r`,
      [HELPERS],
    );
    expect(rows.filter((x) => x.can)).toEqual([]);
    const pub = await run(
      "postgres",
      `select p.oid::regprocedure::text as fn
       from pg_proc p, unnest($1::text[]) f
       where p.oid = f::regprocedure and exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0)`,
      [HELPERS],
    );
    expect(pub.rows).toEqual([]);
  });

  for (const who of API_ROLES) {
    const label = typeof who === "string" ? who : who.as;
    it(`${label} is denied every helper call (42501)`, async () => {
      for (const sql of CALLS) expect(await sqlstate(who, sql)).toBe(DENIED);
    });
  }

  it("the machine connection drains: sees the pending row, marks it sent, then no longer sees it", async () => {
    const r = await run(
      "postgres",
      `${seed}
       select count(*)::int as n from control.notification_pending(100) where id = '${ROW}';
       select control.notification_mark_sent('${ROW}', null);
       select count(*)::int as n from control.notification_pending(100) where id = '${ROW}';
       select (sent_at is not null) as sent, retry_count from control.notification_queue where id = '${ROW}';`,
    );
    const sets = r as unknown as Multi;
    expect(sets[1].rows[0].n).toBe(1);
    expect(sets[3].rows[0].n).toBe(0);
    expect(sets[4].rows[0]).toEqual({ sent: true, retry_count: 0 });
  });

  it("a failed send bumps retry_count and records the error; five failures drop the row from the batch", async () => {
    const r = await run(
      "postgres",
      `${seed}
       select control.notification_mark_sent('${ROW}', 'HTTP 422') from generate_series(1, 4);
       select retry_count, last_error, (sent_at is null) as unsent from control.notification_queue where id = '${ROW}';
       select count(*)::int as n from control.notification_pending(100) where id = '${ROW}';
       select control.notification_mark_sent('${ROW}', 'HTTP 422');
       select count(*)::int as n from control.notification_pending(100) where id = '${ROW}';`,
    );
    const sets = r as unknown as Multi;
    expect(sets[2].rows[0]).toEqual({ retry_count: 4, last_error: "HTTP 422", unsent: true });
    expect(sets[3].rows[0].n).toBe(1);
    expect(sets[5].rows[0].n).toBe(0);
  });

  it("the follow-up scan runs on the machine connection and returns a count", async () => {
    const rows = last(await run("postgres", "select control.enqueue_due_rep_followups_tx() as n"));
    expect(typeof rows[0].n).toBe("number");
  });
});

describe("app.* notification functions keep their office gate", () => {
  it("owner and manager (AAL2) can still read the batch; a rep is denied", async () => {
    expect(await sqlstate(OWNER, "select * from app.get_pending_notifications(5)")).toBeNull();
    expect(await sqlstate(MANAGER, "select * from app.get_pending_notifications(5)")).toBeNull();
    expect(await sqlstate(REP_A, "select * from app.get_pending_notifications(5)")).toBe(DENIED);
    expect(await sqlstate(REP_A, "select app.mark_notification_sent(gen_random_uuid(), null)")).toBe(DENIED);
    expect(await sqlstate(REP_A, "select app.enqueue_due_rep_followups()")).toBe(DENIED);
  });

  it("anon still cannot reach the app schema functions", async () => {
    expect(await sqlstate("anon", "select * from app.get_pending_notifications(5)")).toBe(DENIED);
    expect(await sqlstate("anon", "select app.enqueue_due_rep_followups()")).toBe(DENIED);
  });
});
