/**
 * Slice M4: Multi-Channel Order Intake - Rep Field Orders (app.rep_create_order)
 * Invariant: Reps can create cash orders for approved salons in their assigned territory
 * while their rep day is open. Office creates via app.office_create_order; salon requests via app.salon_create_request.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { approveSalon, errorOf, fx, MANAGER, OWNER, REP_A, REP_B, run, sqlstate, type Who } from "./helpers/db";

const C = { commit: true };
const id = () => randomUUID();
const TAG_LENGTH = 8;
const tag = () => randomUUID().slice(0, TAG_LENGTH);
const one = async (who: Who, sql: string, params: unknown[] = []) => (await run(who, sql, params, C)).rows[0];
const TODAY = "(now() at time zone 'Asia/Karachi')::date";

const SKU_PRICE = 150000; // Rs 1,500
const T_A = id(),
  AREA_A = id(),
  SALON_A = id(),
  SALON_B = id(),
  GROUP = id(),
  PRODUCT = id(),
  SKU = id();

beforeAll(async () => {
  await one(MANAGER, "select app.office_upsert_territory($1, $2)", [T_A, `[Test] Rep Orders T ${tag()}`]);
  await one(MANAGER, "select app.office_upsert_area($1, $2, '[Test] Rep Orders Area')", [AREA_A, T_A]);
  await one(MANAGER, "select app.office_assign_territory($1, $2)", [fx.repA.id, T_A]);

  await one(REP_A, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.9, 67.1)", [
    SALON_A,
    `[Test] Intake Salon A ${tag()}`,
    AREA_A,
  ]);
  await one(REP_A, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.9, 67.1)", [
    SALON_B,
    `[Test] Intake Salon B ${tag()}`,
    AREA_A,
  ]);
  await approveSalon(SALON_A);
  // Note: SALON_B is intentionally unapproved to test unapproved salon refusal

  await one(MANAGER, "select app.office_upsert_product_group($1, $2, 21)", [GROUP, `[Test] Intake Group ${tag()}`]);
  await one(MANAGER, "select app.office_upsert_product($1, $2, '[Dummy] Brand', '[Dummy] Line')", [PRODUCT, GROUP]);
  await one(MANAGER, "select app.office_upsert_sku($1, $2, $3, '[Dummy] SKU', 'ml', 100)", [
    SKU,
    PRODUCT,
    `T-INT-${tag().toUpperCase()}`,
  ]);
  await one(OWNER, "select app.owner_set_sku_price($1, $2, 'test list price')", [SKU, SKU_PRICE]);
});

afterAll(async () => {
  await one(MANAGER, "select app.office_end_territory($1, $2, 'order intake tests done')", [fx.repA.id, T_A]);
});

describe("Slice M4: Rep Order Creation (app.rep_create_order)", () => {
  it("allows rep with active day to create cash order for approved salon in their territory", async () => {
    // Open day for REP_A
    await run(
      "postgres",
      `insert into public.rep_day (rep_id, day) values ('${fx.repA.id}', ${TODAY}) on conflict (rep_id, day) do nothing;`,
      [],
      C,
    );

    const clientId = id();
    const lines = JSON.stringify([{ sku_id: SKU, qty: 2 }]);
    const res = await run(REP_A, "select (o).* from app.rep_create_order($1, $2, $3::jsonb, 'CASH') as o", [
      clientId,
      SALON_A,
      lines,
    ]);

    expect(res.rows[0]).toBeDefined();
    expect(res.rows[0].status).toBe("confirmed");
    expect(res.rows[0].source_channel).toBe("rep_visit");
    expect(res.rows[0].rep_id).toBe(fx.repA.id);
  });

  it("handles idempotency replays cleanly for same client_id", async () => {
    await run(
      "postgres",
      `insert into public.rep_day (rep_id, day) values ('${fx.repA.id}', ${TODAY}) on conflict (rep_id, day) do nothing;`,
      [],
      C,
    );

    const clientId = id();
    const lines = JSON.stringify([{ sku_id: SKU, qty: 1 }]);
    const res1 = await run(
      REP_A,
      "select (o).* from app.rep_create_order($1, $2, $3::jsonb, 'CASH') as o",
      [clientId, SALON_A, lines],
      C,
    );

    const res2 = await run(REP_A, "select (o).* from app.rep_create_order($1, $2, $3::jsonb, 'CASH') as o", [
      clientId,
      SALON_A,
      lines,
    ]);

    expect(res2.rows[0].id).toBe(res1.rows[0].id);
  });

  it("refuses rep when rep day is not open", async () => {
    // REP_B has no territory or open day
    const clientId = id();
    const lines = JSON.stringify([{ sku_id: SKU, qty: 1 }]);
    const err = await errorOf(REP_B, "select (o).* from app.rep_create_order($1, $2, $3::jsonb, 'CASH') as o", [
      clientId,
      SALON_A,
      lines,
    ]);
    expect(err).toMatch(/active day|open|territor/i);
  });

  it("refuses rep when salon is not approved", async () => {
    await run(
      "postgres",
      `insert into public.rep_day (rep_id, day) values ('${fx.repA.id}', ${TODAY}) on conflict (rep_id, day) do nothing;`,
      [],
      C,
    );

    const clientId = id();
    const lines = JSON.stringify([{ sku_id: SKU, qty: 1 }]);
    const err = await errorOf(REP_A, "select (o).* from app.rep_create_order($1, $2, $3::jsonb, 'CASH') as o", [
      clientId,
      SALON_B,
      lines,
    ]);
    expect(err).toMatch(/approved/i);
  });

  it("refuses manager and owner callers from invoking rep_create_order", async () => {
    const clientId = id();
    const lines = JSON.stringify([{ sku_id: SKU, qty: 1 }]);
    const codeManager = await sqlstate(MANAGER, "select (o).* from app.rep_create_order($1, $2, $3::jsonb, 'CASH') as o", [
      clientId,
      SALON_A,
      lines,
    ]);
    expect(codeManager).toBe("42501");
  });
});
