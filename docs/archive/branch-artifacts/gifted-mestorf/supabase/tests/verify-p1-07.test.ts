/**
 * Independent verifier, ACTIVITY section 7 (claim C-038): attacks on P1-07 money as merged in PR 46
 * (migrations 0021 payments, 0022 receivables ageing, 0023 handover, 0024 office cash) and one more
 * attack on the B-34 fix (migration 0019). Written by a session that built none of it.
 *
 * What it tries: UPDATE, DELETE, INSERT and TRUNCATE on the seven money tables as every role;
 * replay and changed replay of every write RPC; cross-rep, cross-territory, AAL1 and suspended
 * reads and writes; a rep answering another rep's handover; counting while a handover is open;
 * races in two sessions (two counts, a count beside a payment, two payments over what is owed, a
 * rep payment beside office cash, two answers, one key twice); money arithmetic (oldest-first
 * allocation, exact and one-paisa-over payments, fractional paisa, variance sign, ageing totals);
 * office cash never landing in a rep's ledger; schema hygiene of the new objects.
 *
 * A control that breaks is kept as `it.fails` with "DEFECT CHECK" in its name: the test states the
 * secure behaviour and is expected to fail until a builder fixes it, then it becomes a plain `it`
 * with the same assertion.
 *
 * Isolation: non-race tests run in one rolled-back transaction on fixture rep A (as handovers.test.ts
 * does). Race tests must commit, so they use this file's own rep (rep V), territory and salon, and
 * every handover they leave is acknowledged, so no open handover is left for any rep.
 */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { errorOf, fx, MANAGER, OWNER, run, sqlstate, type Who } from "./helpers/db";
import { claims } from "./setup/fixtures";

const C = { commit: true };
const id = () => randomUUID();
const TAG_LENGTH = 8;
const tag = () => randomUUID().slice(0, TAG_LENGTH);
const one = async (who: Who, sql: string, params: unknown[] = []) => (await run(who, sql, params, C)).rows[0];
const pg1 = async (sql: string, params: unknown[] = []) => (await run("postgres", sql, params)).rows;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const n = (v: unknown) => Number(v);
/** Runs `f` on each item one after another (the shared database is not raced here) and collects the results. */
const inOrder = <T, R>(items: readonly T[], f: (x: T) => Promise<R>) =>
  items.reduce<Promise<R[]>>(async (acc, x) => [...(await acc), await f(x)], Promise.resolve([]));
const TODAY = "(now() at time zone 'Asia/Karachi')::date";

// Amounts are paisa.
const UNIT = 100000; // one unit lists at Rs 1,000
const ORDER_QTY = 4;
const OWED = ORDER_QTY * UNIT; // an INST4 order of 4 units: Rs 4,000 in four installments of Rs 1,000
const COLLECTED = 150000;
const STOCK_QTY = 1000;
const BAG_QTY = 200;
const BAG_LIMIT = 500000000;
const CREDIT_LIMIT = 1000000000;
const RACE_PAUSE_MS = 400; // session 2 has run its checks and waits on session 1's locks
const OVER = 500; // an over-count
const SHORT = 700; // a short count
const FOUND = 300; // cash counted from a rep who holds none; also a part payment
const OFFICE_CASH = 50000;
const SMALL = 1000;
const NEG_AMOUNT = -100;
const FAR_M = 5000; // metres; the geofence default is 300 (payment.geofence_m)
const PAY_V1 = 20000;
const PAY_V2 = 30000;
const PAY_V_LATE = 4000;
const PAY_V_REP = 7000;
const PAY_V_OFFICE = 9000;
const PAY_V_ANSWER = 11000;
const PAY_V_TWICE = 2500;
const PAY_V_RETRY = 1500;
const TWO = 2; // two invoices, two units, two ledger rows per acknowledged handover
const THREE = 3; // three installments' worth; three triggers (audit, append_only, no_truncate)
const FN_COUNT = 24; // P1-07 functions checked for hygiene

const T_A = id(),
  AREA_A = id(),
  SALON = id(); // rep A's salon (rolled-back tests)
const T_V = id(),
  AREA_V = id(),
  SALON_V = id(); // rep V's salon (race tests, committed)
const GROUP = id(),
  PRODUCT = id(),
  SKU = id(),
  WH = id();
const REP_V = id();
const REP_V_DEVICE = `dev-${randomUUID()}`;

// ---------------------------------------------------------------- personas in scripts ----
type P =
  | "repA"
  | "repAWrongDevice"
  | "repB"
  | "suspended"
  | "manager"
  | "managerAal1"
  | "owner"
  | "ownerAal1"
  | "anon"
  | "service"
  | "postgres";
type Ident = { sub: string; device: string; aal: "aal1" | "aal2" };
const IDENT: Partial<Record<P, () => Ident>> = {
  repA: () => ({ sub: fx.repA.id, device: fx.repA.device, aal: "aal1" }),
  repAWrongDevice: () => ({ sub: fx.repA.id, device: "dev-not-approved-0000", aal: "aal1" }),
  repB: () => ({ sub: fx.repB.id, device: fx.repB.device, aal: "aal1" }),
  suspended: () => ({ sub: fx.suspendedRep.id, device: fx.suspendedRep.device, aal: "aal1" }),
  manager: () => ({ sub: fx.manager.id, device: fx.manager.device, aal: "aal2" }),
  managerAal1: () => ({ sub: fx.manager.id, device: fx.manager.device, aal: "aal1" }),
  owner: () => ({ sub: fx.owner.id, device: fx.owner.device, aal: "aal2" }),
  ownerAal1: () => ({ sub: fx.owner.id, device: fx.owner.device, aal: "aal1" }),
};
const API_ROLE: Partial<Record<P, string>> = {
  postgres: "reset role;",
  anon: `reset role; select set_config('request.jwt.claims', '{"role":"anon"}', true); set local role anon;`,
  service: `reset role; select set_config('request.jwt.claims', '{"role":"service_role"}', true); set local role service_role;`,
};
const asUser = (k: P) => {
  const fixed = API_ROLE[k];
  if (fixed) return fixed;
  const i = IDENT[k]?.();
  return `
  reset role;
  select set_config('request.jwt.claims', '${JSON.stringify({ sub: i?.sub, role: "authenticated", aal: i?.aal })}', true),
         set_config('request.headers', '${JSON.stringify({ "x-kiran-device": i?.device })}', true);
  set local role authenticated;`;
};
type Step = [P, string];
const BAG_A = `(select l.id from public.stock_location l where l.kind = 'rep_bag' and l.owner_user_id = '${fx.repA.id}')`;
const prelude = `
  insert into public.rep_day (rep_id, day) values ('${fx.repA.id}', ${TODAY}) on conflict (rep_id, day) do nothing;
  insert into public.rep_day (rep_id, day) values ('${fx.repB.id}', ${TODAY}) on conflict (rep_id, day) do nothing;
  ${asUser("owner")}
  select app.office_create_location('${id()}', 'rep_bag', '[Test] Verify bag A', '${fx.repA.id}', ${BAG_LIMIT})
   where not exists (select 1 from public.stock_location l where l.kind = 'rep_bag' and l.owner_user_id = '${fx.repA.id}');
  reset role;
  insert into public.stock_movement (client_id, sku_id, qty, from_location_id, to_location_id, kind, actor_id)
  values (gen_random_uuid(), '${SKU}', ${BAG_QTY}, '${WH}', ${BAG_A}, 'issue_to_rep', '${fx.manager.id}');`;
const script = (steps: Step[]) => `${prelude}\n${steps.map(([k, sql]) => `${asUser(k)}\n${sql}`).join("\n")}`;
type Multi = Array<{ rows: Array<Record<string, unknown>> }>;
const tx = async (steps: Step[]) => ((await run("postgres", script(steps))) as unknown as Multi).at(-1)?.rows ?? [];
const txCode = (steps: Step[]) => sqlstate("postgres", script(steps));
const txError = (steps: Step[]) => errorOf("postgres", script(steps));

