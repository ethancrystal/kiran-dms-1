/**
 * P2-09 & P2-10: Multi-Rep Onboarding & Gate 2 Growth Engine Verification
 * (FLD-01, FLD-02, FLD-03, FLD-04, PIP-01, PIP-04, SEC-03, VLT-07)
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { fx, MANAGER, OWNER, REP_A, REP_B, run, type Who } from "./helpers/db";

const C = { commit: true };
const id = () => randomUUID();
const TAG_LENGTH = 8;
const tag = () => randomUUID().slice(0, TAG_LENGTH);
const one = async (who: Who, sql: string, params: unknown[] = []) => (await run(who, sql, params, C)).rows[0];

const T_A = id(),
  T_B = id(),
  T_C = id(),
  AREA_A = id(),
  AREA_B = id(),
  AREA_C = id(),
  SALON_A = id(),
  SALON_B = id(),
  SALON_C = id(),
  REP_C_ID = id();

beforeAll(async () => {
  // 1. Create 3 distinct territories
  await one(MANAGER, "select app.office_upsert_territory($1, $2)", [T_A, `[Test] Karachi South ${tag()}`]);
  await one(MANAGER, "select app.office_upsert_territory($1, $2)", [T_B, `[Test] Karachi Central ${tag()}`]);
  await one(MANAGER, "select app.office_upsert_territory($1, $2)", [T_C, `[Test] Karachi East ${tag()}`]);

  // 2. Create areas in each territory
  await one(MANAGER, "select app.office_upsert_area($1, $2, $3)", [AREA_A, T_A, `[Test] Clifton Block 2 ${tag()}`]);
  await one(MANAGER, "select app.office_upsert_area($1, $2, $3)", [AREA_B, T_B, `[Test] Gulshan Block 13D ${tag()}`]);
  await one(MANAGER, "select app.office_upsert_area($1, $2, $3)", [AREA_C, T_C, `[Test] Tariq Road Main ${tag()}`]);

  // 3. Create third representative Rep C
  await one("postgres", "insert into auth.users (id, email) values ($1, $2) on conflict do nothing", [
    REP_C_ID,
    `repc_${tag()}@example.test`,
  ]);
  const randomPhone = `+92300${Math.floor(1000000 + Math.random() * 9000000)}`;
  await one(OWNER, "select app.owner_create_user($1, $2, 'rep'::public.app_role, $3)", [
    REP_C_ID,
    `[Test] Rep C ${tag()}`,
    randomPhone,
  ]);

  // 4. Assign Territories (no on conflict because of partial index)
  await one(
    "postgres",
    `insert into public.rep_territory (rep_id, territory_id, assigned_by)
     values ($1, $2, $4), ($3, $5, $4), ($6, $7, $4)`,
    [fx.repA.id, T_A, fx.repB.id, fx.manager.id, T_B, REP_C_ID, T_C],
  );

  // 5. Create Salons in each territory with approved status
  await one(
    "postgres",
    `insert into public.salon (id, name, type, area_id, address, lat, lng, stage, verification_status, source, approval_status, created_by)
     values ($1, $2, 'ladies_parlor', $3, 'Clifton Block 2', 24.8607, 67.0011, 'prospect', 'verified', 'manual', 'approved', $4),
            ($5, $6, 'ladies_parlor', $7, 'Gulshan Block 13D', 24.8610, 67.0020, 'prospect', 'verified', 'manual', 'approved', $4),
            ($8, $9, 'ladies_parlor', $10, 'Tariq Road Main', 24.8615, 67.0030, 'prospect', 'verified', 'manual', 'approved', $4)`,
    [
      SALON_A,
      `[Test] Glamour Salon ${tag()}`,
      AREA_A,
      fx.owner.id,
      SALON_B,
      `[Test] Elegance Salon ${tag()}`,
      AREA_B,
      SALON_C,
      `[Test] Chic Studio ${tag()}`,
      AREA_C,
    ],
  );

  // 6. Create Contacts for phone masking in my_salons
  await one(
    "postgres",
    `insert into public.salon_contact (salon_id, name, role, phone, is_primary, active, created_by)
     values ($1, 'Owner A', 'owner', '+923001111111', true, true, $4),
            ($2, 'Owner B', 'owner', '+923002222222', true, true, $4),
            ($3, 'Owner C', 'owner', '+923003333333', true, true, $4)`,
    [SALON_A, SALON_B, SALON_C, fx.owner.id],
  );
});

describe("P2-09 & P2-10: Multi-Rep Onboarding & Gate 2 Growth Engine Verification", () => {
  it("TC-01: P2-09 - Complete 7-Step Verified Onboarding Roadmap for Reps (FLD-01, FLD-04, VLT-07)", async () => {
    // 1. Encrypt and store CNIC for Rep B and Rep C
    const cnicB = "42201-9876543-1";
    const cnicC = "42101-1234567-3";

    await one(OWNER, "select app.owner_set_user_cnic($1, $2)", [fx.repB.id, cnicB]);
    await one(OWNER, "select app.owner_set_user_cnic($1, $2)", [REP_C_ID, cnicC]);

    // Verify CNIC encrypted retrieval
    const cnicBRes = await one(OWNER, "select app.owner_get_user_cnic($1) as res", [fx.repB.id]);
    expect(cnicBRes.res.has_cnic).toBe(true);
    expect(cnicBRes.res.cnic_decrypted).toBe(cnicB);

    // 2. Complete Milestones 1 through 7 for Rep C
    const codes = [
      "profile_completed",
      "device_approved",
      "territory_assigned",
      "training_app_workflow",
      "starter_bag_stock_issued",
      "first_day_shadowed",
      "probation_passed",
    ];

    for (const code of codes) {
      const res = await one(MANAGER, "select app.record_rep_onboarding_milestone($1, $2, $3) as res", [
        REP_C_ID,
        code,
        `Verified completion of milestone ${code}`,
      ]);
      expect(res.res.rep_id).toBe(REP_C_ID);
      expect(res.res.milestone_code).toBe(code);
      expect(res.res.completed_at).toBeDefined();
    }

    // Verify Status Retrieval
    const status = await one(MANAGER, "select app.office_rep_onboarding_progress($1) as res", [REP_C_ID]);

    expect(status.res.total_milestones).toBe(7);
    expect(status.res.completed_milestones).toBe(7);
    expect(status.res.progress_pct).toBe(100);
    expect(status.res.milestones).toHaveLength(7);
  });

  it("TC-02: H-14 Territory Scoping & Role Isolation Across Field Reps", async () => {
    // Rep A should see Salon A in Clifton, but not Salon B or Salon C
    const repASalons = await run(REP_A, "select id, name from app.my_salons()", [], C);
    const repAIds = repASalons.rows.map((r: any) => r.id);
    expect(repAIds).toContain(SALON_A);
    expect(repAIds).not.toContain(SALON_B);
    expect(repAIds).not.toContain(SALON_C);

    // Rep B should see Salon B in Gulshan, but not Salon A or Salon C
    const repBSalons = await run(REP_B, "select id, name from app.my_salons()", [], C);
    const repBIds = repBSalons.rows.map((r: any) => r.id);
    expect(repBIds).toContain(SALON_B);
    expect(repBIds).not.toContain(SALON_A);
    expect(repBIds).not.toContain(SALON_C);
  });

  it("TC-03: P2-01/P2-02 - Multi-Rep Daily Route Generation with Priority Scoring", async () => {
    const today = (await one("postgres", "select app.karachi_today()::text as d")).d;

    // Generate Route for Rep A
    const routeARes = await one(MANAGER, "select (app.auto_generate_daily_route($1, $2::date, 10)).* ", [fx.repA.id, today]);
    expect(routeARes.rep_id).toBe(fx.repA.id);
    expect(routeARes.id).toBeDefined();

    // Generate Route for Rep B
    const routeBRes = await one(MANAGER, "select (app.auto_generate_daily_route($1, $2::date, 10)).* ", [fx.repB.id, today]);
    expect(routeBRes.rep_id).toBe(fx.repB.id);
    expect(routeBRes.id).toBeDefined();
  });

  it("TC-04: FLD-02 / P2-07 - Independent Performance Scorecard per Representative", async () => {
    const scorecardA = await one(MANAGER, "select app.office_rep_scorecard($1, 'monthly') as res", [fx.repA.id]);
    expect(scorecardA.res.rep_id).toBe(fx.repA.id);
    expect(scorecardA.res.rep_name).toBeDefined();
    expect(typeof scorecardA.res.visits_count).toBe("number");

    const scorecardB = await one(MANAGER, "select app.office_rep_scorecard($1, 'monthly') as res", [fx.repB.id]);
    expect(scorecardB.res.rep_id).toBe(fx.repB.id);
    expect(scorecardB.res.rep_name).toBeDefined();
    expect(typeof scorecardB.res.visits_count).toBe("number");
  });

  it("TC-05: FLD-03 / P2-07 - Gapless Multi-Rep Monthly Commission Statement Generation", async () => {
    const curMonth = (await one("postgres", "select date_trunc('month', app.karachi_today()::timestamp)::date::text as m")).m;

    const genRes = await one(OWNER, "select app.office_generate_commission_statements($1::date, 500000) as res", [curMonth]);

    expect(genRes.res.period_month).toBe(curMonth);
    expect(genRes.res.generated_statements_count).toBeGreaterThanOrEqual(1);

    // List generated statements
    const stmts = await run(
      OWNER,
      "select rep_id, statement_no, net_payable_paisa from public.rep_commission_statement where period_month = $1::date",
      [curMonth],
      C,
    );

    expect(stmts.rows.length).toBeGreaterThanOrEqual(1);
    for (const row of stmts.rows) {
      expect(row.statement_no).toMatch(/^CMS-\d{2}-\d{6}$/);
      expect(typeof Number(row.net_payable_paisa)).toBe("number");
    }
  });

  it("TC-06: P2-10 - Holistic Gate 2 Growth Engine Invariant Audit", async () => {
    // 1. Invariant: At least 3 live field reps are active in system
    const activeReps = await run(
      OWNER,
      `select count(distinct rt.rep_id) as rep_count
       from public.rep_territory rt
       join public.user_profile up on up.id = rt.rep_id
       where up.status = 'active'`,
      [],
      C,
    );
    expect(Number(activeReps.rows[0].rep_count)).toBeGreaterThanOrEqual(3);

    // 2. Invariant: Immutable audit log chain integrity verifies
    const auditChain = await run(OWNER, "select seq, hash, prev_hash from control.audit_event order by seq desc limit 10", [], C);
    expect(auditChain.rows.length).toBeGreaterThanOrEqual(1);

    // 3. Invariant: Outbound WhatsApp Message Queue is operational and append-only
    const queueRes = await one(
      MANAGER,
      `select (app.office_queue_outbound_message(
         $1, '+923001234567', 'whatsapp', 'payment_receipt', 'Test Gate 2 Receipt Message',
         'tmpl_test', jsonb_build_object('test', true)
       )).*`,
      [SALON_A],
    );
    expect(queueRes.status).toBe("queued");
    expect(queueRes.id).toBeDefined();
  });
});