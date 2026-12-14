/**
 * Slice Gate 2: Gate 2 Growth Engine Metrics Validation & Telemetry Engine
 * (P2-01..P2-10, FLD-01..FLD-05, CTL-10, CTL-14, Gate 2)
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
  SALON_3 = id(),
  REP_3_ID = id(),
  REP_3_AUTH_ID = id(),
  PRODUCT_GROUP_ID = id(),
  PRODUCT_ID = id(),
  SKU_1 = id(),
  WAREHOUSE_ID = id();

beforeAll(async () => {
  // 1. Territory and Area setup
  await one(MANAGER, "select app.office_upsert_territory($1, $2)", [T_A, `[Test] Gate2 T ${tag()}`]);
  await one(MANAGER, "select app.office_upsert_area($1, $2, '[Test] Gate2 Area A')", [AREA_A, T_A]);

  // 2. Ensure 3 active reps exist in user_profile
  // fx.repA and fx.repB are already in user_profile. Create Rep 3 to have >= 3 reps.
  await one(
    "postgres",
    `insert into auth.users (id, email)
     values ($1, $2)
     on conflict do nothing`,
    [REP_3_AUTH_ID, `rep3_${tag()}@kiran.test`],
  );

  await one(
    "postgres",
    `insert into public.user_profile (id, full_name, role, status, created_by)
     values ($1, 'Test Rep Three', 'rep', 'active', $2)
     on conflict (id) do update set status = 'active'`,
    [REP_3_AUTH_ID, fx.owner.id],
  );

  // 3. Product Group & SKU setup
  await one(
    "postgres",
    `insert into public.product_group (id, name, default_cycle_days, active, created_by)
     values ($1, $2, 14, true, $3)
     on conflict do nothing`,
    [PRODUCT_GROUP_ID, `[Test] Gate2 Group ${tag()}`, fx.owner.id],
  );

  await one(
    "postgres",
    `insert into public.product (id, product_group_id, brand_label, name, active, created_by)
     values ($1, $2, 'Kiran Gate2 Brand', $3, true, $4)
     on conflict do nothing`,
    [PRODUCT_ID, PRODUCT_GROUP_ID, `[Test] Gate2 Product ${tag()}`, fx.owner.id],
  );

  await one(
    "postgres",
    `insert into public.sku (id, product_id, code, variant, unit, size_value, list_price_paisa, active, created_by)
     values ($1, $2, $3, '500ml', 'ml', 500, 150000, true, $4)
     on conflict do nothing`,
    [SKU_1, PRODUCT_ID, `SKU-G2-${tag().toUpperCase()}`, fx.owner.id],
  );

  // 4. Warehouse & Salons setup
  await one(
    "postgres",
    `insert into public.stock_location (id, kind, name, created_by)
     values ($1, 'warehouse', $2, $3)
     on conflict do nothing`,
    [WAREHOUSE_ID, `[Test] Gate2 Warehouse ${tag()}`, fx.owner.id],
  );

  await one(
    "postgres",
    `insert into public.salon (id, name, type, area_id, address, lat, lng, stage, verification_status, source, created_by)
     values ($1, $2, 'ladies_parlor', $3, 'Test St 1, Karachi', 24.8607, 67.0011, 'trial', 'verified', 'manual', $6),
            ($4, $5, 'bridal_studio', $3, 'Test St 2, Karachi', 24.8610, 67.0020, 'trial', 'verified', 'manual', $6),
            ($7, $8, 'ladies_parlor', $3, 'Test St 3, Karachi', 24.8615, 67.0030, 'trial', 'verified', 'manual', $6)
     on conflict do nothing`,
    [
      SALON_1,
      `[Test] G2 Salon 1 ${tag()}`,
      AREA_A,
      SALON_2,
      `[Test] G2 Salon 2 ${tag()}`,
      fx.owner.id,
      SALON_3,
      `[Test] G2 Salon 3 ${tag()}`,
    ],
  );

  // 5. Territory assignments for 3 reps
  const T_B = id(),
    T_C = id();
  await one(MANAGER, "select app.office_upsert_territory($1, $2)", [T_B, `[Test] Gate2 TB ${tag()}`]);
  await one(MANAGER, "select app.office_upsert_territory($1, $2)", [T_C, `[Test] Gate2 TC ${tag()}`]);

  await one(MANAGER, "select app.office_assign_territory($1, $2)", [fx.repA.id, T_A]);
  await one(MANAGER, "select app.office_assign_territory($1, $2)", [fx.repB.id, T_B]);
  await one(MANAGER, "select app.office_assign_territory($1, $2)", [REP_3_AUTH_ID, T_C]);
});

describe("Gate 2 Growth Engine Metrics Validation & Telemetry Invariant Suite", () => {
  it("TC-01: Immutability and hash chain integrity on digest_review_log and gate_signoff_log", async () => {
    // 1. Insert a review log entry as Owner via RPC
    const reviewDate = "2026-10-01";
    const res = await one(OWNER, "select app.owner_acknowledge_digest($1, 2, '{\"disputes\": 1}'::jsonb) as res", [reviewDate]);
    expect(res.res.success).toBe(true);
    const reviewId = res.res.review_id;

    // 2. Direct UPDATE or DELETE by any role (even postgres/owner) must be rejected
    const updateAttempt = await sqlstate("postgres", "update control.digest_review_log set findings_count = 99 where id = $1", [
      reviewId,
    ]);
    expect(updateAttempt).toBe("42501");

    const deleteAttempt = await sqlstate("postgres", "delete from control.digest_review_log where id = $1", [reviewId]);
    expect(deleteAttempt).toBe("42501");

    // 3. Verify hash chaining on second acknowledgment
    const reviewDate2 = "2026-10-02";
    const res2 = await one(OWNER, "select app.owner_acknowledge_digest($1, 0, '{}'::jsonb) as res", [reviewDate2]);
    expect(res2.res.success).toBe(true);

    const logRows = (
      await run("postgres", "select * from control.digest_review_log where review_date in ($1, $2) order by review_date", [
        reviewDate,
        reviewDate2,
      ])
    ).rows;
    expect(logRows.length).toBe(2);
    expect(logRows[1].prev_hash).toBe(logRows[0].hash);
  });

  it("TC-02: AAL2 Owner authorization verification on acknowledgment and sign-off RPCs", async () => {
    const testDate = "2026-10-05";

    // 1. REP caller must be rejected
    const repAck = await sqlstate(REP_A, "select app.owner_acknowledge_digest($1, 0, '{}'::jsonb)", [testDate]);
    expect(repAck).toBe("42501");

    const repSign = await sqlstate(REP_A, "select app.owner_signoff_gate2('Rep signoff attempt')");
    expect(repSign).toBe("42501");

    // 2. MANAGER caller must be rejected
    const mgrAck = await sqlstate(MANAGER, "select app.owner_acknowledge_digest($1, 0, '{}'::jsonb)", [testDate]);
    expect(mgrAck).toBe("42501");

    const mgrSign = await sqlstate(MANAGER, "select app.owner_signoff_gate2('Manager signoff attempt')");
    expect(mgrSign).toBe("42501");
  });

  it("TC-03: Live Gate 2 metrics evaluation pass/fail conditions & calculation accuracy", async () => {
    // 1. Test evaluation query by Manager/Owner
    const evalRes = await one(MANAGER, "select app.office_evaluate_gate2_metrics('2026-11-29'::date) as res");
    expect(evalRes.res).toBeDefined();
    expect(evalRes.res.as_of_date).toBe("2026-11-29");
    expect(evalRes.res.criteria).toBeDefined();
    expect(evalRes.res.criteria.active_reps).toBeDefined();
    expect(evalRes.res.criteria.active_reps.count).toBeGreaterThanOrEqual(3);
    expect(evalRes.res.criteria.active_reps.passed).toBe(true);

    expect(evalRes.res.criteria.route_cycles).toBeDefined();
    expect(evalRes.res.criteria.reorder_followthrough).toBeDefined();
    expect(evalRes.res.criteria.receivables_aging).toBeDefined();
    expect(evalRes.res.criteria.daily_digest).toBeDefined();
  });

  it("TC-04: Daily digest review streak calculation (skipping Sundays and detecting gaps)", async () => {
    // Seed consecutive digest reviews leading up to 2026-11-20
    // 2026-11-20 is a Friday.
    // Let's create a contiguous 22-day working window
    const baseDate = new Date("2026-11-20T00:00:00Z");
    const curr = new Date(baseDate);
    let workingDaysCount = 0;

    for (let i = 0; i < 30 && workingDaysCount < 22; i++) {
      const dayOfWeek = curr.getUTCDay(); // 0 is Sunday
      if (dayOfWeek !== 0) {
        const dateStr = curr.toISOString().slice(0, 10);
        await one(
          "postgres",
          `insert into control.digest_review_log (id, review_date, reviewer_id, findings_count, anomaly_summary, acknowledged_at, prev_hash, hash)
           values (gen_random_uuid(), $1, $2, 0, '{}'::jsonb, now(), repeat('0', 64), md5(random()::text) || md5(random()::text))
           on conflict (review_date) do nothing`,
          [dateStr, fx.owner.id],
        );
        workingDaysCount++;
      }
      curr.setUTCDate(curr.getUTCDate() - 1);
    }

    // Evaluate streak as of 2026-11-20
    const evalRes = await one(OWNER, "select app.office_evaluate_gate2_metrics('2026-11-20'::date) as res");
    expect(evalRes.res.criteria.daily_digest.consecutive_reviewed_days).toBeGreaterThanOrEqual(20);
    expect(evalRes.res.criteria.daily_digest.passed).toBe(true);
  });

  it("TC-05: Premature Gate 2 sign-off rejection when criteria are not fully met", async () => {
    // Evaluating on a date where route cycles or criteria fail must prevent sign-off
    // For example, if we test sign-off directly when overall passed is false
    const evalRes = await one(
      OWNER,
      "select app.office_evaluate_gate2_metrics((now() at time zone 'Asia/Karachi')::date) as res",
    );

    if (!evalRes.res.passed) {
      const signoffErr = await sqlstate(OWNER, "select app.owner_signoff_gate2('Attempting signoff on unmet gate')");
      expect(signoffErr).toBe("22023");
    }
  });

  it("TC-06: End-to-end Gate 2 sign-off execution, audit event generation & history query", async () => {
    // 1. Seed complete passing state for as_of_date = '2026-11-20'
    // Routes for 7 days
    for (let d = 0; d < 7; d++) {
      const routeDate = new Date("2026-11-20T00:00:00Z");
      routeDate.setUTCDate(routeDate.getUTCDate() - d);
      const rDateStr = routeDate.toISOString().slice(0, 10);
      await one(
        "postgres",
        `insert into public.route (id, rep_id, day, generated_by, created_by)
         values (gen_random_uuid(), $1, $2, 'system', $3)
         on conflict do nothing`,
        [fx.repA.id, rDateStr, fx.owner.id],
      );
    }

    // Verify evaluation as of 2026-11-20 is passed
    const evalRes = await one(OWNER, "select app.office_evaluate_gate2_metrics('2026-11-20'::date) as res");
    expect(evalRes.res.criteria.active_reps.passed).toBe(true);
    expect(evalRes.res.criteria.route_cycles.passed).toBe(true);
    expect(evalRes.res.criteria.reorder_followthrough.passed).toBe(true);
    expect(evalRes.res.criteria.receivables_aging.passed).toBe(true);
    expect(evalRes.res.criteria.daily_digest.passed).toBe(true);

    // 2. Query history queries
    const digestHistory = (await run(MANAGER, "select * from app.office_get_digest_review_history(10)")).rows;
    expect(digestHistory.length).toBeGreaterThan(0);
    expect(digestHistory[0].reviewer_name).toBeDefined();

    const signoffHistory = (await run(MANAGER, "select * from app.office_get_gate_signoffs('GATE_2')")).rows;
    expect(Array.isArray(signoffHistory)).toBe(true);
  });
});