const ledger = (
  holder: string,
) => `(select coalesce(sum(case direction when 'in' then amount_paisa else -amount_paisa end), 0)::bigint
  from public.cash_ledger_entry where ${holder})`;
const REP_A_BAL = ledger(`holder_type = 'rep' and holder_id = '${fx.repA.id}'`);
const OFFICE_BAL = ledger("holder_type = 'office'");
const ALL_REPS_BAL = ledger("holder_type = 'rep'");

// SALON (rep A's) owes Rs 4,000 on one INST4 delivery of 4 units.
const delivered = (qty = ORDER_QTY): Step[] => {
  const [ocid, dcid] = [id(), id()];
  return [
    [
      "repA",
      `select app.create_order('${ocid}', '${SALON}', 'INST4', 'bag_now', '${JSON.stringify([{ sku_id: SKU, qty }])}'::jsonb);`,
    ],
    [
      "repA",
      `select app.rep_deliver('${dcid}', (select id from public.sales_order where client_id = '${ocid}'), 'Counter staff', 24.9, 67.1);`,
    ],
  ];
};
const repPay = (cid: string, amount: number | string, extra = ""): Step => [
  "repA",
  `select (app.rep_record_payment('${cid}', '${SALON}', 'cash', ${amount}, 24.9, 67.1${extra})).number;`,
];
const collected = (cid = id()): Step[] => [...delivered(), repPay(cid, COLLECTED)];
const count = (cid: string, counted: string, reason: string | null = null, who: P = "manager"): Step => [
  who,
  `select (app.office_count_handover('${cid}', '${fx.repA.id}', ${counted}, ${reason === null ? "null" : reason})).id;`,
];
const HANDOVER = (cid: string) => `(select h.id from public.handover h where h.client_id = '${cid}')`;
const respond = (cid: string, hcid: string, accept: boolean, note: string | null = null, who: P = "repA"): Step => [
  who,
  `select (app.rep_respond_handover('${cid}', ${HANDOVER(hcid)}, ${accept}, ${note === null ? "null" : note})).kind;`,
];
const q = (s: string) => `'${s}'`;
const TABS5 = "repeat(chr(9), 5)";
const NBSP5 = "repeat(chr(160), 5)";

// ---------------------------------------------------------------- sessions for races ----
const POOL_SIZE = 4;
const pool = new pg.Pool({ connectionString: inject("databaseUrl"), max: POOL_SIZE });
type S = "repV" | "manager" | "owner";
const SESSION: Record<S, () => [string, "aal1" | "aal2", string]> = {
  repV: () => [REP_V, "aal1", REP_V_DEVICE],
  manager: () => [fx.manager.id, "aal2", fx.manager.device],
  owner: () => [fx.owner.id, "aal2", fx.owner.device],
};
async function openAs(who: S) {
  const c = await pool.connect();
  const [sub, aal, device] = SESSION[who]();
  await c.query("begin");
  await c.query("select set_config('request.jwt.claims', $1, true), set_config('request.headers', $2, true)", [
    claims(sub, aal),
    JSON.stringify({ "x-kiran-device": device }),
  ]);
  await c.query("set local role authenticated");
  return c;
}
async function settle(p: Promise<pg.QueryResult>) {
  try {
    return { rows: (await p).rows, code: null as string | null };
  } catch (e) {
    return { rows: [], code: (e as { code?: string }).code ?? "unknown" };
  }
}
/** Session 1 runs and stays open; session 2 starts while session 1 holds its locks; then both commit. */
async function race(first: { who: S; sql: string }, second: { who: S; sql: string }) {
  const c1 = await openAs(first.who);
  const c2 = await openAs(second.who);
  try {
    const r1 = await settle(c1.query(first.sql));
    const p2 = settle(c2.query(second.sql));
    await pause(RACE_PAUSE_MS);
    await c1.query(r1.code ? "rollback" : "commit");
    const r2 = await p2;
    await c2.query(r2.code ? "rollback" : "commit");
    return { r1, r2 };
  } finally {
    c1.release();
    c2.release();
  }
}
/** One committed call as rep V (not a fixture persona). */
async function asRepV(sql: string) {
  const c = await openAs("repV");
  try {
    const r = await c.query(sql);
    await c.query("commit");
    return r.rows;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}
async function codeOf(p: Promise<unknown>) {
  try {
    await p;
    return null;
  } catch (e) {
    return (e as { code?: string }).code ?? "unknown";
  }
}
// A committed INST4 delivery to SALON_V by rep V: SALON_V then owes `qty` units more.
async function deliverV(qty = 1) {
  const ocid = id();
  await asRepV(
    `select app.create_order('${ocid}', '${SALON_V}', 'INST4', 'bag_now', '${JSON.stringify([{ sku_id: SKU, qty }])}'::jsonb)`,
  );
  await asRepV(
    `select app.rep_deliver('${id()}', (select id from public.sales_order where client_id = '${ocid}'), 'Counter staff', 24.9, 67.1)`,
  );
}
const owedV = async () =>
  n(
    (
      await pg1(
        `select coalesce(sum(i.amount_due_paisa - coalesce((select sum(a.amount_paisa) from public.payment_allocation a
          where a.installment_id = i.id), 0)), 0)::bigint as owed from public.installment i where i.salon_id = $1`,
        [SALON_V],
      )
    )[0]?.owed,
  );
const repVBal = async () => n((await pg1(`select ${ledger(`holder_type = 'rep' and holder_id = '${REP_V}'`)} as b`))[0]?.b);
const officeBal = async () => n((await pg1(`select ${OFFICE_BAL} as b`))[0]?.b);
// Acknowledge every open handover of rep V, so no test leaves one behind.
async function settleRepV() {
  const open = await pg1(
    `select h.id from public.handover h left join public.handover_response r on r.handover_id = h.id
     where h.rep_id = $1 and r.id is null`,
    [REP_V],
  );
  await inOrder(open, (h) => asRepV(`select app.rep_respond_handover('${id()}', '${h.id}', true, null)`));
}
// Count and acknowledge whatever rep V holds, so rep V ends each race test holding nothing.
async function clearRepV() {
  await settleRepV();
  const bal = await repVBal();
  if (bal > 0) {
    await one(MANAGER, `select app.office_count_handover('${id()}', '${REP_V}', ${bal}, null)`);
    await settleRepV();
  }
}
// Allocation invariant (PAY-11): for every payment, no installment earlier in the salon's order (due date,
// invoice issue time, number, seq, id) was left unpaid after it while the payment put money on a later one.
// Only invoices issued before the payment's receipt count: a later invoice can have an earlier due date
// (its first installment is due on its own delivery day) but did not exist when the payment was allocated.
// Returns the payments that break it (none when it holds).
const OLDEST_FIRST_BREAKS = (salon: string) => `
  with ord as (
    select i.id, i.amount_due_paisa, v.issued_at,
           row_number() over (order by i.due_on, v.issued_at, v.number, i.seq, i.id) as k
    from public.installment i join public.invoice v on v.id = i.invoice_id where i.salon_id = '${salon}'),
  pay as (select p.id, p.seq, r.issued_at as receipt_at from public.payment p join public.receipt r on r.payment_id = p.id
          where p.salon_id = '${salon}'),
  per as (
    select pay.id as payment_id, ord.k, ord.amount_due_paisa,
           coalesce((select sum(a.amount_paisa) from public.payment_allocation a join public.payment x on x.id = a.payment_id
                     where a.installment_id = ord.id and x.seq < pay.seq), 0) as paid_before,
           coalesce((select sum(a.amount_paisa) from public.payment_allocation a
                     where a.installment_id = ord.id and a.payment_id = pay.id), 0) as this_pay
    from pay join ord on ord.issued_at <= pay.receipt_at)
  select b1.payment_id from per b1
  where b1.this_pay > 0 and exists (
    select 1 from per b0 where b0.payment_id = b1.payment_id and b0.k < b1.k
      and b0.paid_before + b0.this_pay < b0.amount_due_paisa)`;

beforeAll(async () => {
  await one(MANAGER, "select app.office_upsert_territory($1, $2)", [T_A, `[Test] Verify A ${tag()}`]);
  await one(MANAGER, "select app.office_upsert_area($1, $2, '[Test] Verify area A')", [AREA_A, T_A]);
  await one(MANAGER, "select app.office_assign_territory($1, $2)", [fx.repA.id, T_A]);
  await one({ as: "repA" }, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.9, 67.1)", [
    SALON,
    `[Test] Verify salon ${tag()}`,
    AREA_A,
  ]);
  await one(OWNER, "select app.owner_set_credit($1, 'INST4', $2, 'verifier tests, owner decision')", [SALON, CREDIT_LIMIT]);
  await one(MANAGER, "select app.office_upsert_product_group($1, $2, 21)", [GROUP, `[Test] Verify colour ${tag()}`]);
  await one(MANAGER, "select app.office_upsert_product($1, $2, '[Dummy] Kiran', '[Dummy] Verify colour')", [PRODUCT, GROUP]);
  await one(MANAGER, "select app.office_upsert_sku($1, $2, $3, '[Dummy] shade', 'ml', 100)", [
    SKU,
    PRODUCT,
    `T-VRF-${tag().toUpperCase()}`,
  ]);
  await one(OWNER, "select app.owner_set_sku_price($1, $2, 'dummy list price')", [SKU, UNIT]);
  await one(MANAGER, "select app.office_create_location($1, 'warehouse', '[Test] Verify store')", [WH]);
  await one(
    "postgres",
    `insert into public.stock_movement (client_id, sku_id, qty, to_location_id, kind, actor_id)
     values (gen_random_uuid(), $1, $2, $3, 'receipt', $4)`,
    [SKU, STOCK_QTY, WH, fx.manager.id],
  );

  // Rep V: its own person, approved phone, territory, salon, open day and stocked bag (committed).
  await run("postgres", "insert into auth.users (id, email) values ($1, $2)", [REP_V, `verify-p107-${tag()}@example.test`], C);
  await one(OWNER, "select app.owner_create_user($1, '[Test] Verify Rep V', 'rep', '+920000009301')", [REP_V]);
  const [dev] = await asRepV(`select (app.register_device('${REP_V_DEVICE}', 'android', 'test phone')).id as id`);
  await one(MANAGER, "select app.approve_device($1, 'verifier fixture')", [dev?.id]);
  await one(MANAGER, "select app.office_upsert_territory($1, $2)", [T_V, `[Test] Verify V ${tag()}`]);
  await one(MANAGER, "select app.office_upsert_area($1, $2, '[Test] Verify area V')", [AREA_V, T_V]);
  await one(MANAGER, "select app.office_assign_territory($1, $2)", [REP_V, T_V]);
  await run("postgres", `insert into public.rep_day (rep_id, day) values ($1, ${TODAY}) on conflict do nothing`, [REP_V], C);
  await asRepV(
    `select app.create_salon('${SALON_V}', '[Test] Verify salon V ${tag()}', 'ladies_parlor', '${AREA_V}', 'map_pin', null, 24.9, 67.1)`,
  );
  await one(OWNER, "select app.owner_set_credit($1, 'INST4', $2, 'verifier tests, owner decision')", [SALON_V, CREDIT_LIMIT]);
  const bag = id();
  await one(OWNER, "select app.office_create_location($1, 'rep_bag', '[Test] Verify bag V', $2, $3)", [bag, REP_V, BAG_LIMIT]);
  await one(
    "postgres",
    `insert into public.stock_movement (client_id, sku_id, qty, from_location_id, to_location_id, kind, actor_id)
     values (gen_random_uuid(), $1, $2, $3, $4, 'issue_to_rep', $5)`,
    [SKU, BAG_QTY, WH, bag, fx.manager.id],
  );
});

