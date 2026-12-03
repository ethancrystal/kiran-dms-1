/**
 * Slice P2-07: Rep Scorecards, Commission Statements, Onboarding Milestones & Accountant Pack
 * (FLD-02, FLD-03, FLD-04, FLD-05, RPT-03, RPT-05)
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { fx, MANAGER, OWNER, REP_A, REP_B, run, sqlstate, type Who } from "./helpers/db";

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

beforeAll(async () => {
  // Territory and Area setup
  await one(MANAGER, "select app.office_upsert_territory($1, $2)", [T_A, `[Test] Scorecard T ${tag()}`]);
  await one(MANAGER, "select app.office_upsert_area($1, $2, '[Test] Scorecard Area A')", [AREA_A, T_A]);

  // Product Group & SKU setup
  await one(
    "postgres",
    `insert into public.product_group (id, name, default_cycle_days, active, created_by)
     values ($1, $2, 14, true, $3)
     on conflict do nothing`,
    [PRODUCT_GROUP_ID, `[Test] Group ${tag()}`, fx.owner.id],
  );

  await one(
    "postgres",
    `insert into public.product (id, product_group_id, brand_label, name, active, created_by)
     values ($1, $2, 'Kiran Test Brand', $3, true, $4)
     on conflict do nothing`,
    [PRODUCT_ID, PRODUCT_GROUP_ID, `[Test] Product ${tag()}`, fx.owner.id],
  );

  await one(
    "postgres",
    `insert into public.sku (id, product_id, code, variant, unit, size_value, list_price_paisa, active, created_by)
     values ($1, $2, $3, '500ml', 'ml', 500, 150000, true, $6),
            ($4, $2, $5, '1000ml', 'ml', 1000, 280000, true, $6)
     on conflict do nothing`,
    [SKU_1, PRODUCT_ID, `SKU-SC1-${tag().toUpperCase()}`, SKU_2, `SKU-SC2-${tag().toUpperCase()}`, fx.owner.id],
  );

  // Warehouse setup
  await one(
    "postgres",
    `insert into public.stock_location (id, kind, name, created_by)
     values ($1, 'warehouse', $2, $3)
     on conflict do nothing`,
    [WAREHOUSE_ID, `[Test] Main Warehouse ${tag()}`, fx.owner.id],
  );

  // Stock inventory receipt
  await one(
    "postgres",
    `insert into public.stock_movement (id, client_id, sku_id, qty, to_location_id, kind, actor_id)
     values (gen_random_uuid(), gen_random_uuid(), $1, 100, $2, 'receipt', $3),
            (gen_random_uuid(), gen_random_uuid(), $4, 50, $2, 'receipt', $3)`,
    [SKU_1, WAREHOUSE_ID, fx.owner.id, SKU_2],
  );

  // Salons setup
  await one(
    "postgres",
    `insert into public.salon (id, name, type, area_id, address, lat, lng, stage, verification_status, source, created_by)
     values ($1, $2, 'ladies_parlor', $3, 'Test St 1, Karachi', 24.8607, 67.0011, 'prospect', 'verified', 'manual', $6),
            ($4, $5, 'bridal_studio', $3, 'Test St 2, Karachi', 24.8610, 67.0020, 'prospect', 'verified', 'manual', $6)
     on conflict do nothing`,
    [SALON_1, `[Test] Scorecard Salon 1 ${tag()}`, AREA_A, SALON_2, `[Test] Scorecard Salon 2 ${tag()}`, fx.owner.id],
  );

  // Salon Contact setup for accountant export pack
  await one(
    "postgres",
    `insert into public.salon_contact (salon_id, name, role, phone, is_primary, active, created_by)
     values ($1, 'Owner 1', 'owner', '+923001234567', true, true, $2),
            ($3, 'Owner 2', 'owner', '+923007654321', true, true, $2)
     on conflict do nothing`,
    [SALON_1, fx.owner.id, SALON_2],
  );
});

describe("P2-07: Rep Scorecards, Commission Statements, Onboarding & Reports", () => {
  it("TC-01: FLD-02 - Rep Scorecard calculation and authorization", async () => {
    // A closed day before today. Today's row belongs to visits.test.ts, which runs later
    // and checks rep A in. Reusing or closing today leaves that check-in with a visit
    // already on the day, or with the day already closed.
    let repDay = (
      await run<{ id: string }>(
        "postgres",
        `select id from public.rep_day
         where rep_id = $1 and day < app.karachi_today()
         order by day desc
         limit 1`,
        [fx.repA.id],
        C,
      )
    ).rows[0];

    if (!repDay) {
      repDay = (
        await run<{ id: string }>(
          "postgres",
          `insert into public.rep_day (id, rep_id, day, status, check_out_at, closed_by)
           select $1, $2, d.day, 'closed', now(), $2
           from (
             select (app.karachi_today() - n)::date as day
             from generate_series(1, 365) n
             where not exists (
               select 1 from public.rep_day r
               where r.rep_id = $2 and r.day = app.karachi_today() - n
             )
             order by n
             limit 1
           ) d
           returning id`,
          [id(), fx.repA.id],
          C,
        )
      ).rows[0];
    }
    const rdId = repDay.id;

    const visitId = id();
    await one(
      "postgres",
      `insert into public.visit (id, client_id, rep_day_id, rep_id, salon_id, outcome, arrived_at, lat, lng, notes)
       values ($1, gen_random_uuid(), $2, $3, $4, 'order', now(), 24.8607, 67.0011, 'Great meeting')`,
      [visitId, rdId, fx.repA.id, SALON_1],
    );

    // 2. Sales order and invoice
    const ordId = id(),
      delId = id(),
      invId = id();
    await one(
      "postgres",
      `insert into public.sales_order (id, client_id, salon_id, rep_id, rep_day_id, plan, delivery_mode, status, subtotal_paisa, total_paisa, confirmed_at)
       values ($1, gen_random_uuid(), $2, $3, $4, 'CASH', 'warehouse', 'delivered', 300000, 300000, now())`,
      [ordId, SALON_1, fx.repA.id, rdId],
    );

    await one(
      "postgres",
      `insert into public.delivery (id, client_id, order_id, salon_id, from_location_id, delivered_by, delivered_by_role, status, received_by_name, delivered_at)
       values ($1, gen_random_uuid(), $2, $3, $4, $5, 'manager', 'full', 'Receiver', now())`,
      [delId, ordId, SALON_1, WAREHOUSE_ID, fx.manager.id],
    );

    const invDoc = `INV-26-${Math.floor(100000 + Math.random() * 900000)}`;
    await one(
      "postgres",
      `insert into public.invoice (id, number, delivery_id, order_id, salon_id, rep_id, plan, subtotal_paisa, discount_paisa, total_paisa, issued_by, delivered_by, issued_at, commission_rate_bp)
       values ($1, $2, $3, $4, $5, $6, 'CASH', 300000, 0, 300000, $7, $7, now(), 500)`,
      [invId, invDoc, delId, ordId, SALON_1, fx.repA.id, fx.manager.id],
    );

    // 3. Payment collection
    await one(
      "postgres",
      `insert into public.payment (client_id, salon_id, recorded_by, recorded_by_role, rep_day_id, visit_id, method, amount_paisa, lat, lng)
       values (gen_random_uuid(), $1, $2, 'rep', $3, $4, 'cash', 150000, 24.8607, 67.0011)`,
      [SALON_1, fx.repA.id, rdId, visitId],
    );

    // Office reads scorecard for Rep A
    const sc = await one(MANAGER, "select app.office_rep_scorecard($1, 'monthly') as res", [fx.repA.id]);
    expect(sc.res).toBeDefined();
    expect(sc.res.rep_id).toBe(fx.repA.id);
    expect(sc.res.visits_count).toBeGreaterThanOrEqual(1);
    expect(sc.res.orders_count).toBeGreaterThanOrEqual(1);
    expect(sc.res.delivered_orders_count).toBeGreaterThanOrEqual(1);
    expect(sc.res.strike_rate_pct).toBeGreaterThan(0);

    // Rep A can read their own scorecard
    const mySc = await one(REP_A, "select app.office_rep_scorecard($1, 'monthly') as res", [fx.repA.id]);
    expect(mySc.res.rep_id).toBe(fx.repA.id);

    // Rep B cannot read Rep A's scorecard
    const err = await sqlstate(REP_B, "select app.office_rep_scorecard($1, 'monthly')", [fx.repA.id]);
    expect(err).toBe("42501");
  });

  it("TC-02: FLD-03 - Generate Commission Statements with CMS-YY-NNNNNN", async () => {
    const curMonth = `${new Date().toISOString().slice(0, 7)}-01`;
    const genRes = await one(OWNER, "select app.office_generate_commission_statements($1::date, 500000) as res", [curMonth]);
    expect(genRes.res.period_month).toBe(curMonth);

    // Fetch generated statements via office RPC
    const rows = (await run(MANAGER, "select * from app.office_get_commission_statements($1::date)", [curMonth])).rows;
    expect(rows.length).toBeGreaterThan(0);
    const stmt = rows.find((r: Record<string, unknown>) => r.rep_id === fx.repA.id) as Record<string, unknown>;
    expect(stmt).toBeDefined();
    expect(String(stmt.statement_no)).toMatch(/^CMS-\d{2}-\d{6}$/);
    expect(Number(stmt.total_earned_paisa)).toBeGreaterThanOrEqual(0);
    expect(Number(stmt.net_payable_paisa)).toBeGreaterThanOrEqual(0);
  });

  it("TC-03: FLD-03 - Rep reads own commission statements", async () => {
    const myStmts = (await run(REP_A, "select * from app.rep_my_commission_statements()")).rows;
    expect(myStmts.length).toBeGreaterThan(0);
    for (const s of myStmts) {
      expect(s.statement_no).toMatch(/^CMS-\d{2}-\d{6}$/);
    }
  });

  it("TC-04: FLD-04 - In-App Onboarding Milestone Checklist", async () => {
    // Record milestone by office
    const mRes = await one(
      MANAGER,
      "select app.record_rep_onboarding_milestone($1, 'profile_completed', 'CNIC verified and guarantor signed') as res",
      [fx.repA.id],
    );
    expect(mRes.res.milestone_code).toBe("profile_completed");
    expect(mRes.res.evidence_summary).toContain("CNIC verified");

    await one(
      MANAGER,
      "select app.record_rep_onboarding_milestone($1, 'training_app_workflow', 'Completed 4-hour mock app demo') as res",
      [fx.repA.id],
    );

    // Office views progress
    const prog = (await one(MANAGER, "select app.office_rep_onboarding_progress($1) as res", [fx.repA.id])).res;
    expect(prog.total_milestones).toBe(7);
    expect(prog.completed_milestones).toBeGreaterThanOrEqual(2);
    expect(prog.progress_pct).toBeGreaterThan(0);
    expect(prog.milestones.length).toBe(7);

    // Rep views own onboarding status
    const repProg = (await one(REP_A, "select app.rep_my_onboarding_status() as res")).res;
    expect(repProg.completed_milestones).toBeGreaterThanOrEqual(2);

    // Rep cannot record milestones (office only)
    const err = await sqlstate(REP_A, "select app.record_rep_onboarding_milestone($1, 'probation_passed')", [fx.repA.id]);
    expect(err).toBe("42501");
  });

  it("TC-05: FLD-05 - Live Today Rep Visits tracking", async () => {
    const visits = (await run(MANAGER, "select * from app.office_live_rep_visits_today()")).rows;
    expect(visits.length).toBeGreaterThanOrEqual(1);
    const v = visits.find((item: Record<string, unknown>) => item.rep_id === fx.repA.id) as Record<string, unknown>;
    expect(v).toBeDefined();
    expect(v.salon_name).toBeDefined();
    expect(v.outcome).toBeDefined();
  });

  it("TC-06: RPT-03 - Pipeline Funnel & Stage Movement", async () => {
    const funnel = (await one(MANAGER, "select app.office_pipeline_funnel() as res")).res;
    expect(funnel.total_salons).toBeGreaterThanOrEqual(2);
    expect(funnel.stages.length).toBe(7);
    expect(funnel.conversion_rate_pct).toBeDefined();
  });

  it("TC-07: RPT-05 - Accountant Export Pack", async () => {
    const curDate = new Date().toISOString().slice(0, 10);

    // Sales Register
    const salesPack = (
      await one(MANAGER, "select app.office_accountant_export_pack('sales_register', '2026-01-01', $1::date) as res", [curDate])
    ).res;
    expect(salesPack.export_type).toBe("sales_register");
    expect(Array.isArray(salesPack.records)).toBe(true);

    // Receipts Register
    const receiptsPack = (
      await one(MANAGER, "select app.office_accountant_export_pack('receipts_register', '2026-01-01', $1::date) as res", [
        curDate,
      ])
    ).res;
    expect(receiptsPack.export_type).toBe("receipts_register");
    expect(Array.isArray(receiptsPack.records)).toBe(true);

    // Aged Receivables
    const agedPack = (
      await one(MANAGER, "select app.office_accountant_export_pack('aged_receivables', '2026-01-01', $1::date) as res", [curDate])
    ).res;
    expect(agedPack.export_type).toBe("aged_receivables");
    expect(Array.isArray(agedPack.records)).toBe(true);

    // Inventory Valuation
    const invPack = (
      await one(MANAGER, "select app.office_accountant_export_pack('inventory_valuation', '2026-01-01', $1::date) as res", [
        curDate,
      ])
    ).res;
    expect(invPack.export_type).toBe("inventory_valuation");
    expect(Array.isArray(invPack.records)).toBe(true);

    // Invalid export type rejected
    const err = await sqlstate(MANAGER, "select app.office_accountant_export_pack('invalid_type', '2026-01-01', '2026-12-31')");
    expect(err).toBe("22023");
  });

  it("TC-08: Append-only invariants on statements and milestones", async () => {
    // Attempt to update commission statement directly (MANAGER role -> grant denial 42501)
    const updateErrManager = await sqlstate(
      MANAGER,
      "update public.rep_commission_statement set net_payable_paisa = 0 where rep_id = $1",
      [fx.repA.id],
    );
    expect(updateErrManager).toBe("42501");

    // Attempt to update commission statement directly (postgres role -> trigger exception 42501)
    const updateErr = await sqlstate(
      "postgres",
      "update public.rep_commission_statement set net_payable_paisa = 0 where rep_id = $1",
      [fx.repA.id],
    );
    expect(updateErr).toBe("42501");

    // Attempt to delete commission statement (REP_A role -> grant denial 42501)
    const delErrRep = await sqlstate(REP_A, "delete from public.rep_commission_statement where rep_id = $1", [fx.repA.id]);
    expect(delErrRep).toBe("42501");

    // Attempt to delete commission statement (postgres role -> trigger exception 42501)
    const delErr = await sqlstate("postgres", "delete from public.rep_commission_statement where rep_id = $1", [fx.repA.id]);
    expect(delErr).toBe("42501");

    // Attempt to delete onboarding milestone (MANAGER role -> grant denial 42501)
    const delMilestoneErrManager = await sqlstate(MANAGER, "delete from public.rep_onboarding_milestone where rep_id = $1", [
      fx.repA.id,
    ]);
    expect(delMilestoneErrManager).toBe("42501");

    // Attempt to delete onboarding milestone (postgres role -> trigger exception 42501)
    const delMilestoneErr = await sqlstate("postgres", "delete from public.rep_onboarding_milestone where rep_id = $1", [
      fx.repA.id,
    ]);
    expect(delMilestoneErr).toBe("42501");
  });
});
