/**
 * An invoice issued on a confirmed order, with no delivery (minimal coherent scope, MJ's descope of 2026-11-27):
 * migrations 20261127100000 (the status `invoiced`) and 20261127100100 (schema, guard, schedule, signature gate,
 * document). Slice M2 (app.office_issue_order_invoice, migration 20261127101000) is tested here too.
 *
 * What this file proves: the order can become invoiced and is final after; an invoice has exactly one source, a
 * delivery or an issuance; a delivery-less invoice passes the signature gate for an API caller while the delivery
 * rule itself is unchanged (invoice-composer-signature.test.ts keeps proving the refusal); its installments start
 * on the issue date; its document carries the order's lines and a snapshot is written.
 *
 * Catalogue, territory and salon are committed with fresh ids; every order runs in one rolled-back transaction.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { approveSalon, fx, MANAGER, MANAGER_AAL1, OWNER, REP_A, run, type Who } from "./helpers/db";

const C = { commit: true };
const id = () => randomUUID();
const tag = () => randomUUID().slice(0, 8);
const one = async (who: Who, sql: string, params: unknown[] = []) => (await run(who, sql, params, C)).rows[0];
const TODAY = "(now() at time zone 'Asia/Karachi')::date";

const TERRITORY = id();
const AREA = id();
const SALON = id();
const GROUP = id();
const PRODUCT = id();
const SKU = id();
const PRICE = 120000; // Rs 1,200
const QTY = 3;
const WH = id();
const BAG_A = `(select l.id from public.stock_location l where l.kind = 'rep_bag' and l.owner_user_id = '${fx.repA.id}')`;
const OPENING_STOCK = 100;
const SALON_CRED = id(); // INST2, limit Rs 50,000
const LIMIT_CRED = 5000000;
const DENIED = "42501";
const BAD_INPUT = "22023";
const CHECK = "23514";

const MANAGER_CLAIMS = JSON.stringify({ sub: fx.manager.id, role: "authenticated", aal: "aal2" });
const OPEN_DAYS = [fx.repA.id, fx.repB.id]
  .map((rep) => `insert into public.rep_day (rep_id, day) values ('${rep}', ${TODAY}) on conflict (rep_id, day) do nothing;`)
  .join("\n");
/** Steps run in order in one rolled-back transaction; returns the rows of the last statement. */
type Multi = Array<{ rows: Array<Record<string, unknown>> }>;
const AS_MANAGER = `reset role;
  select set_config('request.jwt.claims', '${MANAGER_CLAIMS}', true), set_config('request.headers', '{}', true);
  set local role authenticated;`;
const AS_PG = "reset role;";
const tx = async (sql: string) => ((await run("postgres", `${OPEN_DAYS}\n${sql}`)) as unknown as Multi).at(-1)?.rows ?? [];
const failureOf = async (who: Who, sql: string) => {
  try {
    await run(who, sql);
    return null;
  } catch (e) {
    const err = e as { code?: string; message?: string; constraint?: string };
    return { code: err.code, message: err.message, constraint: err.constraint };
  }
};

const lines = (qty: number) => `'${JSON.stringify([{ sku_id: SKU, qty }])}'::jsonb`;
const order = (cid: string, qty: number = QTY) =>
  `select (app.office_create_order('${cid}', '${SALON}', 'CASH', ${lines(qty)})).*;`;
const byCid = (cid: string) => `(select id from public.sales_order where client_id = '${cid}')`;
/** A committed order, confirmed at once (cash, list price). */
const confirmedOrder = async () => {
  const cid = id();
  await one(MANAGER, order(cid));
  return cid;
};
/** A committed cash order for a given quantity (confirmed unless the quantity is more than the warehouse holds). */
const confirmedOrderQty = async (qty: number) => {
  const cid = id();
  await one(MANAGER, `select (app.office_create_order('${cid}', '${SALON}', 'CASH', ${lines(qty)})).*;`);
  return cid;
};
/** An invoice row's fixed columns, from the order; `extra` names the source columns and `values` supplies them. */
const invoiceRow = (cid: string, extra: string, values: string) => `
  insert into public.invoice (number, order_id, salon_id, rep_id, plan, subtotal_paisa, discount_paisa, total_paisa,
                              issued_by, commission_rate_bp${extra})
  select app.next_doc_number('INV'), o.id, o.salon_id, '${fx.repA.id}', o.plan, o.subtotal_paisa, 0, o.total_paisa,
         '${fx.manager.id}', 0${values}
  from public.sales_order o where o.id = ${byCid(cid)} and o.status = 'confirmed'
  returning id, number;`;