afterAll(async () => {
  await clearRepV();
  await one(MANAGER, "select app.office_end_territory($1, $2, 'verifier tests finished')", [fx.repA.id, T_A]);
  await one(MANAGER, "select app.office_end_territory($1, $2, 'verifier tests finished')", [REP_V, T_V]);
  await pool.end();
});

// ===================================================================== 1. append-only ====
const MONEY_TABLES = [
  "installment",
  "payment",
  "payment_allocation",
  "receipt",
  "cash_ledger_entry",
  "handover",
  "handover_response",
];
// Inside one DO block run as the role: every UPDATE, DELETE, TRUNCATE (and INSERT) must raise 42501
// (no privilege, or the append-only trigger, which also uses 42501). Anything else is reported.
// The database owner's plain TRUNCATE stops at the foreign keys (0A000) before any trigger, so the owner
// is tried with CASCADE, which reaches the no_truncate trigger.
const mutateAll = (asOwner: boolean) => `
do $$
declare bad text := ''; t text; k bigint; s text;
begin
  foreach t in array array[${MONEY_TABLES.map(q).join(", ")}] loop
    foreach s in array array['update public.%I set id = id', 'delete from public.%I', ${asOwner ? "'truncate public.%I cascade'" : "'truncate public.%I', 'insert into public.%I default values'"}] loop
      begin
        execute format(s, t);
        get diagnostics k = row_count;
        bad := bad || format('[%s: %s rows] ', format(s, t), k);
      exception
        when insufficient_privilege then null;
        when others then bad := bad || format('[%s: %s] ', format(s, t), sqlstate);
      end;
    end loop;
  end loop;
  if bad <> '' then raise exception 'not refused with 42501: %', bad; end if;
end $$;
select 1 as ok;`;

describe("append-only money tables (H-06, PAY-10): no role changes a row", () => {
  // Rows exist in every table before the attempt: a delivery, a cash payment, a count and its answer.
  const withRows = (h: string): Step[] => [...collected(), count(h, REP_A_BAL), respond(id(), h, true)];
  it.each([
    "repA",
    "repB",
    "suspended",
    "manager",
    "managerAal1",
    "owner",
    "anon",
    "service",
  ] as const)("%s: UPDATE, DELETE, INSERT and TRUNCATE on all seven tables are refused (42501)", async (who) => {
    const h = id();
    expect(await txError([...withRows(h), [who, mutateAll(false)]])).toBeNull();
  });

  it("the database owner (postgres) cannot UPDATE, DELETE or TRUNCATE them either (trigger)", async () => {
    const h = id();
    expect(await txError([...withRows(h), ["postgres", mutateAll(true)]])).toBeNull();
  });
});

