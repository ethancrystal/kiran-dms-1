/**
 * Phase 2: Returns, Quarantine Stock & Credit Notes (P2-04: ORD-06, CTL-12)
 * Invariants:
 *  - Goods returns can be full or partial against an invoice/delivery.
 *  - Good condition returns directly restock warehouse inventory (return_in).
 *  - Damaged/expired returns route to quarantine locations (CTL-12) requiring photo evidence.
 *  - Warehouse manager inspection allows restocking from quarantine to warehouse or write-off.
 *  - Credit notes (CRN-YY-NNNNNN) automatically offset open installments of the invoice.
 *  - Direct commercial credit notes can be issued without physical stock returns.
 *  - Role boundaries: Reps/Anonymous are denied (42501); Office requires authenticated role.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { approveSalon, fx, MANAGER, OWNER, REP_A, run, type Who } from "./helpers/db";

const C = { commit: true };
const id = () => randomUUID();
const TAG_LENGTH = 8;
const tag = () => randomUUID().slice(0, TAG_LENGTH);
const one = async (who: Who, sql: string, params: unknown[] = []) => (await run(who, sql, params, C)).rows[0];

const T_A = id(),
  AREA_A = id(),
  SALON_1 = id(),
  SALON_2 = id(),
  SALON_3 = id(),
  WAREHOUSE_ID = id(),
  PRODUCT_GROUP_ID = id(),
  PRODUCT_ID = id(),
  SKU_1 = id(),
  SKU_2 = id();

let INVOICE_1: { orderId: string; invId: string; docNum: string; delId: string };
let INVOICE_2: { orderId: string; invId: string; docNum: string; delId: string };

const createDeliveredInvoice = async (
  salonId: string,
  lines: Array<{ skuId: string; qty: number; unitPricePaisa: number }>,
  plan: "CASH" | "INST2" | "INST4" = "INST2",
) => {
  const [rd, ord, delId, invId] = [id(), id(), id(), id()];
  const day = (
    await one(
      "postgres",
      `select app.karachi_today() - n as d from generate_series(1, 365) n
       where not exists (select 1 from public.rep_day r where r.rep_id = $1 and r.day = app.karachi_today() - n)
       order by n limit 1`,
      [fx.repA.id],
    )
  )?.d as string;

  await one(
    "postgres",
    "insert into public.rep_day (id, rep_id, day, status, check_out_at, closed_by) values ($1, $2, $3::date, 'closed', now(), $2) on conflict do nothing",
    [rd, fx.repA.id, day],
  );

  const subtotalPaisa = lines.reduce((acc, l) => acc + l.qty * l.unitPricePaisa, 0);

  await one(
    "postgres",
    `insert into public.sales_order (id, client_id, salon_id, rep_id, rep_day_id, plan, delivery_mode, status, subtotal_paisa, total_paisa, confirmed_at)
     values ($1, gen_random_uuid(), $2, $3, $4, $5, 'warehouse', 'delivered', $6, $6, now())`,
    [ord, salonId, fx.repA.id, rd, plan, subtotalPaisa],
  );

  await one(
    "postgres",
    `insert into public.delivery (id, client_id, order_id, salon_id, from_location_id, delivered_by, delivered_by_role, status, received_by_name, delivered_at)
     values ($1, gen_random_uuid(), $2, $3, $4, $5, 'manager', 'full', 'Test Receiver', now())`,
    [delId, ord, salonId, WAREHOUSE_ID, fx.manager.id],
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
     values ($1, $2, $3, $4, $5, $6, $7, $8, 0, $8, $9, $9, 0, now())`,
    [invId, docNum, delId, ord, salonId, fx.repA.id, plan, subtotalPaisa, fx.manager.id],
  );

  return { orderId: ord, invId, docNum, delId };
};

beforeAll(async () => {
  // Territory and Area setup
  await one(MANAGER, "select app.office_upsert_territory($1, $2)", [T_A, `[Test] Returns T ${tag()}`]);
  await one(MANAGER, "select app.office_upsert_area($1, $2, '[Test] Returns Area A')", [AREA_A, T_A]);
  await one(MANAGER, "select app.office_assign_territory($1, $2)", [fx.repA.id, T_A]);

  // Warehouse location setup
  await one(
    "postgres",
    `insert into public.stock_location (id, kind, name, active, created_by)
     values ($1, 'warehouse', $2, true, $3)`,
    [WAREHOUSE_ID, `[Test] Main Warehouse ${tag()}`, fx.manager.id],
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
    [PRODUCT_ID, PRODUCT_GROUP_ID, `[Test] Shampoo ${tag()}`, fx.manager.id],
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
     values ($1, $2, $3, '1000ml', 'ml', 1000, 350000, $4)`,
    [SKU_2, PRODUCT_ID, `SKU2-${tag().toUpperCase()}`, fx.manager.id],
  );

  // Salons setup
  await one(REP_A, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.91, 67.11)", [
    SALON_1,
    `[Test] Returns Salon 1 ${tag()}`,
    AREA_A,
  ]);
  await one(REP_A, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.92, 67.12)", [
    SALON_2,
    `[Test] Returns Salon 2 ${tag()}`,
    AREA_A,
  ]);
  await one(REP_A, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.93, 67.13)", [
    SALON_3,
    `[Test] Direct Credit Salon ${tag()}`,
    AREA_A,
  ]);

  await approveSalon(SALON_1);
  await approveSalon(SALON_2);
  await approveSalon(SALON_3);

  // Set initial credit limits
  await one(OWNER, `select app.owner_set_credit($1, 'INST2', 10000000, 'Initial test limit')`, [SALON_1]);
  await one(OWNER, `select app.owner_set_credit($1, 'INST2', 10000000, 'Initial test limit')`, [SALON_2]);
  await one(OWNER, `select app.owner_set_credit($1, 'INST2', 10000000, 'Initial test limit')`, [SALON_3]);

  // Seed invoices
  // Invoice 1: 5 units of SKU 1 @ Rs 2000 (total Rs 10,000 / 1,000,000 paisa) on INST2
  INVOICE_1 = await createDeliveredInvoice(SALON_1, [{ skuId: SKU_1, qty: 5, unitPricePaisa: 200000 }], "INST2");

  // Invoice 2: 4 units of SKU 2 @ Rs 3500 (total Rs 14,000 / 1,400,000 paisa) on INST2
  INVOICE_2 = await createDeliveredInvoice(SALON_2, [{ skuId: SKU_2, qty: 4, unitPricePaisa: 350000 }], "INST2");
});

afterAll(async () => {
  await one(MANAGER, "select app.office_end_territory($1, $2, 'returns tests finished')", [fx.repA.id, T_A]);
});

describe("Phase 2: Returns, Quarantine Stock & Credit Notes (ORD-06, CTL-12)", () => {
  it("TC-01: Full return with good condition restocks warehouse and cancels open installments via Credit Note", async () => {
    // Check initial installments and balance for SALON_1
    const initialBal = await one(MANAGER, "select * from app.salon_balance($1)", [SALON_1]);
    expect(Number(initialBal.remaining_paisa || initialBal.balance_paisa)).toBe(1000000);

    const clientReturnId = id();
    const returnRes = await one(
      MANAGER,
      `select app.office_record_return($1, $2, $3, $4, 'overstock_return', 'Salon overordered', null, $5::jsonb) as res`,
      [
        clientReturnId,
        SALON_1,
        INVOICE_1.invId,
        WAREHOUSE_ID,
        JSON.stringify([{ sku_id: SKU_1, qty: 5, condition: "good_condition", notes: "Unopened sealed boxes" }]),
      ],
    );

    const res = returnRes.res;
    expect(res.status).toBe("recorded");
    expect(res.return_number).toMatch(/^RET-\d{2}-\d{6}$/);
    expect(res.credit_note_number).toMatch(/^CRN-\d{2}-\d{6}$/);
    expect(res.total_credit_paisa).toBe(1000000);

    // Verify stock movement into warehouse
    const movement = await one("postgres", "select * from public.stock_movement where source_id = $1 and kind = 'return_in'", [
      res.return_id,
    ]);
    expect(movement).toBeDefined();
    expect(movement.to_location_id).toBe(WAREHOUSE_ID);
    expect(movement.qty).toBe(5);

    // Verify remaining balance for SALON_1 is now 0 paisa
    const finalBal = await one(MANAGER, "select * from app.salon_balance($1)", [SALON_1]);
    expect(Number(finalBal.remaining_paisa || finalBal.balance_paisa)).toBe(0);

    // Verify installments are marked 'paid'
    const insts = (await run(MANAGER, "select * from app.salon_installments($1)", [SALON_1])).rows;
    expect(insts.length).toBe(0); // All remaining_paisa are 0
  });

  it("TC-02: Partial return with good condition proportionally offsets installments", async () => {
    // Seed new invoice for SALON_1: 4 units SKU 1 @ Rs 2000 = Rs 8000 (800,000 paisa)
    const inv = await createDeliveredInvoice(SALON_1, [{ skuId: SKU_1, qty: 4, unitPricePaisa: 200000 }], "INST2");

    // Return 2 units (Rs 4000 / 400,000 paisa)
    const returnRes = await one(
      MANAGER,
      `select app.office_record_return($1, $2, $3, $4, 'wrong_item_sent', 'Partial return of 2 units', null, $5::jsonb) as res`,
      [
        id(),
        SALON_1,
        inv.invId,
        WAREHOUSE_ID,
        JSON.stringify([{ sku_id: SKU_1, qty: 2, condition: "good_condition", notes: "Surplus" }]),
      ],
    );

    expect(returnRes.res.total_credit_paisa).toBe(400000);

    // Verify remaining balance is exactly 400,000 paisa
    const bal = await one(MANAGER, "select * from app.salon_balance($1)", [SALON_1]);
    expect(Number(bal.remaining_paisa || bal.balance_paisa)).toBe(400000);
  });

  it("TC-03: Damaged return requires photo evidence and routes stock to Quarantine (CTL-12)", async () => {
    // Attempting damaged return without photo evidence MUST fail (CTL-12)
    const failPromise = one(
      MANAGER,
      `select app.office_record_return($1, $2, $3, $4, 'damaged_on_delivery', 'Cracked bottle', null, $5::jsonb) as res`,
      [
        id(),
        SALON_2,
        INVOICE_2.invId,
        WAREHOUSE_ID,
        JSON.stringify([{ sku_id: SKU_2, qty: 1, condition: "damaged", notes: "Leaking bottle" }]),
      ],
    );

    await expect(failPromise).rejects.toThrow();

    // Now record with photo evidence URL
    const clientReturnId = id();
    const returnRes = await one(
      MANAGER,
      `select app.office_record_return($1, $2, $3, $4, 'damaged_on_delivery', 'Cracked bottle', 'https://kiran-storage.internal/returns/img123.jpg', $5::jsonb) as res`,
      [
        clientReturnId,
        SALON_2,
        INVOICE_2.invId,
        WAREHOUSE_ID,
        JSON.stringify([{ sku_id: SKU_2, qty: 2, condition: "damaged", notes: "Damaged in transit" }]),
      ],
    );

    const res = returnRes.res;
    expect(res.status).toBe("recorded");
    expect(res.total_credit_paisa).toBe(700000); // 2 units * 350,000

    // Verify return line is marked 'quarantined'
    const returnLine = await one("postgres", "select * from public.stock_return_line where return_id = $1", [res.return_id]);
    expect(returnLine.condition).toBe("damaged");
    expect(returnLine.resolution).toBe("quarantined");

    // Verify stock movement was to the quarantine location, NOT sellable warehouse
    const movement = await one("postgres", "select * from public.stock_movement where id = $1", [returnLine.movement_id]);
    expect(movement.to_location_id).not.toBe(WAREHOUSE_ID);

    const targetLoc = await one("postgres", "select * from public.stock_location where id = $1", [movement.to_location_id]);
    expect(targetLoc.kind).toBe("quarantine");
  });

  it("TC-04: Warehouse manager inspects quarantine return and accepts restock (CTL-12)", async () => {
    // Find quarantined return line from SALON_2 return
    const qLine = await one(
      "postgres",
      `select srl.*, sr.warehouse_id from public.stock_return_line srl
       join public.stock_return sr on sr.id = srl.return_id
       where srl.resolution = 'quarantined' limit 1`,
    );
    expect(qLine).toBeDefined();

    const inspectRes = await one(
      MANAGER,
      `select app.office_inspect_quarantine_return($1, 'accept_restock', 'Bottle repackaged and verified intact') as res`,
      [qLine.id],
    );

    expect(inspectRes.res.resolution).toBe("restocked_warehouse");

    // Verify transfer movement from quarantine location to sellable warehouse
    const transferMov = await one("postgres", "select * from public.stock_movement where id = $1", [inspectRes.res.movement_id]);
    expect(transferMov.kind).toBe("transfer");
    expect(transferMov.to_location_id).toBe(qLine.warehouse_id);
  });

  it("TC-05: Warehouse manager inspects quarantine return and writes off damaged goods", async () => {
    // Create new damaged return of 1 unit
    const returnRes = await one(
      MANAGER,
      `select app.office_record_return($1, $2, $3, $4, 'quality_defect', 'Expired batch', 'https://img.internal/exp.jpg', $5::jsonb) as res`,
      [
        id(),
        SALON_2,
        INVOICE_2.invId,
        WAREHOUSE_ID,
        JSON.stringify([{ sku_id: SKU_2, qty: 1, condition: "expired", notes: "Expired" }]),
      ],
    );

    const qLine = await one("postgres", "select * from public.stock_return_line where return_id = $1", [returnRes.res.return_id]);

    const inspectRes = await one(
      MANAGER,
      `select app.office_inspect_quarantine_return($1, 'write_off', 'Destroyed as hazardous') as res`,
      [qLine.id],
    );

    expect(inspectRes.res.resolution).toBe("written_off");

    const writeOffMov = await one("postgres", "select * from public.stock_movement where id = $1", [inspectRes.res.movement_id]);
    expect(writeOffMov.kind).toBe("write_off");
    expect(writeOffMov.to_location_id).toBeNull();
  });

  it("TC-06: Direct commercial Credit Note adjusts invoice balance without stock movement", async () => {
    const inv = await createDeliveredInvoice(SALON_3, [{ skuId: SKU_1, qty: 3, unitPricePaisa: 200000 }], "INST2");

    const crnRes = await one(
      MANAGER,
      `select app.office_issue_direct_credit_note($1, $2, $3, 200000, 'Goodwill rebate for late delivery') as res`,
      [id(), SALON_3, inv.invId],
    );

    expect(crnRes.res.status).toBe("issued");
    expect(crnRes.res.credit_note_number).toMatch(/^CRN-\d{2}-\d{6}$/);
    expect(crnRes.res.amount_paisa).toBe(200000);

    // Verify SALON_3 balance is reduced from 600,000 to 400,000
    const bal = await one(MANAGER, "select * from app.salon_balance($1)", [SALON_3]);
    expect(Number(bal.remaining_paisa || bal.balance_paisa)).toBe(400000);
  });

  it("TC-07: Over-return validation prevents returning more quantity than delivered", async () => {
    const inv = await createDeliveredInvoice(SALON_3, [{ skuId: SKU_1, qty: 2, unitPricePaisa: 200000 }], "CASH");

    // Try to return 5 units when only 2 were delivered
    const overReturnPromise = one(
      MANAGER,
      `select app.office_record_return($1, $2, $3, $4, 'overstock_return', 'Too many', null, $5::jsonb) as res`,
      [id(), SALON_3, inv.invId, WAREHOUSE_ID, JSON.stringify([{ sku_id: SKU_1, qty: 5, condition: "good_condition" }])],
    );

    await expect(overReturnPromise).rejects.toThrow();
  });

  it("TC-08: Document view and listing reads return clean formatted records", async () => {
    const returns = (await run(MANAGER, "select * from app.office_list_returns($1)", [SALON_1])).rows;
    expect(returns.length).toBeGreaterThan(0);
    expect(returns[0].return_number).toMatch(/^RET-/);
    expect(returns[0].salon_name).toBeDefined();

    const crns = (await run(MANAGER, "select * from app.office_list_credit_notes($1)", [SALON_1])).rows;
    expect(crns.length).toBeGreaterThan(0);
    expect(crns[0].credit_note_number).toMatch(/^CRN-/);

    // Test printable document generator
    const doc = (await one(MANAGER, "select app.credit_note_document($1) as doc", [crns[0].credit_note_id])).doc;
    expect(doc.number).toBe(crns[0].credit_note_number);
    expect(doc.amount_paisa).toBeDefined();
    expect(doc.salon.name).toBeDefined();
  });

  it("TC-09: Unauthorized callers and Reps are denied (42501)", async () => {
    const repPromise = one(REP_A, `select app.office_issue_direct_credit_note($1, $2, null, 100000, 'Test')`, [id(), SALON_3]);
    await expect(repPromise).rejects.toThrow();
  });
});