/** An invoice row written directly for an order, as an API caller (the manager's claims are set, so the signature gate runs its checks). */
const issueRow = (cid: string, issueClientId = id()) =>
  `select set_config('request.jwt.claims', '${MANAGER_CLAIMS}', true);\n${invoiceRow(cid, ", issue_client_id", `, '${issueClientId}'`)}`;

beforeAll(async () => {
  await one(MANAGER, "select app.office_upsert_territory($1, $2)", [TERRITORY, `[Test] Issue territory ${tag()}`]);
  await one(MANAGER, "select app.office_upsert_area($1, $2, '[Test] Issue area')", [AREA, TERRITORY]);
  await one(MANAGER, "select app.office_assign_territory($1, $2)", [fx.repA.id, TERRITORY]);
  await one({ as: "repA" }, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.9, 67.1)", [
    SALON,
    `[Test] Issue salon ${tag()}`,
    AREA,
  ]);
  await approveSalon(SALON);
  await one(MANAGER, "select app.office_upsert_product_group($1, $2, 21)", [GROUP, `[Test] Issue colour ${tag()}`]);
  await one(MANAGER, "select app.office_upsert_product($1, $2, '[Dummy] Kiran', '[Dummy] Issue colour')", [PRODUCT, GROUP]);
  await one(MANAGER, "select app.office_upsert_sku($1, $2, $3, '[Dummy] shade', 'ml', 100)", [
    SKU,
    PRODUCT,
    `T-ISS-${tag().toUpperCase()}`,
  ]);
  await one(OWNER, "select app.owner_set_sku_price($1, $2, 'dummy list price')", [SKU, PRICE]);
  await one(MANAGER, "select app.office_create_location($1, 'warehouse', '[Test] Issue store')", [WH]);
  await one(
    OWNER,
    "select app.office_create_location($1, 'rep_bag', '[Test] Issue bag A', $2, 2000000) where not exists (select 1 from public.stock_location l where l.kind = 'rep_bag' and l.owner_user_id = $2)",
    [id(), fx.repA.id],
  );
  // Opening stock (goods receipts arrive with the vault, P1-05), as a receipt row.
  await one(
    "postgres",
    `insert into public.stock_movement (client_id, sku_id, qty, to_location_id, kind, actor_id)
     values (gen_random_uuid(), $1, $2, $3, 'receipt', $4)`,
    [SKU, OPENING_STOCK, WH, fx.manager.id],
  );
  // An installment salon with a credit profile, for the exposure test.
  await one({ as: "repA" }, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.9, 67.1)", [
    SALON_CRED,
    `[Test] Issue credit salon ${tag()}`,
    AREA,
  ]);
  await approveSalon(SALON_CRED);
  await one(OWNER, "select app.owner_set_credit($1, 'INST2', $2, 'issue tests, owner decision')", [SALON_CRED, LIMIT_CRED]);
});

afterAll(async () => {
  await one(MANAGER, "select app.office_end_territory($1, $2, 'order issuance tests finished')", [fx.repA.id, TERRITORY]);
});