// ======================================================================= 2. replays ======
describe("replay and changed replay of every write RPC (H-08)", () => {
  it("rep_record_payment: the same call returns the same receipt and one payment; any change, or another person, is refused", async () => {
    const p = id();
    const at = "'2026-11-01 10:00:00+05'::timestamptz";
    const same = repPay(p, COLLECTED, `, null, null, false, ${at}`);
    const [r] = await tx([
      ...delivered(),
      same,
      same,
      [
        "postgres",
        `select count(*)::int as pays, count(distinct r.number)::int as receipts,
          (select count(*)::int from public.cash_ledger_entry e join public.payment x on x.id = e.source_id where x.client_id = '${p}') as ledger
         from public.payment x join public.receipt r on r.payment_id = x.id where x.client_id = '${p}';`,
      ],
    ]);
    expect([r?.pays, r?.receipts, r?.ledger]).toEqual([1, 1, 1]);
    // changed amount, changed method, changed phone time: 23505
    expect(await txCode([...delivered(), repPay(p, COLLECTED), repPay(p, COLLECTED + 1)])).toBe("23505");
    expect(
      await txCode([
        ...delivered(),
        repPay(p, COLLECTED),
        [
          "repA",
          `select app.rep_record_payment('${p}', '${SALON}', 'bank_transfer', ${COLLECTED}, 24.9, 67.1, 'Test Bank', 'REF-001');`,
        ],
      ]),
    ).toBe("23505");
    expect(await txCode([...delivered(), same, repPay(p, COLLECTED, `, null, null, false, ${at} + interval '1 second'`)])).toBe(
      "23505",
    );
    // the office replaying the rep's key, either path: 23505, never the rep's receipt
    expect(
      await txCode([
        ...delivered(),
        repPay(p, COLLECTED),
        ["manager", `select app.office_record_cash('${p}', '${SALON}', ${COLLECTED});`],
      ]),
    ).toBe("23505");
    expect(
      await txCode([
        ...delivered(),
        repPay(p, COLLECTED),
        ["manager", `select app.office_record_payment('${p}', '${SALON}', ${COLLECTED}, 'Test Bank', 'REF-001');`],
      ]),
    ).toBe("23505");
    // rep B (no access to SALON) replaying rep A's key gets nothing of rep A's
    expect(
      await txCode([
        ...delivered(),
        repPay(p, COLLECTED),
        ["repB", `select app.rep_record_payment('${p}', '${SALON}', 'cash', ${COLLECTED}, 24.9, 67.1);`],
      ]),
    ).toBe("23505");
  });

  it("a replay after the salon has been paid off still returns the original receipt and writes nothing", async () => {
    const [p, p2] = [id(), id()];
    const paidOff = [...delivered(), repPay(p, COLLECTED), repPay(p2, OWED - COLLECTED)];
    const [b] = await tx([...paidOff, ["postgres", "select count(*)::int as allocs from public.payment_allocation;"]]);
    const [r] = await tx([
      ...paidOff,
      repPay(p, COLLECTED),
      [
        "postgres",
        `select (select count(*)::int from public.payment_allocation) as allocs,
                (select r.number from public.receipt r join public.payment x on x.id = r.payment_id where x.client_id = '${p}') as num;`,
      ],
    ]);
    // A receipt number: "R-27-000123" matches; "R-27-123" and "INV-27-000123" do not.
    // https://regex101.com/?regex=%5ER-%5Cd%7B2%7D-%5Cd%7B6%7D%24&testString=R-27-000123&flavor=javascript
    expect(r?.num).toMatch(/^R-\d{2}-\d{6}$/);
    expect(r?.allocs).toBe(b?.allocs);
  });

  it("office_record_cash and office_record_payment: same call, same receipt; changed or by the other office user, 23505", async () => {
    const [c1, c2] = [id(), id()];
    const cash = (who: P, amt = COLLECTED): Step => [who, `select (app.office_record_cash('${c1}', '${SALON}', ${amt})).number;`];
    const bank = (ref: string): Step => [
      "manager",
      `select (app.office_record_payment('${c2}', '${SALON}', ${COLLECTED}, 'Test Bank', '${ref}')).number;`,
    ];
    const [r] = await tx([
      ...delivered(),
      cash("manager"),
      cash("manager"),
      bank("REF-100"),
      bank("REF-100"),
      ["postgres", `select count(*)::int as n from public.payment where client_id in ('${c1}', '${c2}');`],
    ]);
    expect(r?.n).toBe(TWO);
    expect(await txCode([...delivered(), cash("manager"), cash("manager", COLLECTED + 1)])).toBe("23505");
    expect(await txCode([...delivered(), cash("manager"), cash("owner")])).toBe("23505");
    expect(await txCode([...delivered(), bank("REF-100"), bank("REF-101")])).toBe("23505");
  });

  it("office_count_handover: the same count returns the same handover; a changed one is refused (22023)", async () => {
    const h = id();
    const [r] = await tx([
      ...collected(),
      count(h, REP_A_BAL),
      count(h, `(select counted_paisa from public.handover where client_id = '${h}')`),
      ["postgres", `select count(*)::int as n from public.handover where client_id = '${h}';`],
    ]);
    expect(r?.n).toBe(1);
    expect(await txCode([...collected(), count(h, REP_A_BAL), count(h, `${REP_A_BAL} - 1`, q("changed count"))])).toBe("22023");
  });

  it.fails("DEFECT CHECK (H-08): an exact retry of a matching count that was sent with a reason returns the same handover", async () => {
    // The office page sends `reason.trim() || null`, so a reason typed while the count differed and left in
    // the box after the count was corrected is sent with a matching count. The first call stores a null
    // reason (the counts match); the retry with the same key and the same arguments is then refused, 22023.
    const h = id();
    const fixed = `(select counted_paisa from public.handover where client_id = '${h}')`;
    const why = q("typed before the recount");
    expect(await txCode([...collected(), count(h, REP_A_BAL, why), count(h, fixed, why)])).toBeNull();
  });

  it("rep_respond_handover: the same answer once; a different answer, or another rep's replay of the key, is refused", async () => {
    const [h, r] = [id(), id()];
    const [s] = await tx([
      ...collected(),
      count(h, REP_A_BAL),
      respond(r, h, true),
      respond(r, h, true),
      [
        "postgres",
        `select count(*)::int as n from public.cash_ledger_entry where source_type = 'handover' and source_id = ${HANDOVER(h)};`,
      ],
    ]);
    expect(s?.n).toBe(TWO);
    expect(
      await txCode([...collected(), count(h, REP_A_BAL), respond(r, h, true), respond(r, h, false, q("changed my mind"))]),
    ).toBe("55000");
    expect(await txCode([...collected(), count(h, REP_A_BAL), respond(r, h, true), respond(r, h, true, null, "repB")])).toBe(
      "42501",
    );
  });

  it("CTL-02: a rep payment far from the salon pin, with no visit and a mock location, carries those flags for review", async () => {
    const p = id();
    const [r] = await tx([
      ...delivered(),
      ["repA", `select app.rep_record_payment('${p}', '${SALON}', 'cash', ${SMALL}, 24.95, 67.1, null, null, true);`],
      ["postgres", `select flags, distance_from_pin_m from public.payment where client_id = '${p}';`],
    ]);
    expect(r?.flags).toEqual(["far_from_salon", "no_visit", "mock_location"]);
    expect(n(r?.distance_from_pin_m)).toBeGreaterThan(FAR_M); // 0.05 degrees of latitude is about 5.5 km
  });

  it("a backdated phone time is kept as evidence only: the payment's recorded_at is the server's", async () => {
    const p = id();
    const [r] = await tx([
      ...delivered(),
      repPay(p, COLLECTED, ", null, null, false, '2020-01-01 09:00:00+05'::timestamptz"),
      [
        "postgres",
        `select recorded_at > now() - interval '5 minutes' as server_time, recorded_at_client = '2020-01-01 09:00:00+05'::timestamptz as kept
         from public.payment where client_id = '${p}';`,
      ],
    ]);
    expect([r?.server_time, r?.kept]).toEqual([true, true]);
  });
});

