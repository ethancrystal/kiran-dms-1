/**
 * Wave 4 acceptance database tests:
 *  - DEM-02: Automatic delivery_shortfall logging inside app.finalise_delivery on partial delivery
 *  - INV-11: Route-linked rep bag load preview & propose + bag_load_shortfall capture (20261209120000)
 *  - RPT-02: Multi-dimensional sales breakdown (app.office_sales_breakdown, integer paisa)
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { approveSalon, fx, MANAGER, OWNER, REP_A, run, sqlstate, type Who } from "./helpers/db";
import { signOrderSql } from "./helpers/submit-approve";

const C = { commit: true };
const id = () => randomUUID();
const tag = () => randomUUID().slice(0, 8);
const one = async (who: Who, sql: string, params: unknown[] = []) => (await run(who, sql, params, C)).rows[0];

const T_W4 = id();
const AREA_W4 = id();
const SALON_W4 = id();
const GROUP_W4 = id();
const PRODUCT_W4 = id();
const SKU_1 = id(); // Rs 1,000
const SKU_2 = id(); // Rs 500
const WH = id();

let bagId: string;
let orderWhId: string;
let orderBagId: string;

describe("Wave 4 features: DEM-02 auto-shortfall, INV-11 route bag loading, RPT-02 sales breakdowns", () => {
  beforeAll(async () => {
    await one(MANAGER, "select app.office_upsert_territory($1, $2)", [T_W4, `[Test] Wave4 Terr ${tag()}`]);
    await one(MANAGER, "select app.office_upsert_area($1, $2, $3)", [AREA_W4, T_W4, `[Test] Wave4 Area ${tag()}`]);
    await one(MANAGER, "select app.office_assign_territory($1, $2)", [fx.repA.id, T_W4]);

    await one(REP_A, "select app.create_salon($1, $2, 'bridal_studio', $3, 'map_pin', null, 24.9, 67.1)", [
      SALON_W4,
      `[Test] Wave4 Bridal ${tag()}`,
      AREA_W4,
    ]);
    await approveSalon(SALON_W4);

    await one(MANAGER, "select app.office_upsert_product_group($1, $2, 21)", [GROUP_W4, `[Test] Wave4 Group ${tag()}`]);
    await one(MANAGER, "select app.office_upsert_product($1, $2, '[Dummy] Kiran', '[Dummy] Wave4 Serum')", [
      PRODUCT_W4,
      GROUP_W4,
    ]);
    await one(MANAGER, "select app.office_upsert_sku($1, $2, $3, '[Dummy] 100ml', 'ml', 100)", [
      SKU_1,
      PRODUCT_W4,
      `W4-A-${tag().toUpperCase()}`,
    ]);
    await one(MANAGER, "select app.office_upsert_sku($1, $2, $3, '[Dummy] 50ml', 'ml', 50)", [
      SKU_2,
      PRODUCT_W4,
      `W4-B-${tag().toUpperCase()}`,
    ]);
    await one(OWNER, "select app.owner_set_sku_price($1, 100000, 'wave4 test price')", [SKU_1]);
    await one(OWNER, "select app.owner_set_sku_price($1, 50000, 'wave4 test price')", [SKU_2]);

    await one(MANAGER, "select app.office_create_location($1, 'warehouse', $2)", [WH, `[Test] Wave4 Hub ${tag()}`]);
    const existingBag = await one(
      "postgres",
      "select id from public.stock_location where kind = 'rep_bag' and owner_user_id = $1 limit 1",
      [fx.repA.id],
    );
    if (existingBag?.id) {
      bagId = existingBag.id as string;
      await one(OWNER, "select app.owner_set_bag_limit($1, 50000000, 'wave4 test baseline')", [bagId]);
    } else {
      bagId = id();
      await one(OWNER, "select app.office_create_location($1, 'rep_bag', '[Test] Wave4 Bag', $2, 50000000)", [bagId, fx.repA.id]);
    }

    // Seed warehouse stock: 25 units of SKU_1, 3 units of SKU_2 (intentionally short for SKU_2 bag load!)
    await one(
      "postgres",
      `insert into public.stock_movement (client_id, sku_id, qty, to_location_id, kind, actor_id)
       values (gen_random_uuid(), $1, 25, $3, 'receipt', $4),
              (gen_random_uuid(), $2, 3,  $3, 'receipt', $4)`,
      [SKU_1, SKU_2, WH, fx.manager.id],
    );

    // Warehouse order (10 units of SKU_1) for DEM-02 partial delivery & RPT-02 breakdown
    const ocWh = id();
    const resWh = await one(MANAGER, "select (app.office_create_order($1, $2, 'CASH', $3::jsonb, null)).id id", [
      ocWh,
      SALON_W4,
      JSON.stringify([{ sku_id: SKU_1, qty: 10 }]),
    ]);
    orderWhId = resWh.id as string;

    // Rep-bag order assigned to Rep A (5 units SKU_1, 8 units SKU_2) for INV-11 preview & route bag load
    const ocBag = id();
    const resBag = await one(MANAGER, "select (app.office_create_order($1, $2, 'CASH', $3::jsonb, $4)).id id", [
      ocBag,
      SALON_W4,
      JSON.stringify([
        { sku_id: SKU_1, qty: 5 },
        { sku_id: SKU_2, qty: 8 },
      ]),
      fx.repA.id,
    ]);
    orderBagId = resBag.id as string;
  });

  afterAll(async () => {
    await one(MANAGER, "select app.office_end_territory($1, $2, 'wave4 tests done')", [fx.repA.id, T_W4]);
  });

  it("DEM-02: partial office delivery auto-logs delivery_shortfall in public.demand_signal", async () => {
    const partialLines = JSON.stringify([{ sku_id: SKU_1, qty: 6 }]);
    const deliverClientId = id();

    const multi = (await run(
      MANAGER,
      `${signOrderSql(deliverClientId, `'${orderWhId}'`, `'${partialLines}'::jsonb`)}
       select (app.office_deliver('${deliverClientId}', '${orderWhId}', '${WH}', '[Test] Counter Receiver', '${partialLines}'::jsonb, 24.9, 67.1)).*;`,
      [],
      C,
    )) as unknown as Array<{ rows: Array<Record<string, unknown>> }>;
    const inv = multi.at(-1)?.rows[0];
    expect(Number(inv?.total_paisa)).toBe(600_000);

    const signals = await run(
      "postgres",
      `select ds.qty, ds.source::text, ds.reason::text, ds.outcome::text, ds.sku_id, ds.salon_id
         from public.demand_signal ds
         join public.delivery d on d.id = ds.source_id
        where d.client_id = $1`,
      [deliverClientId],
    );
    expect(signals.rows).toHaveLength(1);
    expect(signals.rows[0].qty).toBe(4);
    expect(signals.rows[0].source).toBe("delivery_shortfall");
    expect(signals.rows[0].sku_id).toBe(SKU_1);
    expect(signals.rows[0].salon_id).toBe(SALON_W4);
  });

  it("RPT-02: office_sales_breakdown returns integer paisa breakdowns by territory, product, salon_type, and plan", async () => {
    const res = await run(MANAGER, "select app.office_sales_breakdown() as b", [], C);
    const b = res.rows[0].b as {
      summary: { invoice_count: number; total_sales_paisa: number };
      by_territory: Array<{ territory_id: string; invoice_count: number; total_sales_paisa: number }>;
      by_product: Array<{ sku_id: string; units_sold: number; total_sales_paisa: number }>;
      by_salon_type: Array<{ salon_type: string; total_sales_paisa: number }>;
      by_plan: Array<{ plan: string; total_sales_paisa: number }>;
    };

    expect(b.summary.invoice_count).toBeGreaterThanOrEqual(1);
    expect(Number(b.summary.total_sales_paisa)).toBeGreaterThanOrEqual(600_000);

    const terr = b.by_territory.find((t) => t.territory_id === T_W4);
    expect(terr).toBeDefined();
    expect(Number(terr?.total_sales_paisa)).toBe(600_000);

    const prod = b.by_product.find((p) => p.sku_id === SKU_1);
    expect(prod).toBeDefined();
    expect(prod?.units_sold).toBeGreaterThanOrEqual(6);

    const bridal = b.by_salon_type.find((s) => s.salon_type === "bridal_studio");
    expect(Number(bridal?.total_sales_paisa)).toBeGreaterThanOrEqual(600_000);

    const cash = b.by_plan.find((p) => p.plan === "CASH");
    expect(Number(cash?.total_sales_paisa)).toBeGreaterThanOrEqual(600_000);

    expect(await sqlstate(MANAGER, "select app.office_sales_breakdown('2026-12-20'::date, '2026-12-10'::date)")).toBe("22023");
    expect(await sqlstate(REP_A, "select app.office_sales_breakdown()")).toBe("42501");
  });

  it("INV-11: route bag preview calculates demand and propose_route_bag_load issues available stock + logs shortfalls", async () => {
    const prevRow = await one(MANAGER, "select app.office_route_bag_preview($1) as p", [fx.repA.id]);
    const preview = prevRow.p as {
      bag_id: string;
      lines: Array<{ sku_id: string; route_demand_qty: number; suggested_load_qty: number }>;
    };
    expect(preview.bag_id).toBe(bagId);
    const line1 = preview.lines.find((l) => l.sku_id === SKU_1);
    const line2 = preview.lines.find((l) => l.sku_id === SKU_2);
    expect(line1?.route_demand_qty).toBe(5);
    expect(line2?.route_demand_qty).toBe(8);

    const clientKey = id();
    const proposeRow = await one(
      MANAGER,
      "select app.office_propose_route_bag_load($1, $2, $3, null, 'morning route load') as r",
      [clientKey, WH, fx.repA.id],
    );
    const result = proposeRow.r as {
      stock_issue_id: string;
      lines_count: number;
      shortfall_lines: Array<{ sku_id: string; needed_qty: number; issued_qty: number; shortfall_qty: number }>;
      replay: boolean;
    };
    expect(result.replay).toBe(false);
    expect(result.lines_count).toBeGreaterThanOrEqual(2);

    // SKU_2 needed 8 - 0 on_hand vs warehouse only had 3 -> shortfall 5 recorded automatically!
    const sf2 = result.shortfall_lines.find((s) => s.sku_id === SKU_2);
    expect(sf2).toBeDefined();
    expect(sf2?.issued_qty).toBe(3);
    expect(sf2?.shortfall_qty).toBe(5);

    const sig = await run(
      "postgres",
      "select qty, source::text, reason::text from public.demand_signal where source_id = $1 and sku_id = $2",
      [result.stock_issue_id, SKU_2],
    );
    expect(sig.rows).toHaveLength(1);
    expect(sig.rows[0].qty).toBe(5);
    expect(sig.rows[0].source).toBe("bag_load_shortfall");
    expect(sig.rows[0].reason).toBe("supply_short");

    // Idempotent replay
    const replayRow = await one(
      MANAGER,
      "select app.office_propose_route_bag_load($1, $2, $3, null, 'morning route load') as r",
      [clientKey, WH, fx.repA.id],
    );
    expect((replayRow.r as { stock_issue_id: string; replay: boolean }).stock_issue_id).toBe(result.stock_issue_id);
    expect((replayRow.r as { replay: boolean }).replay).toBe(true);

    // Rep refused
    expect(await sqlstate(REP_A, "select app.office_route_bag_preview($1)", [fx.repA.id])).toBe("42501");
    expect(await sqlstate(REP_A, "select app.office_propose_route_bag_load($1, $2, $3)", [id(), WH, fx.repA.id])).toBe("42501");

    // Suppress unused variable warning while documenting bag order fixture
    expect(orderBagId).toBeTruthy();
  });
});