describe("schema: the invoiced status and an invoice with exactly one source", () => {
  it("the order status enum has invoiced beside the delivery states", async () => {
    const labels = await run(
      "postgres",
      "select enumlabel from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'order_status' order by e.enumsortorder",
    );
    expect(labels.rows.map((r) => r.enumlabel)).toEqual([
      "draft",
      "confirmed",
      "partially_delivered",
      "delivered",
      "closed",
      "cancelled",
      "invoiced",
    ]);
  });

  it("an invoice row needs exactly one source: a delivery or an issuance key", async () => {
    const cid = await confirmedOrder();
    const neither = await failureOf("postgres", invoiceRow(cid, "", ""));
    const both = await failureOf("postgres", invoiceRow(cid, ", delivery_id, issue_client_id", `, '${id()}', '${id()}'`));
    // Both source checks fire (a delivery with no delivery_by also breaks invoice_delivered_by_set);
    // Postgres reports the first one alphabetically.
    expect([neither?.code, neither?.constraint]).toEqual(["23514", "invoice_source"]);
    expect([both?.code, both?.constraint]).toEqual(["23514", "invoice_delivered_by_set"]);
  });

  it("an order is issued at most once: the second delivery-less invoice is refused", async () => {
    const cid = await confirmedOrder();
    // The first delivery-less invoice is committed; the partial unique index allows exactly one, so the second is refused.
    expect(await run("postgres", invoiceRow(cid, ", issue_client_id", `, '${id()}'`), [], C)).toBeTruthy();
    const second = await failureOf("postgres", invoiceRow(cid, ", issue_client_id", `, '${id()}'`));
    expect([second?.code, second?.constraint]).toEqual(["23505", "invoice_one_issue_per_order"]);
  });

  it("an issuance key is used once (its idempotency)", async () => {
    const a = await confirmedOrder();
    const b = await confirmedOrder();
    const key = id();
    expect(await run("postgres", issueRow(a, key), [], C)).toBeTruthy();
    const again = await failureOf("postgres", issueRow(b, key));
    expect([again?.code, again?.constraint]).toEqual(["23505", "invoice_issue_client_id_key"]);
  });
});

describe("the transition guard: confirmed -> invoiced, and final after", () => {
  const set = (cid: string, what: string) => `update public.sales_order set ${what} where id = ${byCid(cid)};`;
  const moves = async (cid: string, what: string) =>
    failureOf("postgres", `${AS_MANAGER}${order(cid)}; ${AS_PG}${set(cid, what)}`);

  it("a confirmed order becomes invoiced with its issue time", async () => {
    const cid = id();
    const rows = await tx(
      `${AS_MANAGER}${order(cid)}; ${AS_PG}${set(cid, "status = 'invoiced', invoiced_at = now()")} select status::text, invoiced_at is not null issued from public.sales_order where client_id = '${cid}';`,
    );
    expect(rows).toEqual([{ status: "invoiced", issued: true }]);
  });

  it("invoiced needs its issue time, and the issue time needs invoiced", async () => {
    expect((await moves(id(), "status = 'invoiced'"))?.code).toBe("23514");
    const cid = await confirmedOrder();
    // The guard (control.sales_order_guard) refuses a hand-written issue time before the CHECK is
    // reached: the issue time is written once, by the transition to invoiced, never by hand.
    expect((await failureOf("postgres", set(cid, "invoiced_at = now()")))?.code).toBe("42501");
  });

  it("an invoiced order is final: not cancelled, not delivered, and its issue time does not move", async () => {
    const cid = await confirmedOrder();
    const final = `update public.sales_order set status = 'invoiced', invoiced_at = now() where id = ${byCid(cid)};`;
    const refused = (what: string) => failureOf("postgres", `${AS_MANAGER}${order(cid)}; ${AS_PG}${final} ${set(cid, what)}`);
    expect(
      (await refused(`status = 'cancelled', cancelled_at = now(), cancelled_by = '${fx.manager.id}', cancel_reason = 'test'`))
        ?.code,
    ).toBe("42501");
    expect((await refused("status = 'delivered'"))?.code).toBe("42501");
    expect((await refused("invoiced_at = now() + interval '1 hour'"))?.code).toBe("42501");
  });
});

