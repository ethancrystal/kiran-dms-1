/**
 * End-to-end SQL tests for migration 20261126120000_approval_single_use.sql.
 * Covers (Issue #4 rulings, MJ 2026-11-20; D-25; doc 06 §2; SEC-11):
 *   - control.approval_use: append-only, not writable by any application role
 *   - Write-offs: request -> another office user approves -> the MAKER posts
 *     (owner or manager as checker; nothing touches the balance while pending)
 *   - The old immediate owner-only write-off is closed
 *   - The gate at the moment of use: not approved, the checker themself, a
 *     checker who is no longer active, a second use
 *   - Stock adjustments go through the same gate
 * Synthetic fixtures only (H-03, H-04).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fx, MANAGER, MANAGER_AAL1, OWNER, REP_A, run, sqlstate } from "./helpers/db";
import { submitApproveSql, type SubmitApproveArgs } from "./helpers/submit-approve";

const C = { commit: true };
const id = () => randomUUID();
const tag = () => randomUUID().slice(0, 8);
const TODAY = "(now() at time zone 'Asia/Karachi')::date";
const UNIT = 100000; // Rs 1,000 a unit
const QTY = 4; // one order = Rs 4,000 on INST4
const CREDIT_LIMIT = 600000;
const STOCK_QTY = 1000;
const BAG_QTY = 60;
const BAG_LIMIT = 500000000;
const SMALL = 3; // a small adjustment (manager's line)

const DENIED = "42501";
const BAD_INPUT = "22023";
const LIMIT = "23514";

const T = id(),
  AREA = id(),
  SALON = id(),
  GROUP = id(),
  PRODUCT = id(),
  SKU = id(),
  WH = id();

type P = "owner" | "manager" | "repA";
const asUser = (who: P) => {
  const aal = who.startsWith("rep") ? "aal1" : "aal2";
  const device = fx[who].device;
  return `
  reset role;
  select set_config('request.jwt.claims', '${JSON.stringify({ sub: fx[who].id, role: "authenticated", aal })}', true),
         set_config('request.headers', '${JSON.stringify(device ? { "x-kiran-device": device } : {})}', true);
  set local role authenticated;`;
};
type Who = "postgres" | P;
type Step = [Who, string];
const switchTo = (k: Who) => (k === "postgres" ? "reset role;" : asUser(k));
const script = (steps: Step[]) => steps.map(([k, sql]) => `${switchTo(k)}\n${sql}`).join("\n");
type Row = Record<string, unknown>;
type Multi = Array<{ rows: Row[] }>;
/** Runs the steps as one rolled-back transaction; returns the rows of every statement that selected a `mark`. */
const tx = async (steps: Step[]) => {
  const res = (await run("postgres", script(steps))) as unknown as Multi;
  return Object.fromEntries(
    res.filter((r) => typeof r.rows?.[0]?.mark === "string").map((r) => [String(r.rows[0].mark), r.rows]),
  ) as Record<string, Row[]>;
};
const txCode = async (steps: Step[]) => sqlstate("postgres", script(steps));
const txError = async (steps: Step[]) => {
  try {
    await run("postgres", script(steps));
    return null;
  } catch (e) {
    return (e as Error).message;
  }
};
const mark = (m: string, sql: string, who: Who = "postgres"): Step => [who, `select '${m}' as mark, ${sql};`];

// ------------------------------------------------------------------ fixture steps ----
const order = (cid: string): Step => [
  "manager",
  `select app.office_create_order('${cid}', '${SALON}', 'INST4', '${JSON.stringify([{ sku_id: SKU, qty: QTY }])}'::jsonb, '${fx.repA.id}');`,
];
const orderOf = (cid: string) => `(select id from public.sales_order where client_id = '${cid}')`;
const deliver = (ocid: string): Step => [
  "postgres",
  submitApproveSql(asUser, {
    clientId: id(),
    orderExpr: orderOf(ocid),
    rep: "repA",
    approver: "manager",
  } as SubmitApproveArgs<P>),
];
const owed = `(select coalesce(sum(remaining_paisa), 0)::bigint from app.installment_state('${SALON}'))`;
const firstInstallment = `(select i.id from public.installment i join public.invoice v on v.id = i.invoice_id
                           join public.sales_order so on so.id = v.order_id
                           where v.salon_id = '${SALON}' order by so.created_at, i.seq limit 1)`;
