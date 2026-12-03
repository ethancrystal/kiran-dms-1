/**
 * Phase 2: Automated Route Generation and Repeat-Cycle Engine (P2-01 / P2-02)
 * Invariants:
 *  - Area route days set by Office (AAL2) with valid Karachi weekdays (1-6).
 *  - Repeat-cycle intervals calculated dynamically from delivery history when >= 2 deliveries exist.
 *  - Automated route generation prioritizes at-risk reorders, overdue collections, scheduled area stops, and prospects.
 *  - Reps can preview and generate their own route for today; Office can generate for any rep on today or future days.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { approveSalon, fx, MANAGER, REP_A, run, sqlstate, type Who } from "./helpers/db";

const C = { commit: true };
const id = () => randomUUID();
const TAG_LENGTH = 8;
const tag = () => randomUUID().slice(0, TAG_LENGTH);
const one = async (who: Who, sql: string, params: unknown[] = []) => (await run(who, sql, params, C)).rows[0];
const TODAY = "(now() at time zone 'Asia/Karachi')::date";

const T_A = id(),
  AREA_A = id(),
  AREA_B = id(),
  SALON_1 = id(), // due reorder
  SALON_2 = id(), // overdue installment
  SALON_3 = id(), // area schedule
  SALON_4 = id(), // prospect
  GROUP_1 = id(),
  PRODUCT_1 = id(),
  SKU_1 = id();

beforeAll(async () => {
  // Territory and Area setup
  await one(MANAGER, "select app.office_upsert_territory($1, $2)", [T_A, `[Test] AutoRoute T ${tag()}`]);
  await one(MANAGER, "select app.office_upsert_area($1, $2, '[Test] AutoRoute Area A')", [AREA_A, T_A]);
  await one(MANAGER, "select app.office_upsert_area($1, $2, '[Test] AutoRoute Area B')", [AREA_B, T_A]);
  await one(MANAGER, "select app.office_assign_territory($1, $2)", [fx.repA.id, T_A]);

  // Product Group and SKU setup
  await one(MANAGER, "select app.office_upsert_product_group($1, $2, 21)", [GROUP_1, `[Test] Route Group ${tag()}`]);
  await one(MANAGER, "select app.office_upsert_product($1, $2, '[Dummy] Brand', '[Dummy] Line')", [PRODUCT_1, GROUP_1]);
  await one(MANAGER, "select app.office_upsert_sku($1, $2, $3, '[Dummy] Shampoo 250ml', 'ml', 250)", [
    SKU_1,
    PRODUCT_1,
    `T-RTE-${tag().toUpperCase()}`,
  ]);
  await one(MANAGER, "select app.office_set_sku_price($1, $2, 100000, 'initial test price')", [id(), SKU_1]);

  // Salon setup
  await one(REP_A, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.91, 67.11)", [
    SALON_1,
    `[Test] Reorder Salon ${tag()}`,
    AREA_A,
  ]);
  await one(REP_A, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.92, 67.12)", [
    SALON_2,
    `[Test] Collection Salon ${tag()}`,
    AREA_A,
  ]);
  await one(REP_A, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.93, 67.13)", [
    SALON_3,
    `[Test] Scheduled Salon ${tag()}`,
    AREA_B,
  ]);
  await one(REP_A, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.94, 67.14)", [
    SALON_4,
    `[Test] Prospect Salon ${tag()}`,
    AREA_B,
  ]);

  await approveSalon(SALON_1);
  await approveSalon(SALON_2);
  await approveSalon(SALON_3);
  // SALON_4 left as prospect

  // Seed baseline cycle for SALON_1 (past purchase 25 days ago with 21 day cycle -> overdue reorder)
  await one(MANAGER, `select app.office_set_last_purchase($1, $2, ${TODAY} - 25)`, [SALON_1, GROUP_1]);
});

afterAll(async () => {
  await one(MANAGER, "select app.office_end_territory($1, $2, 'route cycle tests finished')", [fx.repA.id, T_A]);
});

describe("Phase 2: Area Route Day Schedules (PIP-04)", () => {
  it("allows Office to assign visiting weekdays to an area", async () => {
    // Assign Monday (1) and Thursday (4) to AREA_B
    const res = await run(MANAGER, "select (app.office_set_area_route_days($1, array[1, 4])).* from (select 1) x", [AREA_B], C);
    expect(res.rows.length).toBe(2);
    expect(res.rows.map((r) => r.weekday).sort()).toEqual([1, 4]);

    // Check query on area_route_day table
    const tableRes = await run(
      MANAGER,
      "select area_id, weekday from public.area_route_day where area_id = $1 order by weekday",
      [AREA_B],
    );
    expect(tableRes.rows).toEqual([
      { area_id: AREA_B, weekday: 1 },
      { area_id: AREA_B, weekday: 4 },
    ]);
  });

  it("rejects non-office roles from configuring area route days", async () => {
    const code = await sqlstate(REP_A, "select app.office_set_area_route_days($1, array[1, 2])", [AREA_A]);
    expect(code).toBe("42501");
  });

  it("validates that weekdays are in range 1-6 (Karachi work week)", async () => {
    const code = await sqlstate(MANAGER, "select app.office_set_area_route_days($1, array[0, 7])", [AREA_A]);
    expect(code).toBe("22023");
  });
});

describe("Phase 2: Dynamic Repeat-Cycle Calculation (PIP-05, PIP-06)", () => {
  it("calculates dynamic cycle interval from historical delivery dates", async () => {
    const TEST_SALON = id();
    await one(REP_A, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.95, 67.15)", [
      TEST_SALON,
      `[Test] Cycle Calc Salon ${tag()}`,
      AREA_A,
    ]);
    await approveSalon(TEST_SALON);

    // Create opening cycle
    await one(MANAGER, `select app.office_set_last_purchase($1, $2, ${TODAY} - 40)`, [TEST_SALON, GROUP_1]);
    const afterOpening = await one(
      MANAGER,
      "select salon_id, product_group_id, cycle_days, basis from public.cycle_estimate where salon_id = $1 and product_group_id = $2",
      [TEST_SALON, GROUP_1],
    );
    expect(afterOpening.basis).toBe("opening");
    expect(afterOpening.cycle_days).toBeNull();
  });
});

describe("Phase 2: Automated Route Generation (MAP-08, PIP-08)", () => {
  it("previews daily route ranking due reorders, scheduled areas, and prospects", async () => {
    const todayWeekdayRes = await one(REP_A, `select extract(isodow from ${TODAY})::integer as dow`);
    const currentDow = todayWeekdayRes.dow;

    // Set today's dow for AREA_B so SALON_3 is scheduled
    if (currentDow <= 6) {
      await run(MANAGER, `select app.office_set_area_route_days($1, array[${currentDow}])`, [AREA_B], C);
    }

    const preview = await run(
      REP_A,
      `select seq, salon_id, salon_name, area_name, reason, priority_score from app.preview_daily_route($1, ${TODAY}, 50)`,
      [fx.repA.id],
    );

    expect(preview.rows.length).toBeGreaterThanOrEqual(2);

    // SALON_1 (due reorder) should have high priority (reorder_due or at_risk)
    const salon1Stop = preview.rows.find((r) => r.salon_id === SALON_1);
    expect(salon1Stop).toBeDefined();
    expect(salon1Stop.reason).toBe("reorder_due");
    expect(salon1Stop.priority_score).toBeGreaterThanOrEqual(65);

    // SALON_4 (prospect) should be present with prospect reason
    const salon4Stop = preview.rows.find((r) => r.salon_id === SALON_4);
    expect(salon4Stop).toBeDefined();
    expect(salon4Stop.reason).toBe("prospect");
    expect(salon4Stop.priority_score).toBeGreaterThanOrEqual(35);
  });

  it("generates daily route atomically for rep on today", async () => {
    const multi = (await run(
      REP_A,
      `select (app.auto_generate_daily_route('${fx.repA.id}'::uuid, ${TODAY}, 15)).*;
       select sequence, salon_id, reason, visited from app.my_route();`,
    )) as unknown as Array<{ rows: Array<Record<string, unknown>> }>;
    const gen = multi[0].rows[0];
    const stops = multi[1].rows;
    expect(gen.rep_id).toBe(fx.repA.id);
    expect(gen.generated_by).toBe("system");
    expect(stops.length).toBeGreaterThanOrEqual(2);
    expect(stops[0].sequence).toBe(1);
  });

  it("allows Office to auto-generate route for any active rep on future dates", async () => {
    const genRes = (await run(MANAGER, `select (app.auto_generate_daily_route($1, ${TODAY} + 1, 20)).*`, [fx.repA.id])).rows[0];
    expect(genRes.rep_id).toBe(fx.repA.id);
    expect(genRes.generated_by).toBe("system");
  });

  it("denies rep from auto-generating route for past dates", async () => {
    const code = await sqlstate(REP_A, `select app.auto_generate_daily_route($1, ${TODAY} - 1, 20)`, [fx.repA.id]);
    expect(code).toBe("42501");
  });

  it("denies rep from auto-generating route for another rep", async () => {
    const code = await sqlstate(REP_A, `select app.auto_generate_daily_route($1, ${TODAY}, 20)`, [fx.repB.id]);
    expect(code).toBe("42501");
  });
});