describe("a delivery-less invoice: gate, schedule, document, snapshot", () => {
  it("passes the signature gate for an API caller, gets installments from the issue date, and is snapshotted", async () => {
    const cid = await confirmedOrder();
    const rows = await tx(`
      ${AS_MANAGER}${order(cid)};
      ${AS_PG}${issueRow(cid)}
      select i.number, i.delivery_id is null as no_delivery, i.delivered_by is null as nobody_delivered,
             (select count(*)::int from public.installment x where x.invoice_id = i.id) installments,
             (select min(x.due_on)::text from public.installment x where x.invoice_id = i.id) first_due,
             (i.issued_at at time zone 'Asia/Karachi')::date::text issue_date,
             (select count(*)::int from public.invoice_snapshot z where z.invoice_id = i.id) snapshots,
             (select z.doc_hash = encode(sha256(convert_to(z.document::text, 'utf8')), 'hex') from public.invoice_snapshot z where z.invoice_id = i.id) hash_ok,
             (select z.document -> 'total_qty' from public.invoice_snapshot z where z.invoice_id = i.id) total_qty,
             jsonb_array_length(z.document -> 'lines') lines
      from public.invoice i join public.invoice_snapshot z on z.invoice_id = i.id
      where i.order_id = ${byCid(cid)};`);
    const r0 = rows[0] as {
      number: string;
      no_delivery: boolean;
      nobody_delivered: boolean;
      installments: number;
      first_due: string | null;
      issue_date: string;
      snapshots: number;
      hash_ok: boolean;
      total_qty: number;
      lines: number;
    };
    expect(r0).toMatchObject({
      no_delivery: true,
      nobody_delivered: true,
      snapshots: 1,
      hash_ok: true,
      total_qty: QTY,
      lines: 1,
    });
    expect(r0.installments).toBeGreaterThan(0);
    expect(r0.first_due !== null && r0.first_due >= r0.issue_date).toBe(true);
    expect(r0.number).toMatch(/^INV-[0-9]{2}-[0-9]{6}$/);
  });

  it("the document carries the order's own lines and prices, and no delivery block", async () => {
    const cid = await confirmedOrder();
    const rows = await tx(`
      ${AS_MANAGER}${order(cid)};
      ${AS_PG}${issueRow(cid)}
      select d.document -> 'lines' -> 0 line, d.document -> 'delivery' delivery, d.document -> 'totals' totals,
             d.document -> 'issue_date' issue_date
      from public.invoice i join lateral (select app.invoice_document_live(i.id) document) d on true
      where i.order_id = ${byCid(cid)};`);
    const r = rows[0] as {
      line: Record<string, unknown>;
      delivery: Record<string, unknown>;
      totals: Record<string, unknown>;
      issue_date: string;
    };
    expect(r.line).toMatchObject({
      sku_id: SKU,
      qty: QTY,
      list_price_paisa: PRICE,
      unit_price_paisa: PRICE,
      discount_paisa: 0,
      gross_paisa: PRICE * QTY,
      line_total_paisa: PRICE * QTY,
    });
    expect(r.delivery).toEqual({ delivered_at: null, received_by_name: null, status: null });
    expect(r.totals).toEqual({ subtotal_paisa: PRICE * QTY, discount_paisa: 0, total_paisa: PRICE * QTY });
  });

  it("the schedule adds up to the invoice total and starts no earlier than the issue date", async () => {
    const cid = await confirmedOrder();
    const rows = await tx(`
      ${AS_MANAGER}${order(cid)};
      ${AS_PG}${issueRow(cid)}
      select i.plan::text plan, (select count(*)::int from public.installment x where x.invoice_id = i.id) n,
             (select sum(x.amount_due_paisa)::bigint from public.installment x where x.invoice_id = i.id) sum
      from public.invoice i where i.order_id = ${byCid(cid)};`);
    expect(rows[0]).toMatchObject({ plan: "CASH", sum: String(PRICE * QTY) });
    expect((rows[0] as { n: number }).n).toBeGreaterThan(0);
  });
});

// ------------------------------------------------------------------ slice M2 ----
const issue = (key: string, cid: string, loc: string = `'${WH}'`) =>
  `select (app.office_issue_order_invoice('${key}', ${byCid(cid)}, ${loc})).number;`;
const issueAs = async (who: Who, key: string, cid: string, loc: string = `'${WH}'`) =>
  (await run(who, issue(key, cid, loc), [], C)).rows[0]?.number as string | undefined;