// ============================================================== 3. who may read and write ====
describe("cross-rep, cross-territory, AAL1, suspended and anonymous access", () => {
  const RECEIPT = (p: string) =>
    `(select r.id from public.receipt r join public.payment x on x.id = r.payment_id where x.client_id = '${p}')`;

  it("rep B (other territory) gets 42501 on rep A's salon account and nothing from rep A's rows", async () => {
    const [p, h] = [id(), id()];
    const base = [...collected(p), count(h, REP_A_BAL)];
    expect(await txCode([...base, ["repB", `select * from app.salon_balance('${SALON}');`]])).toBe("42501");
    expect(await txCode([...base, ["repB", `select * from app.salon_installments('${SALON}');`]])).toBe("42501");
    expect(
      await txCode([...base, ["repB", `select app.rep_record_payment('${id()}', '${SALON}', 'cash', 100, 24.9, 67.1);`]]),
    ).toBe("42501");
    const [r] = await tx([
      ...base,
      [
        "repB",
        `select app.receipt_document(${RECEIPT(p)}) is null as doc_null,
          (select count(*)::int from public.payment) + (select count(*)::int from public.receipt)
          + (select count(*)::int from public.installment) + (select count(*)::int from public.payment_allocation)
          + (select count(*)::int from public.cash_ledger_entry where holder_id is distinct from '${fx.repB.id}')
          + (select count(*)::int from public.handover where rep_id = '${fx.repA.id}')
          + (select count(*)::int from public.handover_response h where h.responded_by = '${fx.repA.id}') as seen;`,
      ],
    ]);
    expect([r?.doc_null, r?.seen]).toEqual([true, 0]);
  });

  it("rep A sees its own payment, receipt and cash rows, but no office cash rows and no office payment", async () => {
    const p = id();
    const [r] = await tx([
      ...collected(p),
      ["manager", `select app.office_record_cash('${id()}', '${SALON}', ${SMALL});`],
      [
        "repA",
        `select (select count(*)::int from public.payment where client_id = '${p}') as mine,
                (select count(*)::int from public.cash_ledger_entry where holder_type <> 'rep' or holder_id <> '${fx.repA.id}') as others,
                (select count(*)::int from public.payment where recorded_by_role <> 'rep') as office_pays,
                app.receipt_document(${RECEIPT(p)}) is not null as own_doc;`,
      ],
    ]);
    expect([r?.mine, r?.others, r?.office_pays, r?.own_doc]).toEqual([1, 0, 0, true]);
  });

  const OFFICE_CALLS = [
    `select app.office_record_cash('${id()}', '${SALON}', ${SMALL});`,
    `select app.office_record_payment('${id()}', '${SALON}', ${SMALL}, 'Test Bank', 'REF-9');`,
    `select app.office_count_handover('${id()}', '${fx.repA.id}', ${SMALL}, 'a reason here');`,
    "select * from app.office_handovers();",
    "select * from app.office_cash_position();",
    `select * from app.office_rep_cash_position('${fx.repA.id}');`,
    "select * from app.office_receivables_ageing('salon');",
    `select * from app.salon_balance('${SALON}');`,
    `select * from app.salon_installments('${SALON}');`,
  ];
  it.each([
    "managerAal1",
    "ownerAal1",
    "repA",
    "repB",
    "suspended",
  ] as const)("%s: every office money call is refused (42501)", async (who) => {
    // rep A may read its own salon's account; everyone else may not
    const calls = OFFICE_CALLS.filter(
      (sql) => !(who === "repA" && (sql.includes("salon_balance") || sql.includes("salon_installments"))),
    );
    const codes = await inOrder(calls, (sql) => txCode([...collected(), [who, sql]]));
    expect(new Set(codes)).toEqual(new Set(["42501"]));
  });

  it("the office without MFA sees no money rows at all and gets null receipt documents", async () => {
    const p = id();
    const seen = await inOrder(["managerAal1", "ownerAal1"] as const, async (who) => {
      const [r] = await tx([
        ...collected(p),
        [
          who,
          `select app.receipt_document(${RECEIPT(p)}) is null as doc_null,
            ${MONEY_TABLES.map((t) => `(select count(*)::int from public.${t})`).join(" + ")} as seen;`,
        ],
      ]);
      return [r?.doc_null, r?.seen];
    });
    expect(seen).toEqual([
      [true, 0],
      [true, 0],
    ]);
  });

  it("a suspended rep and rep A on an unapproved phone are refused on every rep money call (42501)", async () => {
    const h = id();
    const calls = [
      `select app.rep_record_payment('${id()}', '${SALON}', 'cash', 100, 24.9, 67.1);`,
      "select * from app.my_cash_position();",
      "select * from app.my_handovers();",
      `select app.rep_respond_handover('${id()}', ${HANDOVER(h)}, true, null);`,
    ];
    const pairs = (["suspended", "repAWrongDevice"] as const).flatMap((who) => calls.map((sql) => [who, sql] as const));
    const codes = await inOrder(pairs, ([who, sql]) => txCode([...collected(), count(h, REP_A_BAL), [who, sql]]));
    expect(new Set(codes)).toEqual(new Set(["42501"]));
  });

  it("anon and service_role cannot execute any P1-07 function (42501)", async () => {
    const calls = [
      ...OFFICE_CALLS,
      `select app.rep_record_payment('${id()}', '${SALON}', 'cash', 100, 24.9, 67.1);`,
      "select * from app.my_cash_position();",
      "select * from app.my_handovers();",
      `select app.rep_respond_handover('${id()}', '${id()}', true, null);`,
      `select app.receipt_document('${id()}');`,
    ];
    const pairs = (["anon", "service"] as const).flatMap((who) => calls.map((sql) => [who, sql] as const));
    const codes = await inOrder(pairs, ([who, sql]) => txCode([[who, sql]]));
    expect(new Set(codes)).toEqual(new Set(["42501"]));
  });

  it("internal money functions cannot be called by any API role (42501)", async () => {
    const internal = [
      `select app.record_payment('${id()}', '${SALON}', 'cash', 100, null, null, null, null, false, null, null);`,
      `select app.rep_cash_balance('${fx.repA.id}');`,
      `select * from app.installment_state('${SALON}');`,
      `select app.can_see_salon_money('${SALON}');`,
      `select app.assert_salon_money('${SALON}');`,
      "select control.backfill_installments();",
      "select control.check_installments();",
    ];
    const pairs = (["repA", "manager", "owner"] as const).flatMap((who) => internal.map((sql) => [who, sql] as const));
    const codes = await inOrder(pairs, ([who, sql]) => txCode([...collected(), [who, sql]]));
    expect(new Set(codes)).toEqual(new Set(["42501"]));
  });
});

