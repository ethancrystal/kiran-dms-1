/**
 * Safe Stock Visibility & Restock Suggestions (INV-07, INV-12):
 * migration 20261128170000_safe_stock_restock_suggestions.sql
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { fx, MANAGER, OWNER, REP_A, run, sqlstate, type Who } from "./helpers/db";

const C = { commit: true };
const id = () => randomUUID();
const code = () => `STK-${randomUUID().slice(0, 8).toUpperCase()}`;

const GROUP = id();
const PRODUCT = id();
const SKU_HEALTHY = id();
const SKU_LOW = id();
const SKU_OUT = id();
const WH1 = id();
const WH2 = id();
const QUAR = id();

const one = async (who: Who, sql: string, params: unknown[] = []) => (await run(who, sql, params, C)).rows[0];
const all = async (who: Who, sql: string, params: unknown[] = []) => (await run(who, sql, params, C)).rows;

beforeAll(async () => {
  // Create test product group, product, and SKUs
  await one(MANAGER, "select app.office_upsert_product_group($1, $2, 30)", [GROUP, `[Test] Safe Stock Group ${code()}`]);
  await one(MANAGER, "select app.office_upsert_product($1, $2, '[Dummy] Kiran Safe', '[Dummy] Safe Stock Product')", [
    PRODUCT,
    GROUP,
  ]);

  await one(MANAGER, "select app.office_upsert_sku($1, $2, $3, '100ml', 'ml', 100)", [SKU_HEALTHY, PRODUCT, code()]);
  await one(MANAGER, "select app.office_upsert_sku($1, $2, $3, '200ml', 'ml', 200)", [SKU_LOW, PRODUCT, code()]);
  await one(MANAGER, "select app.office_upsert_sku($1, $2, $3, '500ml', 'ml', 500)", [SKU_OUT, PRODUCT, code()]);

  await one(OWNER, "select app.owner_set_sku_price($1, 150000, 'safe stock price')", [SKU_HEALTHY]);
  await one(OWNER, "select app.owner_set_sku_price($1, 250000, 'safe stock price')", [SKU_LOW]);
  await one(OWNER, "select app.owner_set_sku_price($1, 500000, 'safe stock price')", [SKU_OUT]);

  // Create active warehouses and quarantine
  await one(MANAGER, "select app.office_create_location($1, 'warehouse', '[Test] Central WH')", [WH1]);
  await one(MANAGER, "select app.office_create_location($1, 'warehouse', '[Test] North WH')", [WH2]);
  await one(MANAGER, "select app.office_create_location($1, 'quarantine', '[Test] Safe Quarantine')", [QUAR]);

  // Receive stock:
  // SKU_HEALTHY: 100 units in WH1
  await one(OWNER, "select app.office_receive_stock($1, $2, $3, $4, current_date, null)", [
    id(),
    WH1,
    JSON.stringify([{ sku_id: SKU_HEALTHY, qty: 100 }]),
    "Supplier 1",
  ]);

  // SKU_LOW: 10 units in WH1, plus record 50 units sold/issued historically
  await one(OWNER, "select app.office_receive_stock($1, $2, $3, $4, current_date, null)", [
    id(),
    WH1,
    JSON.stringify([{ sku_id: SKU_LOW, qty: 60 }]),
    "Supplier 1",
  ]);
  // Move 50 units out as issue/sale
  await one(
    "postgres",
    `
    insert into public.stock_movement (client_id, sku_id, qty, from_location_id, kind, source_type, source_id, reason, actor_id, created_at)
    values ($1, $2, 50, $3, 'sale', 'sales_order', $4, 'historical sales', $5, now() - interval '5 days')
  `,
    [id(), SKU_LOW, WH1, id(), fx.repA.id],
  );

  // SKU_OUT: 0 units received (stays at 0)
});

describe("P2-05: Safe Stock Visibility & Restock Suggestions (INV-07, INV-12)", () => {
  it("office configures manual safety stock policy (reorder point, safety buffer, lead time, target stock)", async () => {
    const policy = await one(MANAGER, "select * from app.office_set_sku_safety_policy($1, $2, $3, $4, $5, $6, $7)", [
      SKU_HEALTHY,
      20,
      10,
      14,
      7,
      50,
      "manual",
    ]);

    expect(policy.sku_id).toBe(SKU_HEALTHY);
    expect(policy.reorder_point).toBe(20);
    expect(policy.safety_stock_units).toBe(10);
    expect(policy.lead_time_days).toBe(14);
    expect(policy.review_period_days).toBe(7);
    expect(policy.target_qty).toBe(50);
    expect(policy.method).toBe("manual");

    // Also set policy for SKU_LOW (reorder point 15, safety 5, target 40)
    await one(OWNER, "select * from app.office_set_sku_safety_policy($1, $2, $3, $4, $5, $6, $7)", [
      SKU_LOW,
      15,
      5,
      7,
      7,
      40,
      "manual",
    ]);

    // Also set policy for SKU_OUT (reorder point 25, safety 10, target 60)
    await one(OWNER, "select * from app.office_set_sku_safety_policy($1, $2, $3, $4, $5, $6, $7)", [
      SKU_OUT,
      25,
      10,
      10,
      7,
      60,
      "manual",
    ]);
  });

  it("safety policy input validation and role barriers", async () => {
    // Rep cannot set policy (42501)
    expect(await sqlstate(REP_A, "select app.office_set_sku_safety_policy($1, 10)", [SKU_HEALTHY])).toBe("42501");

    // Target stock < reorder point refused
    expect(
      await sqlstate(MANAGER, "select app.office_set_sku_safety_policy($1, 50, 10, 7, 7, 30, 'manual')", [SKU_HEALTHY]),
    ).toBe("42501");

    // Negative reorder point refused
    expect(await sqlstate(MANAGER, "select app.office_set_sku_safety_policy($1, -5)", [SKU_HEALTHY])).toBe("42501");
  });

  it("statistical reorder computation analyzes sales velocity and unconstrained demand", async () => {
    // Record lost demand signal for SKU_OUT (15 units lost demand)
    await one(REP_A, "select app.record_demand($1, $2, null, 15, 'out_of_stock', null, now())", [id(), SKU_OUT]);

    // Compute simulation without applying
    const sim = await all(MANAGER, "select * from app.office_compute_safety_stock_and_reorder(28, 7, 1.65, false)");
    expect(sim.length).toBeGreaterThan(0);
    const outRow = sim.find((r) => r.sku_id === SKU_OUT);
    expect(outRow).toBeDefined();
    expect(Number(outRow?.total_demand)).toBeGreaterThanOrEqual(15);
    expect(outRow?.applied).toBe(false);

    // Compute and apply
    const applied = await all(OWNER, "select * from app.office_compute_safety_stock_and_reorder(28, 7, 1.65, true)");
    const appliedOut = applied.find((r) => r.sku_id === SKU_OUT);
    expect(appliedOut?.applied).toBe(true);

    // Verify reorder_rule is now computed
    const rule = await one(MANAGER, "select * from public.reorder_rule where sku_id = $1", [SKU_OUT]);
    expect(rule.method).toBe("computed");
    expect(rule.last_computed_at).not.toBeNull();
  });

  it("app.office_stock_health provides accurate stock classification and restock recommendations", async () => {
    const health = await all(MANAGER, "select * from app.office_stock_health(28)");

    const hHealthy = health.find((r) => r.sku_id === SKU_HEALTHY);
    expect(hHealthy).toBeDefined();
    expect(Number(hHealthy?.warehouse_on_hand)).toBe(100);
    expect(hHealthy?.health_status).toBe("healthy");
    expect(Number(hHealthy?.suggested_restock_qty)).toBe(0);

    const hLow = health.find((r) => r.sku_id === SKU_LOW);
    expect(hLow).toBeDefined();
    expect(Number(hLow?.warehouse_on_hand)).toBe(10);
    // On hand 10 <= safety buffer (11) computed from sales velocity -> critical
    expect(hLow?.health_status).toBe("critical");
    expect(Number(hLow?.suggested_restock_qty)).toBeGreaterThan(0);

    const hOut = health.find((r) => r.sku_id === SKU_OUT);
    expect(hOut).toBeDefined();
    expect(Number(hOut?.total_on_hand)).toBe(0);
    expect(hOut?.health_status).toBe("stockout");
    expect(Number(hOut?.suggested_restock_qty)).toBeGreaterThan(0);
  });

  it("app.rep_catalogue_availability exposes only boolean availability and permitted product fields (INV-12)", async () => {
    const repCatalog = await all(REP_A, "select * from app.rep_catalogue_availability()");
    expect(repCatalog.length).toBeGreaterThanOrEqual(3);

    const healthyItem = repCatalog.find((r) => r.sku_id === SKU_HEALTHY);
    expect(healthyItem).toBeDefined();
    expect(healthyItem?.in_stock).toBe(true);
    expect(healthyItem?.available_units).toBeUndefined();
    expect(healthyItem?.is_low_stock).toBeUndefined();
    // Ensure no location_id, supplier, or cost fields exist on the result
    expect((healthyItem as Record<string, unknown> | undefined)?.cost_paisa).toBeUndefined();
    expect((healthyItem as Record<string, unknown> | undefined)?.supplier_id).toBeUndefined();
    expect((healthyItem as Record<string, unknown> | undefined)?.location_id).toBeUndefined();

    const lowItem = repCatalog.find((r) => r.sku_id === SKU_LOW);
    expect(lowItem).toBeDefined();
    expect(lowItem?.in_stock).toBe(true);
    expect(lowItem?.available_units).toBeUndefined();
    expect(lowItem?.is_low_stock).toBeUndefined();

    const outItem = repCatalog.find((r) => r.sku_id === SKU_OUT);
    expect(outItem).toBeDefined();
    expect(outItem?.in_stock).toBe(false);
    expect(outItem?.available_units).toBeUndefined();
    expect(Object.keys(healthyItem ?? {}).sort()).toEqual([
      "brand_label",
      "code",
      "group_name",
      "in_stock",
      "list_price_paisa",
      "product_name",
      "size_value",
      "sku_id",
      "unit",
      "variant",
    ]);
    expect(outItem?.available_units).toBeUndefined();

    // Anon cannot query availability (42501)
    expect(await sqlstate("anon", "select * from app.rep_catalogue_availability()")).toBe("42501");
  });
});
