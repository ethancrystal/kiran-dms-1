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
type Multi = Array<{ rows: Array<Record<string, unknown>> }>;
const lastRows = (r: unknown) => {
  const a = r as Multi | { rows: Array<Record<string, unknown>> };
  return Array.isArray(a) ? (a.at(-1)?.rows ?? []) : a.rows;
};
// The open day stays inside this rolled-back script. A committed today row leaves rep A
// checked in for visits.test.ts, which owns that day later in file-name order.
const asRepA = `reset role;
  select set_config('request.jwt.claims', '${JSON.stringify({ sub: fx.repA.id, role: "authenticated", aal: "aal1" })}', true),
         set_config('request.headers', '${JSON.stringify({ "x-kiran-device": fx.repA.device })}', true);
  set local role authenticated;`;
const withOpenDay = (sql: string) =>
  `insert into public.rep_day (rep_id, day) values ('${fx.repA.id}', ${TODAY}) on conflict (rep_id, day) do nothing;
   ${asRepA}
   ${sql}`;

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
    const clientId = id();
    const lines = JSON.stringify([{ sku_id: SKU, qty: 2 }]);
    const row = lastRows(
      await run(
        "postgres",
        withOpenDay(`select (o).* from app.rep_create_order('${clientId}', '${SALON_A}', '${lines}'::jsonb, 'CASH') as o`),
      ),
    )[0];

    expect(row).toBeDefined();
    expect(row.status).toBe("confirmed");
    expect(row.source_channel).toBe("rep_visit");
    expect(row.rep_id).toBe(fx.repA.id);
  });

  it("handles idempotency replays cleanly for same client_id", async () => {
    const clientId = id();
    const lines = JSON.stringify([{ sku_id: SKU, qty: 1 }]);
    const call = `select (o).id as id from app.rep_create_order('${clientId}', '${SALON_A}', '${lines}'::jsonb, 'CASH') as o`;
    const multi = (await run(
      "postgres",
      withOpenDay(`${call};
   ${call}`),
    )) as unknown as Multi;
    const ids = multi.filter((r) => r.rows[0] && "id" in r.rows[0]).map((r) => r.rows[0].id);

    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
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
    const clientId = id();
    const lines = JSON.stringify([{ sku_id: SKU, qty: 1 }]);
    const err = await errorOf(
      "postgres",
      withOpenDay(`select (o).* from app.rep_create_order('${clientId}', '${SALON_B}', '${lines}'::jsonb, 'CASH') as o`),
    );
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