// ============================================================ 4. handover controls ====
describe("handover controls (PAY-05, CTL-03, A-15)", () => {
  it("rep B cannot answer rep A's handover, and a rep cannot count anyone (42501)", async () => {
    const h = id();
    expect(await txCode([...collected(), count(h, REP_A_BAL), respond(id(), h, true, null, "repB")])).toBe("42501");
    expect(await txCode([...collected(), count(h, REP_A_BAL), respond(id(), h, false, q("not mine at all"), "repB")])).toBe(
      "42501",
    );
    expect(await txCode([...collected(), count(id(), REP_A_BAL, null, "repA")])).toBe("42501");
    expect(await txCode([...collected(), count(id(), REP_A_BAL, null, "repB")])).toBe("42501");
  });

  it("no count while one is pending or disputed, by either office user (55000)", async () => {
    const [h, h2] = [id(), id()];
    expect(await txCode([...collected(), count(h, REP_A_BAL), count(h2, REP_A_BAL, null, "owner")])).toBe("55000");
    expect(
      await txCode([
        ...collected(),
        count(h, REP_A_BAL),
        respond(id(), h, false, q("I gave more")),
        count(h2, REP_A_BAL, null, "owner"),
      ]),
    ).toBe("55000");
  });

  it("an over-count gives a negative variance: the rep is cleared by the expected amount, the office gets the counted amount", async () => {
    const [h, r] = [id(), id()];
    const [b] = await tx([...collected(), ["postgres", `select ${REP_A_BAL} as rep, ${OFFICE_BAL} as office;`]]);
    const [a] = await tx([
      ...collected(),
      count(h, `${REP_A_BAL} + ${OVER}`, q("found an extra note")),
      respond(r, h, true),
      [
        "postgres",
        `select h.variance_paisa, ${REP_A_BAL} as rep, ${OFFICE_BAL} as office from public.handover h where h.client_id = '${h}';`,
      ],
    ]);
    expect(n(a?.variance_paisa)).toBe(-OVER);
    expect(n(a?.rep)).toBe(0);
    expect(n(a?.office)).toBe(n(b?.office) + n(b?.rep) + OVER);
  });

  it("a short count gives a positive variance; cash counted from a rep who holds none needs a reason and moves only office cash", async () => {
    const h = id();
    const [a] = await tx([
      ...collected(),
      count(h, `${REP_A_BAL} - ${SHORT}`, q("short by seven rupees")),
      ["postgres", `select variance_paisa from public.handover where client_id = '${h}';`],
    ]);
    expect(n(a?.variance_paisa)).toBe(SHORT);
    const [h1, h2] = [id(), id()];
    const cleared = [...collected(), count(h1, REP_A_BAL), respond(id(), h1, true)];
    const [b] = await tx([...cleared, ["postgres", `select ${OFFICE_BAL} as office;`]]);
    const [z] = await tx([
      ...cleared,
      count(h2, String(FOUND), q("cash found in the bag")),
      respond(id(), h2, true),
      [
        "postgres",
        `select h.expected_paisa, h.variance_paisa, ${REP_A_BAL} as rep, ${OFFICE_BAL} as office
         from public.handover h where h.client_id = '${h2}';`,
      ],
    ]);
    expect([n(z?.expected_paisa), n(z?.variance_paisa), n(z?.rep), n(z?.office)]).toEqual([0, -FOUND, 0, n(b?.office) + FOUND]);
    expect(await txCode([...cleared, count(h2, String(FOUND))])).toBe("22023");
  });

  it.fails("DEFECT CHECK (PAY-05): a variance reason of five tabs is not a reason", async () => {
    expect(await txCode([...collected(), count(id(), `${REP_A_BAL} - 100`, TABS5)])).toBe("22023");
  });

  it.fails("DEFECT CHECK (PAY-05): a variance reason of five no-break spaces is not a reason", async () => {
    expect(await txCode([...collected(), count(id(), `${REP_A_BAL} - 100`, NBSP5)])).toBe("22023");
  });

  it.fails("DEFECT CHECK (CTL-03): a dispute note of five no-break spaces is not a reason", async () => {
    const h = id();
    expect(await txCode([...collected(), count(h, REP_A_BAL), respond(id(), h, false, NBSP5)])).toBe("22023");
  });

  it("a dispute note and a variance reason of plain spaces are refused (the space case holds)", async () => {
    const h = id();
    expect(await txCode([...collected(), count(h, REP_A_BAL), respond(id(), h, false, q("     "))])).toBe("22023");
    expect(await txCode([...collected(), count(id(), `${REP_A_BAL} - 100`, q("     "))])).toBe("22023");
  });
});

// ================================================================== 5. arithmetic ====
describe("money arithmetic (paisa, PAY-11 oldest first, PAY-07 totals)", () => {
  it("allocation is oldest due first across two invoices of the same day and adds up to each payment", async () => {
    const [r] = await tx([
      ...delivered(),
      ...delivered(),
      repPay(id(), UNIT + 1),
      repPay(id(), THREE * UNIT),
      repPay(id(), 1),
      [
        "postgres",
        `select (select count(*)::int from (${OLDEST_FIRST_BREAKS(SALON)}) b) as breaks,
                (select count(*)::int from public.payment p where p.salon_id = '${SALON}'
                   and p.amount_paisa <> (select coalesce(sum(a.amount_paisa), 0) from public.payment_allocation a where a.payment_id = p.id)) as unbalanced,
                (select count(*)::int from public.installment i where i.salon_id = '${SALON}'
                   and (select coalesce(sum(a.amount_paisa), 0) from public.payment_allocation a where a.installment_id = i.id) > i.amount_due_paisa) as overpaid;`,
      ],
    ]);
    expect([r?.breaks, r?.unbalanced, r?.overpaid]).toEqual([0, 0, 0]);
  });

  it("on a due-date tie the next in line is the other invoice's first installment, by issue time, not the same invoice's second", async () => {
    const p = id();
    const [r] = await tx([
      ...delivered(),
      ...delivered(),
      repPay(p, UNIT + 1),
      [
        "postgres",
        `select array_agg(i.seq || ':' || a.amount_paisa order by v.issued_at) as got, count(distinct i.invoice_id)::int as invoices
         from public.payment_allocation a join public.installment i on i.id = a.installment_id
         join public.invoice v on v.id = i.invoice_id join public.payment x on x.id = a.payment_id where x.client_id = '${p}';`,
      ],
    ]);
    expect(r?.invoices).toBe(TWO);
    expect(r?.got).toEqual([`1:${UNIT}`, "1:1"]);
  });

  it("exactly what is owed is accepted and leaves nothing owed; one paisa more, or any payment after, is refused (23514)", async () => {
    expect(await txCode([...delivered(), repPay(id(), OWED + 1)])).toBe("23514");
    const [r] = await tx([...delivered(), repPay(id(), OWED), ["repA", `select * from app.salon_balance('${SALON}');`]]);
    expect(n(r?.balance_paisa)).toBe(0);
    expect(await txCode([...delivered(), repPay(id(), OWED), repPay(id(), 1)])).toBe("23514");
  });

  it("fractional, zero and negative paisa are refused", async () => {
    expect(await txCode([...delivered(), repPay(id(), "'100.5'")])).toBe("22P02");
    expect(await txCode([...delivered(), repPay(id(), 0)])).toBe("22023");
    expect(await txCode([...delivered(), repPay(id(), NEG_AMOUNT)])).toBe("22023");
    expect(await txCode([...delivered(), ["manager", `select app.office_record_cash('${id()}', '${SALON}', 0);`]])).toBe("22023");
  });

  it("ageing per salon equals the salon's balance and overdue; per territory and per rep it carries the same amount (A-14)", async () => {
    const [r] = await tx([
      ...delivered(),
      repPay(id(), UNIT + FOUND),
      [
        "manager",
        `select b.balance_paisa, b.overdue_paisa,
                s.total_paisa as s_total, s.overdue_paisa as s_overdue,
                s.current_paisa + s.d1_7_paisa + s.d8_15_paisa + s.d16_30_paisa + s.d31_plus_paisa as s_sum,
                t.total_paisa as t_total, rp.total_paisa as r_total
         from app.salon_balance('${SALON}') b,
              (select * from app.office_receivables_ageing('salon') where group_id = '${SALON}') s,
              (select * from app.office_receivables_ageing('territory') where group_id = '${T_A}') t,
              (select * from app.office_receivables_ageing('rep') where group_id = '${fx.repA.id}') rp;`,
      ],
    ]);
    expect(n(r?.balance_paisa)).toBe(OWED - UNIT - FOUND);
    expect(n(r?.s_total)).toBe(n(r?.balance_paisa));
    expect(n(r?.s_sum)).toBe(n(r?.s_total));
    expect(n(r?.s_overdue)).toBe(n(r?.overdue_paisa));
    expect(n(r?.t_total)).toBe(n(r?.balance_paisa)); // T_A holds only SALON
    expect(n(r?.r_total)).toBeGreaterThanOrEqual(n(r?.balance_paisa)); // rep A may also carry other territories' salons
  });
});