const issueFailure = async (who: Who, key: string, cid: string, loc: string = `'${WH}'`) => {
  try {
    await run(who, issue(key, cid, loc));
    return null;
  } catch (e) {
    const err = e as { code?: string; message?: string };
    return { code: err.code, message: err.message };
  }
};
const onHand = () => run("postgres", "select app.on_hand($1, $2)::int n", [WH, SKU]);
const orderState = (cid: string) =>
  run(
    "postgres",
    `select o.status::text, o.invoiced_at is not null as issued,
            (select count(*)::int from public.invoice i where i.order_id = o.id) invoices,
            (select count(*)::int from public.invoice_snapshot z join public.invoice i on i.id = z.invoice_id where i.order_id = o.id) snapshots,
            (select count(*)::int from public.stock_movement m where m.source_type = 'order' and m.source_id = o.id) sales,
            (select count(*)::int from public.installment x join public.invoice i on i.id = x.invoice_id where i.order_id = o.id) installments
     from public.sales_order o where o.client_id = '${cid}'`,
  ).then((r) => r.rows[0]);

describe("issuing an invoice on a confirmed order (app.office_issue_order_invoice)", () => {
  it("writes the number, the sale movement, the installments and the snapshot, and moves the order to invoiced; a replay returns the same invoice", async () => {
    const cid = await confirmedOrder();
    const key = id();
    const before = (await onHand()).rows[0].n;
    const number = await issueAs(MANAGER, key, cid);
    expect(number).toMatch(/^INV-[0-9]{2}-[0-9]{6}$/);
    expect(await orderState(cid)).toEqual({
      status: "invoiced",
      issued: true,
      invoices: 1,
      snapshots: 1,
      sales: 1,
      installments: expect.any(Number),
    });
    expect((await onHand()).rows[0].n).toBe(before - QTY);
    expect(await issueAs(MANAGER, key, cid)).toBe(number);
    // The replay belongs to its issuer (H-08, as the function documents); another office user is refused, as
    // the replay-refusal test below asserts.
    expect((await issueFailure(OWNER, key, cid))?.code).toBe("23505");
    expect(await orderState(cid)).toEqual({
      status: "invoiced",
      issued: true,
      invoices: 1,
      snapshots: 1,
      sales: 1,
      installments: expect.any(Number),
    });
    expect((await onHand()).rows[0].n).toBe(before - QTY);
  });

  it("the owner issues too; the invoice carries the order's figures and the attribution stamps", async () => {
    const cid = await confirmedOrder();
    expect(await issueAs(OWNER, id(), cid)).toMatch(/^INV-/);
    const rows = await run(
      "postgres",
      `select i.subtotal_paisa::int sub, i.total_paisa::int total, i.delivery_id is null as no_delivery, i.delivered_by is null as nobody,
              i.issued_by = '${fx.manager.id}' as by_manager, i.issue_client_id is not null as keyed,
              i.commission_rep_id is null as no_assigned_rep, i.commission_rate_bp
       from public.invoice i where i.order_id = ${byCid(cid)}`,
    );
    expect(rows.rows[0]).toEqual({
      sub: PRICE * QTY,
      total: PRICE * QTY,
      no_delivery: true,
      nobody: true,
      by_manager: false,
      keyed: true,
      no_assigned_rep: true,
      commission_rate_bp: 0,
    });
  });

  it("numbers are consecutive across orders and a refused issue consumes no number", async () => {
    const a = await confirmedOrder();
    const b = await confirmedOrder();
    const short = await confirmedOrderQty(OPENING_STOCK + 1);
    const lastNo = async () =>
      (await run("postgres", "select last_no::int n from control.doc_counter where doc_type = 'INV' order by fy desc limit 1"))
        .rows[0].n as number;
    const start = await lastNo();
    const na = await issueAs(MANAGER, id(), a);
    expect((await issueFailure(MANAGER, id(), short))?.code).toBe(CHECK);
    const nb = await issueAs(MANAGER, id(), b);
    expect([na, nb]).toEqual([
      `INV-${na?.slice(4, 6)}-${String(start + 1).padStart(6, "0")}`,
      `INV-${na?.slice(4, 6)}-${String(start + 2).padStart(6, "0")}`,
    ]);
  });

  it("only the office at AAL2 issues: a manager without the second factor, a rep, anonymous and a service key are refused, and nothing is written", async () => {
    const cid = await confirmedOrder();
    const attempts = await Promise.all(
      [MANAGER_AAL1, REP_A, "anon", "service_role"].map((who) => issueFailure(who as Who, id(), cid)),
    );
    expect(attempts.map((f) => f?.code ?? null)).toEqual([DENIED, DENIED, DENIED, DENIED]);
    expect(await orderState(cid)).toEqual({
      status: "confirmed",
      issued: false,
      invoices: 0,
      snapshots: 0,
      sales: 0,
      installments: 0,
    });
  });

  it("refuses a draft order held for approval, an unknown order, an inactive or missing location, a rep bag, and a client_id reused for another order", async () => {
    // A held draft: an order priced below list parks itself at draft with a pending discount approval (CTL-07);
    // the guard refuses a hold on a confirmed order, so the held order is created held, not held afterwards.
    const held = id();
    await one(
      MANAGER,
      `select (app.office_create_order('${held}', '${SALON}', 'CASH', '${JSON.stringify([{ sku_id: SKU, qty: QTY, unit_price_paisa: 1 }])}'::jsonb)).*;`,
    );
    expect((await issueFailure(MANAGER, id(), held))?.code).toBe(BAD_INPUT);
    expect((await issueFailure(MANAGER, id(), "00000000-0000-0000-0000-000000000000"))?.code).toBe(BAD_INPUT);
    expect((await issueFailure(MANAGER, id(), "00000000-0000-0000-0000-000000000000"))?.message).toContain("unknown order");
    expect((await issueFailure(MANAGER, id(), held, "'00000000-0000-0000-0000-000000000000'"))?.message).toContain(
      "only a confirmed order",
    );
    // The location checks come after the status check, so they are probed on a confirmed order.
    const confirmed = await confirmedOrder();
    expect((await issueFailure(MANAGER, id(), confirmed, "'00000000-0000-0000-0000-000000000000'"))?.message).toContain(
      "unknown or inactive stock location",
    );
    expect((await issueFailure(MANAGER, id(), confirmed, BAG_A))?.message).toContain("out of a warehouse");
    const other = await confirmedOrder();
    const key = id();
    await issueAs(MANAGER, key, other);
    const reused = await issueFailure(MANAGER, key, held);
    expect([reused?.code, reused?.message]).toEqual(["23505", "client_id already used with different content"]);
    expect(await orderState(held)).toEqual({
      status: "draft",
      issued: false,
      invoices: 0,
      snapshots: 0,
      sales: 0,
      installments: 0,
    });
  });

  it("insufficient stock refuses the whole issue: no movement, no invoice, no number, the order stays confirmed", async () => {
    const cid = await confirmedOrderQty(OPENING_STOCK + 1);
    const before = (await onHand()).rows[0].n;
    const f = await issueFailure(MANAGER, id(), cid);
    expect([f?.code, f?.message]).toEqual([CHECK, `insufficient stock at the warehouse: T-ISS-${""}`.slice(0, 0) + f?.message]);
    expect(f?.message).toContain("insufficient stock at the warehouse");
    expect((await onHand()).rows[0].n).toBe(before);
    expect(await orderState(cid)).toEqual({
      status: "confirmed",
      issued: false,
      invoices: 0,
      snapshots: 0,
      sales: 0,
      installments: 0,
    });
  });

  it("an order is invoiced once: a second issue with a new key is refused, and so is a delivered order", async () => {
    const cid = await confirmedOrder();
    await issueAs(MANAGER, id(), cid);
    expect((await issueFailure(MANAGER, id(), cid))?.message).toContain("only a confirmed order");
    const delivered = await confirmedOrder();
    await run("postgres", `update public.sales_order set status = 'delivered' where id = ${byCid(delivered)}`, [], C);
    expect((await issueFailure(MANAGER, id(), delivered))?.message).toContain("only a confirmed order");
  });

  it("a replay by another office user, or for another order, is refused", async () => {
    const cid = await confirmedOrder();
    const key = id();
    await issueAs(MANAGER, key, cid);
    expect((await issueFailure(OWNER, key, cid))?.code).toBe("23505");
    const other = await confirmedOrder();
    expect((await issueFailure(MANAGER, key, other))?.code).toBe("23505");
  });
});

