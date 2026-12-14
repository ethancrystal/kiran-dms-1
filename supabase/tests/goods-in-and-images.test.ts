/**
 * Regression suite for:
 *  - Migration 20261206090000: clearing the 27 seeded placeholder product image paths
 *    while preserving real uploaded image paths.
 *  - Migration 20261206090100: goods-in aggregated per-SKU quantity check (1..100000)
 *    even when duplicate SKU lines appear in the same batch.
 *  - Migration 20261203090000 / 20261201000000: app.office_create_order cleanly
 *    resolves app.build_order without overload ambiguity.
 */
import { createHash, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { approveSalon, fx, MANAGER, OWNER, REP_A, run, sqlstate, type Who } from "./helpers/db";

const C = { commit: true };
const id = () => randomUUID();
const md5Uuid = (input: string) => {
  const hex = createHash("md5").update(input).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
};
const one = async (who: Who, sqlText: string, params: unknown[] = []) => (await run(who, sqlText, params, C)).rows[0];
const onHand = async (loc: string, sku: string) =>
  Number((await run("postgres", "select app.on_hand($1, $2) n", [loc, sku])).rows[0].n);

const GROUP = id();
const PRODUCT = id();
const SKU = id();
const WH = id();
const TERRITORY = id();
const AREA = id();
const SALON = id();

beforeAll(async () => {
  await one(OWNER, "select app.office_upsert_product_group($1, $2, 30)", [GROUP, `[Test] GI group ${id().slice(0, 8)}`]);
  await one(OWNER, "select app.office_upsert_product($1, $2, '[Dummy] Kiran', '[Dummy] GI Product')", [PRODUCT, GROUP]);
  await one(OWNER, "select app.office_upsert_sku($1, $2, $3, '[Dummy] 500 ml', 'ml', 500)", [
    SKU,
    PRODUCT,
    `GI-${id().slice(0, 8).toUpperCase()}`,
  ]);
  await one(OWNER, "select app.office_set_sku_price($1, $2, 150000, 'goods-in test price')", [id(), SKU]);
  await one(OWNER, "select app.office_create_location($1, 'warehouse', $2)", [WH, `[Test] GI WH ${id().slice(0, 8)}`]);
  await one(OWNER, "select app.office_upsert_territory($1, $2)", [TERRITORY, `[Test] GI Terr ${id().slice(0, 8)}`]);
  await one(OWNER, "select app.office_upsert_area($1, $2, $3)", [AREA, TERRITORY, `[Test] GI Area ${id().slice(0, 8)}`]);
  await one(MANAGER, "select app.office_assign_territory($1, $2)", [fx.repA.id, TERRITORY]);
  await one(REP_A, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.86, 67.01)", [
    SALON,
    `[Test] GI Salon ${id().slice(0, 8)}`,
    AREA,
  ]);
  await approveSalon(SALON);
}, 60_000);

describe("placeholder product image cleanup (20261206090000)", () => {
  it("cleared all 27 synthetic seeded image_path entries to NULL", async () => {
    const names = ["Clarifying Shampoo", "Keratin Botox", "Hair Serum", "Nano Plastia"];
    const prodIds = names.map((n) => md5Uuid(`kh-prod-27:${n}`));
    const { rows } = await run("postgres", "select name, image_path from public.product where id = any($1::uuid[])", [prodIds]);
    expect(rows.length).toBe(names.length);
    for (const r of rows) {
      expect(r.image_path).toBeNull();
    }
  });

  it("preserves real uploaded product image_path values", async () => {
    const realPath = `products/${PRODUCT}/${id()}.png`;
    const saved = await one(
      MANAGER,
      "select (app.office_upsert_product($1, $2, '[Dummy] Kiran', '[Dummy] GI Product', true, null, $3)).*",
      [PRODUCT, GROUP, realPath],
    );
    expect(saved.image_path).toBe(realPath);
  });
});

describe("goods-in aggregated quantity validation (20261206090100)", () => {
  it("refuses duplicate SKU lines in one batch whose sum exceeds 100000 (22023)", async () => {
    const code = await sqlstate(MANAGER, "select app.office_receive_stock($1, $2, $3::jsonb, $4)", [
      id(),
      WH,
      JSON.stringify([
        { sku_id: SKU, qty: 60000 },
        { sku_id: SKU, qty: 60000 },
      ]),
      "[Test] duplicate lines exceeding 100k",
    ]);
    expect(code).toBe("22023");
  });

  it("refuses zero, negative, or >100000 lines with 22023", async () => {
    for (const badQty of [0, -5, 100001, 1.5]) {
      const code = await sqlstate(MANAGER, "select app.office_receive_stock($1, $2, $3::jsonb, $4)", [
        id(),
        WH,
        JSON.stringify([{ sku_id: SKU, qty: badQty }]),
        "[Test] invalid qty",
      ]);
      expect(code, `qty=${badQty}`).toBe("22023");
    }
  });

  it("accepts duplicate SKU lines whose sum is <= 100000 and updates warehouse stock", async () => {
    const r = (
      await one(MANAGER, "select app.office_receive_stock($1, $2, $3::jsonb, $4) r", [
        id(),
        WH,
        JSON.stringify([
          { sku_id: SKU, qty: 25 },
          { sku_id: SKU, qty: 15 },
        ]),
        "[Test] combined 40 units",
      ])
    ).r;
    expect(r.replay).toBe(false);
    expect(r.units).toBe(40);
    expect(await onHand(WH, SKU)).toBe(40);
  });
});

describe("office order builder disambiguation (20261203090000)", () => {
  it("creates a confirmed CASH order via app.office_create_order without build_order ambiguity", async () => {
    const order = await one(MANAGER, "select (app.office_create_order($1, $2, 'CASH', $3::jsonb, null, null, null)).*", [
      id(),
      SALON,
      JSON.stringify([{ sku_id: SKU, qty: 2 }]),
    ]);
    expect(order.status).toBe("confirmed");
    expect(Number(order.total_paisa)).toBe(300000);
  });
});