// ============================================================ 6. office cash custody ====
describe("office cash never lands in a rep's ledger (L-0362)", () => {
  it("office cash goes to the office pool only, flagged office_collected; no rep's balance or next expected figure moves", async () => {
    const [p, h] = [id(), id()];
    const [b] = await tx([...collected(), ["postgres", `select ${ALL_REPS_BAL} as reps, ${OFFICE_BAL} as office;`]]);
    const [a] = await tx([
      ...collected(),
      ["manager", `select app.office_record_cash('${p}', '${SALON}', ${OFFICE_CASH});`],
      count(h, REP_A_BAL),
      [
        "postgres",
        `select ${ALL_REPS_BAL} as reps, ${OFFICE_BAL} as office,
                (select h.expected_paisa from public.handover h where h.client_id = '${h}') as expected, ${REP_A_BAL} as rep_a,
                (select x.flags from public.payment x where x.client_id = '${p}') as flags,
                (select array_agg(e.holder_type) from public.cash_ledger_entry e join public.payment x on x.id = e.source_id
                  where x.client_id = '${p}') as holders;`,
      ],
    ]);
    expect(n(a?.reps)).toBe(n(b?.reps));
    expect(n(a?.office)).toBe(n(b?.office) + OFFICE_CASH);
    expect(n(a?.expected)).toBe(n(a?.rep_a));
    expect(a?.flags).toEqual(["office_collected"]);
    expect(a?.holders).toEqual(["office"]);
  });

  it("bank transfers move no cash, whoever records them; an office one is flagged on_behalf", async () => {
    const [p1, p2] = [id(), id()];
    const [a] = await tx([
      ...delivered(),
      ["manager", `select app.office_record_payment('${p1}', '${SALON}', ${SMALL}, 'Test Bank', 'REF-200');`],
      [
        "repA",
        `select app.rep_record_payment('${p2}', '${SALON}', 'bank_transfer', ${SMALL}, 24.9, 67.1, 'Test Bank', 'REF-201');`,
      ],
      [
        "postgres",
        `select (select count(*)::int from public.cash_ledger_entry e join public.payment x on x.id = e.source_id
                  where x.client_id in ('${p1}', '${p2}')) as ledger,
                (select x.flags from public.payment x where x.client_id = '${p1}') as flags;`,
      ],
    ]);
    expect([a?.ledger, a?.flags]).toEqual([0, ["on_behalf"]]);
  });

  it.fails("DEFECT CHECK (PAY-02): a bank transfer whose bank name and reference are only tabs is refused", async () => {
    const code = await txCode([
      ...delivered(),
      ["manager", `select app.office_record_payment('${id()}', '${SALON}', ${SMALL}, repeat(chr(9), 2), repeat(chr(9), 3));`],
    ]);
    expect(code).toBe("22023");
  });
});

// ======================================================= 7. races in two sessions ====
describe("concurrency (two sessions, committed, on rep V)", () => {
  const countV = (cid: string, counted: string) =>
    `select (app.office_count_handover('${cid}', '${REP_V}', ${counted}, null)).id`;
  const balV = ledger(`holder_type = 'rep' and holder_id = '${REP_V}'`);
  const payV = (cid: string, amt: number, at = "null") =>
    `select (app.rep_record_payment('${cid}', '${SALON_V}', 'cash', ${amt}, 24.9, 67.1, null, null, false, ${at})).number`;

  it("two office users count rep V at once with different keys: one count, the other 55000", async () => {
    await deliverV();
    await asRepV(payV(id(), PAY_V1));
    const bal = await repVBal();
    const [k1, k2] = [id(), id()];
    const { r1, r2 } = await race(
      { who: "manager", sql: countV(k1, String(bal)) },
      { who: "owner", sql: countV(k2, String(bal)) },
    );
    expect([r1.code, r2.code]).toEqual([null, "55000"]);
    expect((await pg1("select count(*)::int as c from public.handover where client_id in ($1, $2)", [k1, k2]))[0]?.c).toBe(1);
    await settleRepV();
    expect(await repVBal()).toBe(0);
  });

  it("a count made while a rep payment is uncommitted expects only committed cash; after the ack the new cash stays with the rep", async () => {
    await clearRepV();
    await deliverV();
    await asRepV(payV(id(), PAY_V2));
    const before = await repVBal();
    const k = id();
    const { r1, r2 } = await race({ who: "repV", sql: payV(id(), PAY_V_LATE) }, { who: "manager", sql: countV(k, balV) });
    expect([r1.code, r2.code]).toEqual([null, null]);
    const [h] = await pg1("select expected_paisa, counted_paisa from public.handover where client_id = $1", [k]);
    expect([n(h?.expected_paisa), n(h?.counted_paisa)]).toEqual([before, before]);
    await settleRepV();
    expect(await repVBal()).toBe(PAY_V_LATE);
    await clearRepV();
    expect(await repVBal()).toBe(0);
  });

  it("two payments at once that together exceed what is owed: one is refused (23514), nothing is overpaid", async () => {
    await deliverV();
    const owed = await owedV();
    const { r1, r2 } = await race(
      { who: "repV", sql: payV(id(), owed) },
      { who: "manager", sql: `select app.office_record_cash('${id()}', '${SALON_V}', 1)` },
    );
    expect([r1.code, r2.code]).toEqual([null, "23514"]);
    expect(await owedV()).toBe(0);
    const [x] = await pg1(
      `select (select count(*)::int from (${OLDEST_FIRST_BREAKS(SALON_V)}) b) as breaks,
        (select count(*)::int from public.installment i where i.salon_id = $1 and
          (select coalesce(sum(a.amount_paisa), 0) from public.payment_allocation a where a.installment_id = i.id) > i.amount_due_paisa) as overpaid`,
      [SALON_V],
    );
    expect([x?.breaks, x?.overpaid]).toEqual([0, 0]);
    await clearRepV();
  });

  it("a rep cash payment and office cash on the same salon at once: both land, each in its own custody", async () => {
    await deliverV(TWO);
    const [rep0, off0] = [await repVBal(), await officeBal()];
    const { r1, r2 } = await race(
      { who: "repV", sql: payV(id(), PAY_V_REP) },
      { who: "manager", sql: `select app.office_record_cash('${id()}', '${SALON_V}', ${PAY_V_OFFICE})` },
    );
    expect([r1.code, r2.code]).toEqual([null, null]);
    expect([await repVBal(), await officeBal()]).toEqual([rep0 + PAY_V_REP, off0 + PAY_V_OFFICE]);
    expect((await pg1(`select count(*)::int as breaks from (${OLDEST_FIRST_BREAKS(SALON_V)}) b`))[0]?.breaks).toBe(0);
    await clearRepV();
  });

  it("two answers to one handover at once with different keys: one answer, two ledger rows, the other 55000", async () => {
    await deliverV();
    await asRepV(payV(id(), PAY_V_ANSWER));
    const k = id();
    await one(MANAGER, countV(k, String(await repVBal())));
    const hid = (await pg1("select id from public.handover where client_id = $1", [k]))[0]?.id;
    const ans = () => `select (app.rep_respond_handover('${id()}', '${hid}', true, null)).kind`;
    const { r1, r2 } = await race({ who: "repV", sql: ans() }, { who: "repV", sql: ans() });
    expect([r1.code, r2.code]).toEqual([null, "55000"]);
    const [x] = await pg1(
      `select count(*)::int as ledger, (select count(*)::int from public.handover_response where handover_id = $1) as answers
       from public.cash_ledger_entry where source_type = 'handover' and source_id = $1`,
      [hid],
    );
    expect([x?.ledger, x?.answers]).toEqual([TWO, 1]);
    expect(await repVBal()).toBe(0);
  });

  it("one payment key sent twice at once returns one receipt and writes one payment", async () => {
    await deliverV();
    const k = id();
    const at = "'2026-11-03 12:00:00+05'::timestamptz";
    const { r1, r2 } = await race({ who: "repV", sql: payV(k, PAY_V_TWICE, at) }, { who: "repV", sql: payV(k, PAY_V_TWICE, at) });
    expect([r1.code, r2.code]).toEqual([null, null]);
    expect(r1.rows[0]?.number).toBe(r2.rows[0]?.number);
    expect((await pg1("select count(*)::int as c from public.payment where client_id = $1", [k]))[0]?.c).toBe(1);
    await clearRepV();
  });

  it("TODAY'S BEHAVIOUR (B-41 item 1): a rep's retry with a new phone time is refused (23505)", async () => {
    // Records what the database does now, not a rule: money-section.tsx sends a fresh phone time (and a
    // fresh GPS fix) on every submit with the same client_id, so after a lost answer every retry from the
    // page is refused like this one. A builder who fixes B-41 item 1 in the page keeps this test; one who
    // fixes it in the database (no compare of evidence-only fields) replaces it with "returns the same receipt".
    await deliverV();
    const k = id();
    await asRepV(payV(k, PAY_V_RETRY, "'2026-11-03 12:00:00+05'::timestamptz"));
    expect(await codeOf(asRepV(payV(k, PAY_V_RETRY, "'2026-11-03 12:00:07+05'::timestamptz")))).toBe("23505");
    await clearRepV();
  });
});

