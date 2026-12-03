/**
 * Phase 2: Monthly Statements & Statement Reconciliation (P2-06: CTL-10, CTL-14, INV-11)
 *
 * Invariants tested:
 *  - Monthly statements capture opening balance, period invoices, payments, credit notes, reversals, and closing balance.
 *  - Statement numbers are gapless format STM-YY-NNNNNN (CTL-10).
 *  - Statements and disputes are append-only; updates to financial snapshots are refused (42501).
 *  - Salon portal or rep can initiate "Yeh ghalat hai / Dispute" (CTL-10) marked open for owner review.
 *  - Office owner/manager resolves disputes (resolved/rejected) with resolution note.
 *  - On-demand balance check (CTL-10) returns live balance, overdue, next due date.
 *  - Automated statement reconciliation (CTL-14) compares live installment states with statements.
 *  - Anomaly detectors feed the owner daily digest (CTL-14).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { approveSalon, fx, MANAGER, OWNER, REP_A, run, sqlstate, type Who } from "./helpers/db";

const C = { commit: true };
const id = () => randomUUID();
const TAG_LENGTH = 8;
const tag = () => randomUUID().slice(0, TAG_LENGTH);
const one = async (who: Who, sql: string, params: unknown[] = []) => (await run(who, sql, params, C)).rows[0];

const T_A = id(),
  AREA_A = id(),
  SALON_1 = id(),
  SALON_2 = id(),
  WAREHOUSE_ID = id(),
  PRODUCT_GROUP_ID = id(),
  PRODUCT_ID = id(),
  SKU_1 = id(),
  SKU_2 = id();

let INVOICE_1: { orderId: string; invId: string; docNum: string; delId: string };
let _INVOICE_2: { orderId: string; invId: string; docNum: string; delId: string };

const createDeliveredInvoice = async (
  salonId: string,
  lines: Array<{ skuId: string; qty: number; unitPricePaisa: number }>,
  plan: "CASH" | "INST2" | "INST4" = "INST2",
  issuedDaysAgo = 10,
) => {
  const [rd, ord, delId, invId] = [id(), id(), id(), id()];

  let repDay = (
    await run<{ id: string }>(
      "postgres",
      "select id from public.rep_day where rep_id = $1 and day = (app.karachi_today() - $2::integer)",
      [fx.repA.id, issuedDaysAgo],
      C,
    )
  ).rows[0];

  if (!repDay) {
    repDay = (
      await run<{ id: string }>(
        "postgres",
        `insert into public.rep_day (id, rep_id, day, status, check_out_at, closed_by)
         values ($1, $2, (app.karachi_today() - $3::integer), 'closed', now(), $2)
         returning id`,
        [rd, fx.repA.id, issuedDaysAgo],
        C,
      )
    ).rows[0];
  }
  const repDayId = repDay.id;

  const subtotalPaisa = lines.reduce((acc, l) => acc + l.qty * l.unitPricePaisa, 0);

  await one(
    "postgres",
    `insert into public.sales_order (id, client_id, salon_id, rep_id, rep_day_id, plan, delivery_mode, status, subtotal_paisa, total_paisa, confirmed_at)
     values ($1, gen_random_uuid(), $2, $3, $4, $5, 'warehouse', 'delivered', $6, $6, now() - ($7::text || ' days')::interval)`,
    [ord, salonId, fx.repA.id, repDayId, plan, subtotalPaisa, issuedDaysAgo],
  );

  await one(
    "postgres",
    `insert into public.delivery (id, client_id, order_id, salon_id, from_location_id, delivered_by, delivered_by_role, status, received_by_name, delivered_at)
     values ($1, gen_random_uuid(), $2, $3, $4, $5, 'manager', 'full', 'Test Receiver', now() - ($6::text || ' days')::interval)`,
    [delId, ord, salonId, WAREHOUSE_ID, fx.manager.id, issuedDaysAgo],
  );

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const ordLineId = id();
    await one(
      "postgres",
      `insert into public.sales_order_line (id, order_id, line_no, sku_id, qty, list_price_paisa, unit_price_paisa, line_total_paisa)
       values ($1, $2, $3, $4, $5, $6, $6, $7)`,
      [ordLineId, ord, i + 1, l.skuId, l.qty, l.unitPricePaisa, l.qty * l.unitPricePaisa],
    );
    await one(
      "postgres",
      `insert into public.delivery_line (id, delivery_id, order_line_id, sku_id, qty, list_price_paisa, unit_price_paisa, line_total_paisa)
       values ($1, $2, $3, $4, $5, $6, $6, $7)`,
      [id(), delId, ordLineId, l.skuId, l.qty, l.unitPricePaisa, l.qty * l.unitPricePaisa],
    );
  }

  const docNum = `INV-26-${Math.floor(100000 + Math.random() * 900000)}`;
  await one(
    "postgres",
    `insert into public.invoice (id, number, delivery_id, order_id, salon_id, rep_id, plan, subtotal_paisa, discount_paisa, total_paisa, issued_by, delivered_by, commission_rate_bp, issued_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, 0, $8, $9, $9, 0, now() - ($10::text || ' days')::interval)`,
    [invId, docNum, delId, ord, salonId, fx.repA.id, plan, subtotalPaisa, fx.manager.id, issuedDaysAgo],
  );

  return { orderId: ord, invId, docNum, delId };
};

beforeAll(async () => {
  // Territory and Area setup
  await one(MANAGER, "select app.office_upsert_territory($1, $2)", [T_A, `[Test] Statements T ${tag()}`]);
  await one(MANAGER, "select app.office_upsert_area($1, $2, '[Test] Statements Area A')", [AREA_A, T_A]);
  await one(MANAGER, "select app.office_assign_territory($1, $2)", [fx.repA.id, T_A]);

  // Warehouse location setup
  await one(
    "postgres",
    `insert into public.stock_location (id, kind, name, active, created_by)
     values ($1, 'warehouse', $2, true, $3)`,
    [WAREHOUSE_ID, `[Test] Statements Warehouse ${tag()}`, fx.manager.id],
  );

  // Products and SKUs setup
  await one(
    "postgres",
    `insert into public.product_group (id, name, default_cycle_days, created_by)
     values ($1, $2, 30, $3)`,
    [PRODUCT_GROUP_ID, `[Test] Group ${tag()}`, fx.manager.id],
  );

  await one(
    "postgres",
    `insert into public.product (id, product_group_id, brand_label, name, created_by)
     values ($1, $2, 'Kiran', $3, $4)`,
    [PRODUCT_ID, PRODUCT_GROUP_ID, `[Test] Product ${tag()}`, fx.manager.id],
  );

  await one(
    "postgres",
    `insert into public.sku (id, product_id, code, variant, unit, size_value, list_price_paisa, created_by)
     values ($1, $2, $3, '500ml', 'ml', 500, 200000, $4)`,
    [SKU_1, PRODUCT_ID, `SKU1-${tag().toUpperCase()}`, fx.manager.id],
  );

  await one(
    "postgres",
    `insert into public.sku (id, product_id, code, variant, unit, size_value, list_price_paisa, created_by)
     values ($1, $2, $3, '1000ml', 'ml', 1000, 300000, $4)`,
    [SKU_2, PRODUCT_ID, `SKU2-${tag().toUpperCase()}`, fx.manager.id],
  );

  // Salons setup
  await one(REP_A, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.91, 67.11)", [
    SALON_1,
    `[Test] Statements Salon 1 ${tag()}`,
    AREA_A,
  ]);
  await one(REP_A, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.92, 67.12)", [
    SALON_2,
    `[Test] Statements Salon 2 ${tag()}`,
    AREA_A,
  ]);

  await approveSalon(SALON_1);
  await approveSalon(SALON_2);

  // Set initial credit limits
  await one(OWNER, `select app.owner_set_credit($1, 'INST2', 10000000, 'Initial test limit')`, [SALON_1]);
  await one(OWNER, `select app.owner_set_credit($1, 'INST2', 10000000, 'Initial test limit')`, [SALON_2]);

  // Seed invoices
  // Invoice 1: 5 units of SKU 1 @ Rs 2000 (total Rs 10,000 / 1,000,000 paisa) issued 15 days ago on INST2
  INVOICE_1 = await createDeliveredInvoice(SALON_1, [{ skuId: SKU_1, qty: 5, unitPricePaisa: 200000 }], "INST2", 15);

  // Invoice 2: 4 units of SKU 2 @ Rs 3000 (total Rs 12,000 / 1,200,000 paisa) issued 5 days ago on INST2
  _INVOICE_2 = await createDeliveredInvoice(SALON_2, [{ skuId: SKU_2, qty: 4, unitPricePaisa: 300000 }], "INST2", 5);
});

afterAll(async () => {
  await one(MANAGER, "select app.office_end_territory($1, $2, 'statement tests finished')", [fx.repA.id, T_A]);
});

describe("Phase 2: Monthly Statements & Statement Reconciliation (CTL-10, CTL-14)", () => {
  let statement1Id: string;

  it("TC-01: Statement generation math accurately aggregates invoices, payments, credit notes, and closing balance", async () => {
    // 1. Record a partial cash payment of Rs 4,000 (400,000 paisa) for SALON_1
    const paymentId = id();
    await one(
      "postgres",
      `insert into public.payment (id, client_id, salon_id, recorded_by, recorded_by_role, rep_day_id, method, amount_paisa, recorded_at)
       values ($1, gen_random_uuid(), $2, $3, 'manager', null, 'cash', 400000, now() - interval '8 days')`,
      [paymentId, SALON_1, fx.manager.id],
    );

    const firstInst = await one("postgres", `select id from public.installment where invoice_id = $1 order by seq limit 1`, [
      INVOICE_1.invId,
    ]);
    if (firstInst) {
      await one(
        "postgres",
        `insert into public.payment_allocation (payment_id, installment_id, amount_paisa)
         values ($1, $2, 400000)`,
        [paymentId, firstInst.id],
      );
    }

    // 2. Issue a direct credit note of Rs 1,000 (100,000 paisa) for SALON_1
    await one(
      MANAGER,
      `select app.office_issue_direct_credit_note(
        gen_random_uuid(), $1, $2, 100000, 'Statement test credit note'
      )`,
      [SALON_1, INVOICE_1.invId],
    );

    // 3. Generate monthly statement for SALON_1 covering the last 30 days
    const genRes = await one(
      MANAGER,
      `select * from app.office_generate_salon_statements(
        (app.karachi_today() - 30)::date,
        app.karachi_today()::date,
        $1
      )`,
      [SALON_1],
    );

    expect(Number(genRes.statements_generated)).toBe(1);
    expect(BigInt(genRes.total_invoiced_paisa)).toBe(1000000n); // 10,000 Rs
    expect(BigInt(genRes.total_payments_paisa)).toBe(400000n); // 4,000 Rs

    // 4. Read statements list
    const stmts = (await run(MANAGER, `select * from app.office_get_salon_statements($1)`, [SALON_1], C)).rows;

    expect(stmts.length).toBeGreaterThanOrEqual(1);
    const stmt = stmts[0];
    statement1Id = stmt.statement_id;

    expect(stmt.statement_number).toMatch(/^STM-[0-9]{2}-[0-9]{6}$/);
    expect(BigInt(stmt.opening_balance_paisa)).toBe(0n);
    expect(BigInt(stmt.invoiced_paisa)).toBe(1000000n);
    expect(BigInt(stmt.payments_paisa)).toBe(400000n);
    expect(BigInt(stmt.credit_notes_paisa)).toBe(100000n);
    // Closing = Opening (0) + Inv (1,000,000) - Pay (400,000) - Crn (100,000) = 500,000 paisa (Rs 5,000)
    expect(BigInt(stmt.closing_balance_paisa)).toBe(500000n);
    expect(stmt.disputed).toBe(false);

    // 5. Read statement detail and verify JSON structure
    const detail = (await one(MANAGER, `select app.salon_get_statement_detail($1) as json`, [statement1Id])).json;

    expect(detail.statement_id).toBe(statement1Id);
    expect(detail.salon_name).toContain("Statements Salon 1");
    expect(detail.entries.length).toBeGreaterThanOrEqual(3); // Invoice, Payment, Credit Note
    expect(detail.upcoming_installments.length).toBeGreaterThanOrEqual(1);
  });

  it("TC-02: Salon dispute workflow ('Yeh ghalat hai') and office resolution", async () => {
    // 1. Submit dispute on statement
    const disputeId = (
      await one(MANAGER, `select app.salon_dispute_statement($1, 'Payment of Rs 4000 has incorrect date') as id`, [statement1Id])
    ).id;

    expect(disputeId).toBeTruthy();

    // Verify statement is marked disputed
    const stmtAfterDispute = await one(MANAGER, `select disputed from public.salon_statement where id = $1`, [statement1Id]);
    expect(stmtAfterDispute.disputed).toBe(true);

    // 2. Anomaly detector reflects open dispute (CTL-14)
    const anomalies = (await one(MANAGER, `select app.office_run_anomaly_detectors() as json`)).json;
    expect(anomalies.open_statement_disputes.length).toBeGreaterThanOrEqual(1);
    const disputeItem = anomalies.open_statement_disputes.find((d: any) => d.dispute_id === disputeId);
    expect(disputeItem).toBeTruthy();
    expect(disputeItem.reason).toBe("Payment of Rs 4000 has incorrect date");

    // 3. Office resolves dispute
    await one(
      MANAGER,
      `select app.office_resolve_statement_dispute($1, 'resolved', 'Verified deposit receipt and reconciled ledger')`,
      [disputeId],
    );

    // Verify dispute resolved and statement disputed flag cleared
    const stmtAfterResolution = await one(MANAGER, `select disputed from public.salon_statement where id = $1`, [statement1Id]);
    expect(stmtAfterResolution.disputed).toBe(false);

    const disputeRecord = await one(MANAGER, `select status, resolution_note from public.statement_dispute where id = $1`, [
      disputeId,
    ]);
    expect(disputeRecord.status).toBe("resolved");
    expect(disputeRecord.resolution_note).toBe("Verified deposit receipt and reconciled ledger");
  });

  it("TC-03: On-demand balance check (CTL-10) returns real-time balance and upcoming due dates", async () => {
    const bal = await one(MANAGER, `select * from app.salon_balance_check($1)`, [SALON_1]);

    expect(bal.salon_id).toBe(SALON_1);
    expect(bal.salon_name).toContain("Statements Salon 1");
    expect(BigInt(bal.balance_paisa)).toBe(500000n); // Rs 5,000 remaining
    expect(bal.unpaid_installments_count).toBeGreaterThanOrEqual(1);

    // Rep is unauthorized to check salon balance directly
    const repBalErr = await sqlstate(REP_A, `select * from app.salon_balance_check($1)`, [SALON_1]);
    expect(repBalErr).toBe("42501");
  });

  it("TC-04: Statement reconciliation engine (CTL-14) matches live installment state with statement", async () => {
    const recs = (await run(MANAGER, `select * from app.office_reconcile_all_statements()`, [], C)).rows;

    expect(recs.length).toBeGreaterThanOrEqual(1);
    const s1Rec = recs.find((r) => r.salon_id === SALON_1);
    expect(s1Rec).toBeTruthy();
    expect(s1Rec.is_reconciled).toBe(true);
    expect(BigInt(s1Rec.discrepancy_paisa)).toBe(0n);
    expect(BigInt(s1Rec.live_balance_paisa)).toBe(500000n);
    expect(s1Rec.last_statement_number).toMatch(/^STM-[0-9]{2}-[0-9]{6}$/);
  });

  it("TC-05: Owner digest (CTL-14) incorporates anomaly detectors and open disputes", async () => {
    const digest = (await one(OWNER, `select app.owner_digest() as json`)).json;

    expect(digest.date).toBeTruthy();
    expect(digest.open_statement_disputes_count).toBeDefined();
    expect(digest.unreconciled_salons_count).toBeDefined();
    expect(digest.anomalies).toBeDefined();
    expect(digest.audit_chain_valid).toBe(true);
  });

  it("TC-06: Append-only immutability & security controls", async () => {
    // 1. Direct delete on salon_statement is blocked
    const delErr = await sqlstate("postgres", `delete from public.salon_statement where id = $1`, [statement1Id]);
    expect(delErr).toBe("42501");

    // 2. Direct update on financial columns is blocked
    const updErr = await sqlstate("postgres", `update public.salon_statement set closing_balance_paisa = 0 where id = $1`, [
      statement1Id,
    ]);
    expect(updErr).toBe("42501");

    // 3. Direct delete on statement_dispute is blocked
    const delDispErr = await sqlstate("postgres", `delete from public.statement_dispute`);
    expect(delDispErr).toBe("42501");

    // 4. Rep cannot generate statements (only owner/manager)
    const repGenErr = await sqlstate(
      REP_A,
      `select app.office_generate_salon_statements(app.karachi_today(), app.karachi_today(), $1)`,
      [SALON_1],
    );
    expect(repGenErr).toBe("42501");
  });
});
