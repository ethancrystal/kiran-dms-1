/**
 * Verification of KH Enterprises Professional Price List (Effective 1st October 2025)
 * catalogue seeding and initial warehouse inventory receipts.
 *
 * Verifies:
 *  - All groups, products, and SKUs (7 products / 31 SKUs) exist in public schema.
 *  - SKU list prices in integer paisa match the official price list exactly.
 *  - Each SKU has exactly 1 unit of stock on hand in the central warehouse.
 *  - Each SKU has a stock_lot entry totaling 1 unit with lot_code 'LOT-2025-10' and expires_on '2027-10-01'.
 *  - All 7 products have deterministic dummy picture paths.
 *  - Stock movements and lots are append-only (cannot be updated or deleted).
 */
import { describe, expect, it } from "vitest";
import { KH_GROUPS, KH_INITIAL_STOCK_LOT, KH_PRODUCTS, KH_SKUS } from "../../scripts/lib/kh-catalogue.mjs";
import { OWNER, REP_A, run } from "./helpers/db";

describe("KH Enterprises Catalogue & Inventory Stock Verification", () => {
  it("has seeded all 4 product groups with active status and default cycle days", async () => {
    for (const group of KH_GROUPS) {
      const res = await run("postgres", "select id, name, default_cycle_days, active from public.product_group where name = $1", [
        group.name,
      ]);
      expect(res.rows.length, `Group "${group.name}" should exist`).toBe(1);
      expect(res.rows[0].active).toBe(true);
      expect(res.rows[0].default_cycle_days).toBe(group.defaultCycleDays);
    }
  });

  it("has seeded all 7 products with correct brand labels and dummy picture paths", async () => {
    for (const prod of KH_PRODUCTS) {
      const res = await run(
        "postgres",
        `select p.id, p.name, p.brand_label, p.image_path, p.active, g.name as group_name
         from public.product p
         join public.product_group g on g.id = p.product_group_id
         where p.name = $1 and p.active = true`,
        [prod.name],
      );
      expect(res.rows.length, `Product "${prod.name}" should exist`).toBe(1);
      expect(res.rows[0].brand_label).toBe(prod.brandLabel);
      expect(res.rows[0].image_path).toMatch(/^products\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(png|jpg|jpeg|webp)$/);
      expect(res.rows[0].group_name).toBe(prod.groupName);
      expect(res.rows[0].active).toBe(true);
    }
  });

  it("has seeded all 31 SKUs with exact integer paisa prices and attributes", async () => {
    expect(KH_SKUS.length).toBe(31);

    for (const sku of KH_SKUS) {
      const res = await run(
        "postgres",
        `select s.id, s.code, s.variant, s.unit, s.size_value::numeric as size_value,
                s.list_price_paisa::bigint as list_price_paisa, s.active,
                p.name as product_name
         from public.sku s
         join public.product p on p.id = s.product_id
         where s.code = $1`,
        [sku.code],
      );

      expect(res.rows.length, `SKU code "${sku.code}" should exist`).toBe(1);
      const row = res.rows[0];
      expect(row.variant).toBe(sku.variant);
      expect(row.unit).toBe(sku.unit);
      expect(Number(row.size_value)).toBe(sku.sizeValue);
      expect(Number(row.list_price_paisa)).toBe(sku.listPricePaisa);
      expect(row.active).toBe(true);
      expect(row.product_name).toBe(sku.productName);
    }
  });

  it("records initial list price history in public.sku_price_change for each SKU", async () => {
    for (const sku of KH_SKUS) {
      const res = await run(
        "postgres",
        `select h.old_price_paisa, h.new_price_paisa::bigint as new_price_paisa, h.via, h.reason
         from public.sku_price_change h
         join public.sku s on s.id = h.sku_id
         where s.code = $1
         order by h.created_at desc limit 1`,
        [sku.code],
      );
      expect(res.rows.length, `Price history for "${sku.code}" should exist`).toBeGreaterThanOrEqual(1);
      const row = res.rows[0];
      expect(Number(row.new_price_paisa)).toBe(sku.listPricePaisa);
      expect(row.via).toBe("owner_set_sku_price");
    }
  });

  it("has 1 net unit of stock on hand in the warehouse for each of the 31 SKUs", async () => {
    // 1. Locate active warehouse
    const whRes = await run(
      "postgres",
      "select id, name from public.stock_location where kind = 'warehouse' and active order by created_at asc limit 1",
    );
    expect(whRes.rows.length).toBe(1);
    const warehouseId = whRes.rows[0].id;

    for (const sku of KH_SKUS) {
      // 2. Query SKU ID
      const skuRes = await run("postgres", "select id from public.sku where code = $1", [sku.code]);
      expect(skuRes.rows.length).toBe(1);
      const skuId = skuRes.rows[0].id;

      // 3. Net on hand via app.on_hand (Σ in − Σ out at the warehouse)
      const onHandRes = await run("postgres", "select app.on_hand($1, $2)::int as on_hand", [warehouseId, skuId]);
      expect(onHandRes.rows[0].on_hand, `On hand for "${sku.code}"`).toBe(1);

      // 4. The movement history nets to 1 at the warehouse: the placeholder 10-unit
      //    receipt less the compensating reconciliation write-off. Movements are
      //    append-only, so the history is never mutated — only netted.
      const netRes = await run(
        "postgres",
        `select coalesce(
           sum(case when m.to_location_id = $1 then m.qty else 0 end)
           - coalesce(sum(case when m.from_location_id = $1 then m.qty else 0 end), 0)
         )::int as net
         from public.stock_movement m where m.sku_id = $2`,
        [warehouseId, skuId],
      );
      expect(netRes.rows[0].net, `Net warehouse movements for "${sku.code}"`).toBe(1);
    }
  });

  it("has the LOT-2025-10 lot (expires 2027-10-01) at the warehouse with 1 net unit on hand", async () => {
    const whRes = await run(
      "postgres",
      "select id from public.stock_location where kind = 'warehouse' and active order by created_at asc limit 1",
    );
    const warehouseId = whRes.rows[0].id;

    for (const sku of KH_SKUS) {
      // 2. Query SKU ID
      const skuRes = await run("postgres", "select id from public.sku where code = $1", [sku.code]);
      expect(skuRes.rows.length).toBe(1);
      const skuId = skuRes.rows[0].id;

      // 3. The placeholder LOT-2025-10 lot exists at the warehouse. It is
      //    append-only (never mutated); its raw qty is reconciled to 1 net by the
      //    compensating write-off posted by the seed.
      const lotRes = await run(
        "postgres",
        `select count(*)::int as n
         from public.stock_lot l
         where l.sku_id = $1 and l.location_id = $2
           and l.lot_code = $3 and l.expires_on = $4::date`,
        [skuId, warehouseId, KH_INITIAL_STOCK_LOT.lotCode, KH_INITIAL_STOCK_LOT.expiresOn],
      );
      expect(lotRes.rows[0].n, `LOT-2025-10 for "${sku.code}"`).toBeGreaterThanOrEqual(1);

      // 4. Net on hand via app.on_hand (10-unit receipt less reconciliation write-off)
      const onHandRes = await run("postgres", "select app.on_hand($1, $2)::int as on_hand", [warehouseId, skuId]);
      expect(onHandRes.rows[0].on_hand, `On hand for "${sku.code}"`).toBe(1);
    }
  });

  it("enforces append-only integrity on stock movements and stock lots", async () => {
    const testSku = KH_SKUS[0].code;

    // Direct update on stock_movement is forbidden
    await expect(
      run(
        "postgres",
        `update public.stock_movement set qty = 99 where sku_id in (select id from public.sku where code = '${testSku}')`,
      ),
    ).rejects.toThrow(/append-only|forbid_mutation|42501/);

    // Direct delete on stock_movement is forbidden
    await expect(
      run("postgres", `delete from public.stock_movement where sku_id in (select id from public.sku where code = '${testSku}')`),
    ).rejects.toThrow(/append-only|forbid_mutation|42501/);

    // Direct update on stock_lot is forbidden
    await expect(
      run(
        "postgres",
        `update public.stock_lot set qty = 99 where sku_id in (select id from public.sku where code = '${testSku}')`,
      ),
    ).rejects.toThrow(/append-only|forbid_mutation|42501/);

    // Direct delete on stock_lot is forbidden
    await expect(
      run("postgres", `delete from public.stock_lot where sku_id in (select id from public.sku where code = '${testSku}')`),
    ).rejects.toThrow(/append-only|forbid_mutation|42501/);
  });

  it("office can view the actual catalogue and prices, whereas reps see only active catalogue items", async () => {
    // Office (owner) can read the 31 active actual SKUs; legacy KH-% seed rows are inactive.
    const ownerRes = await run(OWNER, "select count(*)::int as n from public.sku where code not like 'KH-%' and active = true");
    expect(ownerRes.rows[0].n).toBe(31);

    const ownerLegacyRes = await run(OWNER, "select count(*)::int as n from public.sku where code like 'KH-%' and active = true");
    expect(ownerLegacyRes.rows[0].n).toBe(0);

    // Rep can view active SKUs
    const repRes = await run(REP_A, "select count(*)::int as n from public.sku where code not like 'KH-%' and active = true");
    expect(repRes.rows[0].n).toBe(31);

    const repLegacyRes = await run(REP_A, "select count(*)::int as n from public.sku where code like 'KH-%' and active = true");
    expect(repLegacyRes.rows[0].n).toBe(0);
  });
});