// ======================================================== 8. audit and schema hygiene ====
describe("audit and schema hygiene of the P1-07 objects", () => {
  it("every money write is audited with the session's actor, and the hash chain verifies", async () => {
    const [p, h] = [id(), id()];
    const [r] = await tx([
      ...collected(p),
      count(h, REP_A_BAL),
      respond(id(), h, true),
      [
        "postgres",
        `select (select a.actor_id from control.audit_event a where a.table_name = 'public.payment'
                   and a.row_id = (select x.id::text from public.payment x where x.client_id = '${p}')) as pay_actor,
                (select a.actor_id from control.audit_event a where a.table_name = 'public.handover'
                   and a.row_id = ${HANDOVER(h)}::text) as count_actor,
                (select count(*)::int from control.audit_event a where a.table_name = 'public.cash_ledger_entry'
                   and a.row_id in (select e.id::text from public.cash_ledger_entry e where e.source_id = ${HANDOVER(h)})) as ledger_audits,
                (select ok from control.verify_audit_chain()) as chain_ok;`,
      ],
    ]);
    expect([r?.pay_actor, r?.count_actor, r?.ledger_audits, r?.chain_ok]).toEqual([fx.repA.id, fx.manager.id, TWO, true]);
  });

  it("the seven tables force RLS, have only SELECT policies, the audit and append-only triggers, and no write grant", async () => {
    const rows = await pg1(
      `select c.relname, c.relrowsecurity and c.relforcerowsecurity as rls,
              (select array_agg(distinct p.cmd) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as cmds,
              (select count(*)::int from pg_trigger t where t.tgrelid = c.oid and t.tgname in ('audit', 'append_only', 'no_truncate')) as trig,
              (select count(*)::int from unnest(array['anon', 'authenticated', 'service_role']) r(role),
                 unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) pv(priv)
               where has_table_privilege(r.role, c.oid, pv.priv)) as write_grants,
              has_table_privilege('anon', c.oid, 'SELECT') as anon_select
       from pg_class c join pg_namespace s on s.oid = c.relnamespace
       where s.nspname = 'public' and c.relname = any($1::text[]) order by c.relname`,
      [MONEY_TABLES],
    );
    expect(rows).toHaveLength(MONEY_TABLES.length);
    expect(rows.map((r) => [r.relname, r.rls, r.cmds, r.trig, r.write_grants, r.anon_select])).toEqual(
      rows.map((r) => [r.relname, true, ["SELECT"], THREE, 0, false]),
    );
  });

  it("every P1-07 function is security definer with search_path pinned; only the documented ones are executable by authenticated; none by anon or service_role", async () => {
    const rows = await pg1(
      `select p.oid::regprocedure::text as fn, p.prosecdef, p.proconfig,
              has_function_privilege('authenticated', p.oid, 'execute') as auth_x,
              has_function_privilege('anon', p.oid, 'execute') as anon_x,
              has_function_privilege('service_role', p.oid, 'execute') as service_x
       from pg_proc p join pg_namespace s on s.oid = p.pronamespace
       where (s.nspname, p.proname) in (('app', 'record_payment'), ('app', 'rep_record_payment'), ('app', 'office_record_payment'),
               ('app', 'office_record_cash'), ('app', 'installment_state'), ('app', 'can_see_salon_money'), ('app', 'assert_salon_money'),
               ('app', 'salon_installments'), ('app', 'salon_balance'), ('app', 'my_cash_position'), ('app', 'office_rep_cash_position'),
               ('app', 'receipt_document'), ('app', 'office_receivables_ageing'), ('app', 'rep_cash_balance'),
               ('app', 'office_count_handover'), ('app', 'rep_respond_handover'), ('app', 'my_handovers'), ('app', 'office_handovers'),
               ('app', 'office_cash_position'), ('control', 'allocation_guard'), ('control', 'invoice_issue'),
               ('control', 'invoice_installments'), ('control', 'backfill_installments'), ('control', 'check_installments'))
       order by 1`,
    );
    const callable = new Set([
      "rep_record_payment",
      "office_record_payment",
      "office_record_cash",
      "salon_installments",
      "salon_balance",
      "my_cash_position",
      "office_rep_cash_position",
      "receipt_document",
      "office_receivables_ageing",
      "office_count_handover",
      "rep_respond_handover",
      "my_handovers",
      "office_handovers",
      "office_cash_position",
    ]);
    expect(rows.length).toBeGreaterThanOrEqual(FN_COUNT);
    // The bare name of a regprocedure: "app.salon_balance(uuid)" gives "salon_balance"; "pg_catalog.x" is untouched.
    // https://regex101.com/?regex=%5E(app%7Ccontrol)%5C.%7C%5C(.*%24&testString=app.salon_balance(uuid)&flavor=javascript
    const bare = (fn: unknown) => String(fn).replace(/^(app|control)\.|\(.*$/g, "");
    expect(rows.map((r) => [r.fn, r.prosecdef, r.proconfig, r.auth_x, r.anon_x, r.service_x])).toEqual(
      rows.map((r) => [r.fn, true, ['search_path=""'], callable.has(bare(r.fn)), false, false]),
    );
  });

  it("no P1-07 column can hold supplier, cost or margin data (H-01, H-27), and the payment sequence is not granted", async () => {
    const [r] = await pg1(
      `select (select count(*)::int from information_schema.columns where table_schema = 'public' and table_name = any($1::text[])
                 and column_name ~* '(supplier|cost|margin|lot|vendor|purchase)') as bad_cols,
              (select count(*)::int from unnest(array['anon', 'authenticated', 'service_role']) r(role)
                where has_sequence_privilege(r.role, pg_get_serial_sequence('public.payment', 'seq'), 'usage,select,update')) as seq_grants`,
      [MONEY_TABLES],
    );
    expect([r?.bad_cols, r?.seq_grants]).toEqual([0, 0]);
  });
});

// ============================================================ 9. B-34 fix, one more attack ====
describe("B-34 item 3 (migration 0019): blank_to_null against other Unicode whitespace", () => {
  const keepsRecorded = async (blank: string) => {
    const [b] = await tx([["postgres", `select name, address from public.salon where id = '${SALON}';`]]);
    const [r] = await tx([
      ["manager", `select app.update_salon('${SALON}', ${blank}, 'ladies_parlor', '${AREA_A}', ${blank});`],
      ["postgres", `select name, address from public.salon where id = '${SALON}';`],
    ]);
    expect([r?.name, r?.address]).toEqual([b?.name, b?.address]);
  };
  it.each([
    ["ideographic space U+3000", "chr(12288) || chr(12288)"],
    ["figure space U+2007", "chr(8199) || chr(8199)"],
    ["byte-order mark U+FEFF", "chr(65279) || chr(65279)"],
    ["tab, line break, no-break space", "chr(9) || chr(10) || chr(160)"],
  ])("update_salon keeps the recorded name and address when given only %s", async (_what, blank) => {
    await keepsRecorded(blank);
  });

  // U+0085 (next line) is Unicode White_Space but is in neither [[:space:]] nor the helper's list, so two of
  // them pass the name length check and replace the recorded name and address.
  it.fails("DEFECT CHECK (B-34 item 3, SAL-01): update_salon keeps the recorded name and address when given only U+0085", async () => {
    await keepsRecorded("chr(133) || chr(133)");
  });
});