describe("what an issued order still means elsewhere", () => {
  it("credit cover does not drop at issuance: the order stops counting as undelivered and its invoice takes over", async () => {
    const cid = id();
    await one(MANAGER, `select (app.office_create_order('${cid}', '${SALON_CRED}', 'INST2', ${lines(QTY)})).*;`);
    const exposure = async () => (await run("postgres", "select app.salon_exposure($1)::bigint e", [SALON_CRED])).rows[0].e;
    const undelivered = async () =>
      (
        await run(
          "postgres",
          `select sum(app.order_undelivered_paisa(o.id))::bigint u from public.sales_order o where o.client_id = $1
             and o.status in ('confirmed', 'partially_delivered')`,
          [cid],
        )
      ).rows[0].u;
    const before = await exposure();
    expect(Number(before)).toBe(PRICE * QTY); // bigint sums arrive as text
    expect(Number(await undelivered())).toBe(PRICE * QTY);
    await issueAs(MANAGER, id(), cid);
    expect(await undelivered()).toBe(null);
    expect(await exposure()).toBe(before);
  });

  it("the order's steps project without an error and show the invoice as issued", async () => {
    const cid = await confirmedOrder();
    await issueAs(MANAGER, id(), cid);
    const rows = await run("postgres", `select step_key, state from app.order_steps_projected(${byCid(cid)}) order by sort_no`);
    expect(rows.rows.length).toBeGreaterThan(0);
    expect(rows.rows.find((r) => r.step_key === "invoice_issued")).toBeTruthy();
    expect(rows.rows.map((r) => r.state)).not.toContain("error");
  });
});