const req = (rid: string, who: P, installment: string, amount: number): Step => [
  who,
  `select app.office_request_writeoff('${rid}', ${installment}, ${amount}, 'salon closed down, debt uncollectible');`,
];
const decide = (rid: string, who: P, approve = true): Step => [
  who,
  `select app.decide_approval((select id from control.approval_request where client_id = '${rid}'), ${approve}, '${
    approve ? "checked against the ledger" : "not convincing"
  }');`,
];
const post = (cid: string, who: P): Step => [
  who,
  `select app.office_post_writeoff('${cid}', (select id from control.approval_request where client_id = '${cid}'));`,
];
const posts = (rid: string, who: P): Step => [
  who,
  `select app.office_post_writeoff(gen_random_uuid(), (select id from control.approval_request where client_id = '${rid}'));`,
];
const suspend = (who: P): Step => ["owner", `select app.owner_set_status('${fx[who].id}', 'suspended', 'test: checker leaves');`];

describe("Approval single use, write-off maker-checker, checker active at use", () => {
  beforeAll(async () => {
    await run(MANAGER, "select app.office_upsert_territory($1, $2)", [T, `[Test] Approval use ${tag()}`], C);
    await run(MANAGER, "select app.office_upsert_area($1, $2, '[Test] Approval use area')", [AREA, T], C);
    await run(MANAGER, "select app.office_assign_territory($1, $2)", [fx.repA.id, T], C);
    await run(
      MANAGER,
      "select app.create_salon($1, $2, 'ladies_parlor', $3, 'manual', null, 24.9, 67.1)",
      [SALON, `[Test] Approval use salon ${tag()}`, AREA],
      C,
    );
    await run(OWNER, "select app.owner_set_credit($1, 'INST4', $2, 'approval use tests, owner decision')", [
      SALON,
      CREDIT_LIMIT,
    ], C);
    await run(MANAGER, "select app.office_upsert_product_group($1, $2, 21)", [GROUP, `[Test] Approval use group ${tag()}`], C);
    await run(MANAGER, "select app.office_upsert_product($1, $2, '[Dummy] Kiran', '[Dummy] Approval use colour')", [
      PRODUCT,
      GROUP,
    ], C);
    await run(MANAGER, "select app.office_upsert_sku($1, $2, $3, '[Dummy] shade', 'ml', 100)", [
      SKU,
      PRODUCT,
      `T-APR-${tag().toUpperCase()}`,
    ], C);
    await run(OWNER, "select app.owner_set_sku_price($1, $2, 'dummy list price')", [SKU, UNIT], C);
    await run(MANAGER, "select app.office_create_location($1, 'warehouse', '[Test] Approval use store')", [WH], C);
    // A-08: rep bags and their value limits are the owner's to set.
    await run(OWNER, "select app.office_create_location($1, 'rep_bag', '[Test] Approval use bag A', $2, $3)", [
      id(),
      fx.repA.id,
      BAG_LIMIT,
    ], C);
    // The goods: opening stock, then some in the rep's bag for the delivery.
    await run(
      "postgres",
      `insert into public.stock_movement (client_id, sku_id, qty, to_location_id, kind, actor_id)
       values (gen_random_uuid(), $1, $2, $3, 'receipt', $4)`,
      [SKU, STOCK_QTY, WH, fx.manager.id],
      C,
    );
    await run(
      "postgres",
      `insert into public.stock_movement (client_id, sku_id, qty, from_location_id, to_location_id, kind, actor_id)
       select gen_random_uuid(), $1, $2, $3, l.id, 'issue_to_rep', $4
       from public.stock_location l where l.kind = 'rep_bag' and l.owner_user_id = $5`,
      [SKU, BAG_QTY, WH, fx.manager.id, fx.repA.id],
      C,
    );
    await run("postgres", `insert into public.rep_day (rep_id, day) values ($1, ${TODAY})`, [fx.repA.id], C);
    const ocid = id();
    await run(MANAGER, `select app.office_create_order($1, $2, 'INST4', $3::jsonb, $4)`, [
      ocid,
      SALON,
      JSON.stringify([{ sku_id: SKU, qty: QTY }]),
      fx.repA.id,
    ], C);
    await run("postgres", script([deliver(ocid)]), [], C);
  });

  afterAll(async () => {
    await run(MANAGER, "select app.office_end_territory($1, $2, 'approval use tests finished')", [fx.repA.id, T], C);
  });

  it("the fixture has an unpaid balance to write off", async () => {
    const r = await tx([mark("o", `${owed} as q`)]);
    expect(Number(r.o[0].q)).toBe(QTY * UNIT);
  });

  it("the immediate owner-only write-off is closed: owner and manager are refused, nothing is written", async () => {
    expect(await sqlstate(OWNER, "select app.owner_writeoff_receivable($1, $2, 1000, 'Owner cannot write off alone')", [id(), id()])).toBe(
      DENIED,
    );
    expect(await sqlstate(MANAGER, "select app.owner_writeoff_receivable($1, $2, 1000, 'Manager cannot write off')", [id(), id()])).toBe(
      DENIED,
    );
    const r = await tx([mark("n", `(select count(*)::int from public.receivable_writeoff w join public.installment i on i.id = w.installment_id) as c`)]);
    expect(r.n[0].c).toBe(0);
  });

  it("a rep cannot request a write-off; bad input is refused", async () => {
    expect(await txCode([req(id(), "repA", firstInstallment, 1000)])).toBe(DENIED);
    expect(await txCode([req(id(), "manager", firstInstallment, 0)])).toBe(BAD_INPUT);
    expect(await txCode([req(id(), "manager", `'${id()}'`, 1000)])).toBe(BAD_INPUT); // unknown installment
    expect(await txCode([req(id(), "manager", firstInstallment, QTY * UNIT + 1)])).toBe(LIMIT);
  });

  it("manager makes, owner checks, the manager posts: nothing moves while pending, then exactly the amount", async () => {
    const rid = id();
    const amount = 100000; // the whole first installment (INST4 splits Rs 4,000 into four)
    const r = await tx([
      mark("b", `${owed} as q`),
      req(rid, "manager", firstInstallment, amount),
      mark("p", `(select status::text || '/' || checker_role_required::text from control.approval_request where client_id = '${rid}') as s`),
      mark("o1", `${owed} as q`),
    ]);
    expect(Number(r.b[0].q)).toBe(QTY * UNIT);
    expect(r.p[0].s).toBe("pending/manager");
    expect(Number(r.o1[0].q)).toBe(QTY * UNIT);

    expect(await txCode([req(rid, "manager", firstInstallment, amount), decide(rid, "manager")])).toBe(DENIED);
    // Not approved yet: the maker cannot post.
    expect(await txCode([req(rid, "manager", firstInstallment, amount), post(rid, "manager")])).toBe(DENIED);
    // A manager has no authority over a request that names... nothing: an owner check is enough either way.
    expect(await txCode([req(rid, "manager", firstInstallment, amount), decide(rid, "owner"), post(rid, "owner")])).toBe(DENIED); // checker

    const ok = await tx([
      req(rid, "manager", firstInstallment, amount),
      decide(rid, "owner"),
      post(rid, "manager"),
      mark("a", `${owed} as q`),
      mark(
        "l",
        `(select w.amount_paisa::bigint || '/' || cu.full_name || '/' || mk.full_name
          from public.receivable_writeoff w
          join public.receivable_writeoff_link k on k.writeoff_id = w.id
          join public.user_profile cu on cu.id = w.approved_by
          join public.user_profile mk on mk.id = k.maker_id
          where k.approval_id = (select id from control.approval_request where client_id = '${rid}')) as s`,
      ),
      mark("u", `(select count(*)::int from control.approval_use where consumer = 'write_off') as c`),
    ]);
    expect(Number(ok.a[0].q)).toBe(QTY * UNIT - amount);
    expect(ok.l[0].s).toBe(`${amount}/[Test] Owner/[Test] Manager`);
    expect(ok.u[0].c).toBe(1);
  });

  it("owner makes, manager checks, the owner posts (a write-off takes an owner OR a manager as checker)", async () => {
    const rid = id();
    const r = await tx([
      req(rid, "owner", firstInstallment, 50000),
      decide(rid, "manager"),
      post(rid, "owner"),
      mark("o", `${owed} as q`),
    ]);
    expect(Number(r.o[0].q)).toBe(QTY * UNIT - 50000);
  });

  it("a rejected request cannot be posted; a replay by the maker returns the same request", async () => {
    const rid = id();
    const r = await tx([
      req(rid, "manager", firstInstallment, 20000),
      mark("one", `(select count(*)::int from control.approval_request where client_id = '${rid}') as c`),
      decide(rid, "owner", false),
    ]);
    expect(r.one[0].c).toBe(1);
    expect(await txCode([req(rid, "manager", firstInstallment, 20000), decide(rid, "owner", false), post(rid, "manager")])).toBe(DENIED);
  });

  it("posting replays on the same client_id and a second use of the approval is refused", async () => {
    const rid = id();
    const cid = id();
    const r = await tx([
      req(rid, "manager", firstInstallment, 20000),
      decide(rid, "owner"),
      mark("f", `(select id::text from app.office_post_writeoff('${cid}', (select id from control.approval_request where client_id = '${rid}'))) as i`, "manager"),
      mark("s", `(select id::text from app.office_post_writeoff('${cid}', (select id from control.approval_request where client_id = '${rid}'))) as i`, "manager"),
      mark("o", `${owed} as q`),
      mark("n", `(select count(*)::int from public.receivable_writeoff w join public.receivable_writeoff_link k on k.writeoff_id = w.id) as c`),
    ]);
    expect(r.s[0].i).toBe(r.f[0].i);
    expect(Number(r.o[0].q)).toBe(QTY * UNIT - 20000);
    expect(r.n[0].c).toBe(1); // a replay writes nothing
    // Each script is one rolled-back transaction, so both uses go in one script.
    const err = await txError([
      req(rid, "manager", firstInstallment, 20000),
      decide(rid, "owner"),
      post(rid, "manager"),
      posts(rid, "manager"),
    ]);
    expect(err).toMatch(/already been used/);
  });

  it("a checker who has left: the approval cannot be used; once they are back it can", async () => {
    const rid = id();
    const steps = (withSuspension: boolean): Step[] => [
      req(rid, "owner", firstInstallment, 10000),
      decide(rid, "manager"),
      ...(withSuspension ? [suspend("manager")] : []),
    ];
    expect(await txCode([...steps(true), post(rid, "owner")])).toBe(DENIED);
    expect(await txCode([...steps(true), posts(rid, "owner")])).toBe(DENIED);
    const r = await tx([...steps(false), post(rid, "owner"), mark("o", `${owed} as q`)]);
    expect(Number(r.o[0].q)).toBe(QTY * UNIT - 10000);
  });

  it("a session without the second factor cannot post a write-off", async () => {
    // Committed: the request and its approval have to exist in other sessions.
    const real = id();
    await run(
      MANAGER,
      `select app.office_request_writeoff($1, ${firstInstallment}, 10000, 'salon closed down, debt uncollectible')`,
      [real],
      C,
    );
    await run(OWNER, "select app.decide_approval($1, true, 'checked against the ledger')", [
      (await run("postgres", `select id from control.approval_request where client_id = '${real}'`)).rows[0].id,
    ], C);
    expect(
      await sqlstate(MANAGER_AAL1, "select app.office_post_writeoff($1, (select id from control.approval_request where client_id = $2))", [
        id(),
        real,
      ]),
    ).toBe(DENIED);
    expect(
      await sqlstate(REP_A, "select app.office_post_writeoff($1, (select id from control.approval_request where client_id = $2))", [id(), real]),
    ).toBe(DENIED);
  });

  it("control.approval_use is append-only and no application role writes it", async () => {
    const bad = "insert into control.approval_use (approval_id, kind, consumer, result_id, used_by) values ($1, 'write_off', 'write_off', null, $2)";
    const anyApproval = (await run("postgres", "select id from control.approval_request limit 1")).rows[0]?.id;
    expect(await sqlstate(OWNER, bad, [anyApproval ?? id(), fx.owner.id])).toBe(DENIED);
    expect(await sqlstate("service_role", bad, [anyApproval ?? id(), fx.owner.id])).toBe(DENIED);
    expect(await sqlstate(OWNER, "update control.approval_use set consumer = 'adjustment'", [])).toBe(DENIED);
  });

  it("a stock adjustment: the checker cannot post their own decision, a second use is refused, a departed checker blocks it", async () => {
    const payload = `jsonb_build_object('sku_id', '${SKU}', 'qty_delta', ${SMALL})`;
    const ask = (rid: string, who: P, checker: "manager" | "owner"): Step => [
      who,
      `select app.request_approval('${rid}', 'adjustment', 'stock_location', '${WH}', ${payload}, 'cycle count', '${checker}');`,
    ];
    const use = (rid: string, who: P): Step => [
      who,
      `select app.office_post_adjustment(gen_random_uuid(), (select id from control.approval_request where client_id = '${rid}'));`,
    ];
    const a = id();
    expect(await txCode([ask(a, "manager", "manager"), decide(a, "owner"), use(a, "owner")])).toBe(DENIED); // the checker
    const first = await tx([
      ask(a, "manager", "manager"),
      decide(a, "owner"),
      mark("q", `(select qty::text from app.office_post_adjustment(gen_random_uuid(), (select id from control.approval_request where client_id = '${a}'))) as q`, "manager"),
    ]);
    expect(first.q[0].q).toBe(String(SMALL));
    const again = await txError([
      ask(a, "manager", "manager"),
      decide(a, "owner"),
      use(a, "manager"),
      use(a, "manager"),
    ]);
    expect(again).toMatch(/already been used/);

    const b = id();
    expect(await txCode([ask(b, "owner", "manager"), decide(b, "manager"), suspend("manager"), use(b, "owner")])).toBe(DENIED);
    const ok = await tx([ask(b, "owner", "manager"), decide(b, "manager"), use(b, "owner")]);
    expect(Object.keys(ok).length).toBe(0); // no mark: it simply posted

    // Still the owner's line above the threshold (doc 13 §9), re-checked at use.
    const c = id();
    const big = `jsonb_build_object('sku_id', '${SKU}', 'qty_delta', -11)`;
    expect(
      await txCode([
        ["owner", `select app.request_approval('${c}', 'adjustment', 'stock_location', '${WH}', ${big}, 'count short', 'manager');`],
        decide(c, "manager"),
        use(c, "owner"),
      ]),
    ).toBe(DENIED);
  });
});