// ------------------------------------------------------------------ slice M3 ----
const REVERSAL_LIMIT = 1000000; // Rs 10,000, the seeded approval.payment_reversal.owner_above_paisa
const SMALL = 100000; // Rs 1,000
/** A freshly created and approved installment salon with credit limit, isolating FIFO payment allocation. */
const freshCreditSalon = async () => {
  const sid = id();
  await one({ as: "repA" }, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.9, 67.1)", [
    sid,
    `[Test] Fresh credit salon ${tag()}`,
    AREA,
  ]);
  await approveSalon(sid);
  await one(OWNER, "select app.owner_set_credit($1, 'INST2', $2, 'fresh credit salon, test isolation')", [sid, LIMIT_CRED]);
  return sid;
};
/** An installment order on the credit salon, issued: Rs 1,200 a unit. */
const issuedInstallmentOrder = async (qty: number, salonId = SALON_CRED) => {
  const cid = id();
  await one(MANAGER, `select (app.office_create_order('${cid}', '${salonId}', 'INST2', ${lines(qty)})).*;`);
  await issueAs(MANAGER, id(), cid);
  return cid;
};
/** A bank payment the office records against the credit salon; returns the payment id. */
const pay = async (who: Who, amount: number, salonId = SALON_CRED) =>
  (
    await one(who, "select (app.office_record_payment($1, $2, $3, '[Dummy] Bank', $4)).payment_id", [
      id(),
      salonId,
      amount,
      `ISS-${tag().toUpperCase()}`,
    ])
  ).payment_id as string;
const attempt = async (who: Who, sql: string, params: unknown[] = [], opts: { commit?: boolean } = {}) => {
  try {
    const r = await run(who, sql, params, opts);
    return { ok: true as const, rows: r.rows };
  } catch (e) {
    const err = e as { code?: string; message?: string };
    return { ok: false as const, code: err.code, message: err.message };
  }
};
// A reversal that succeeds must persist (the state must demote for the later reads), so it commits;
// refusal probes keep the rollback default.
const reverse = (who: Who, paymentId: string) =>
  attempt(who, "select app.office_reverse_payment($1, $2, 'recorded by mistake')", [id(), paymentId], C);
const paymentState = async (cid: string, who: Who = MANAGER) =>
  ((await run(who, "select app.order_payment_state(o.id) s from public.sales_order o where o.client_id = $1", [cid])).rows[0]
    ?.s ?? null) as string | null;

describe("paid states are derived, never written (app.order_payment_state)", () => {
  it("null before an invoice; unpaid, partially_paid, paid as payments land against the issued invoice", async () => {
    const salon = await freshCreditSalon();
    const cid = id();
    await one(MANAGER, `select (app.office_create_order('${cid}', '${salon}', 'INST2', ${lines(QTY)})).*;`);
    expect(await paymentState(cid)).toBeNull();
    await issueAs(MANAGER, id(), cid);
    expect(await paymentState(cid)).toBe("unpaid");
    await pay(OWNER, SMALL, salon);
    expect(await paymentState(cid)).toBe("partially_paid");
    await pay(OWNER, PRICE * QTY - SMALL, salon);
    expect(await paymentState(cid)).toBe("paid");
  });

  it("a reversal demotes the state by itself, with nothing written to the order", async () => {
    const salon = await freshCreditSalon();
    const cid = await issuedInstallmentOrder(QTY, salon);
    const a = await pay(OWNER, PRICE * QTY, salon);
    expect(await paymentState(cid)).toBe("paid");
    expect((await reverse(MANAGER, a)).ok).toBe(true);
    expect(await paymentState(cid)).toBe("unpaid");
    expect((await orderState(cid)).status).toBe("invoiced");
  });

  it("the office reads any order; a rep reads an order of a salon it holds; another rep and anonymous do not", async () => {
    const cid = id();
    await one(MANAGER, `select (app.office_create_order('${cid}', '${SALON_CRED}', 'INST2', ${lines(QTY)}, '${fx.repA.id}')).*;`);
    await issueAs(MANAGER, id(), cid);
    expect(await paymentState(cid, OWNER)).toBe("unpaid");
    expect(await paymentState(cid, REP_A)).toBe("unpaid");
    expect(await paymentState(cid, { as: "repB" })).toBeNull();
    expect((await attempt("anon", `select app.order_payment_state(${byCid(cid)})`)).code).toBe(DENIED);
    expect(await paymentState("00000000-0000-0000-0000-000000000000")).toBeNull();
  });
});

describe("the reversal amount rule (doc 13 section 9)", () => {
  it("a manager reverses up to the limit and not above it; the owner reverses any amount; the office payment list says the same", async () => {
    const salon = await freshCreditSalon();
    await issuedInstallmentOrder(20, salon); // Rs 24,000 owed, so both payments can be allocated
    const big = await pay(OWNER, REVERSAL_LIMIT + 100, salon);
    const edge = await pay(OWNER, REVERSAL_LIMIT, salon);
    const asManager = async (payment: string) =>
      (await run(MANAGER, "select may_reverse from app.office_salon_payments($1) where payment_id = $2", [salon, payment]))
        .rows[0].may_reverse;
    expect(await asManager(big)).toBe(false);
    expect(await asManager(edge)).toBe(true);
    const refused = await reverse(MANAGER, big);
    expect([refused.ok, refused.ok ? "" : refused.code]).toEqual([false, DENIED]);
    expect(refused.ok ? "" : refused.message).toContain("is the owner's to make");
    expect((await reverse(MANAGER, edge)).ok).toBe(true);
    expect((await reverse(OWNER, big)).ok).toBe(true);
    expect(await asManager(big)).toBe(false);
  });

  it("a manager still cannot reverse a payment they recorded, even a small one", async () => {
    const salon = await freshCreditSalon();
    await issuedInstallmentOrder(3, salon);
    const own = await pay(MANAGER, SMALL, salon);
    const r = await reverse(MANAGER, own);
    expect([r.ok, r.ok ? "" : r.code]).toEqual([false, DENIED]);
  });

  it("a missing or malformed key fails closed: a manager reverses nothing, the owner still can", async () => {
    const salon = await freshCreditSalon();
    const cid = await issuedInstallmentOrder(3, salon);
    const p = await pay(OWNER, SMALL, salon);
    const key = "approval.payment_reversal.owner_above_paisa";
    const refusedAsManager = (change: string) =>
      attempt("postgres", `${change}${AS_MANAGER}select app.office_reverse_payment('${id()}', '${p}', 'recorded by mistake');`);
    const garbage = await refusedAsManager(`update public.app_config set value = '"not a number"'::jsonb where key = '${key}';`);
    expect([garbage.ok, garbage.ok ? "" : garbage.code]).toEqual([false, DENIED]);
    const missing = await refusedAsManager(`delete from public.app_config where key = '${key}';`);
    expect([missing.ok, missing.ok ? "" : missing.code]).toEqual([false, DENIED]);
    expect((await reverse(OWNER, p)).ok).toBe(true);
    expect(await paymentState(cid)).toBe("unpaid");
  });
});
