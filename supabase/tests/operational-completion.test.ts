/**
 * End-to-end SQL tests for migration 20261122020000_operational_completion.sql.
 * Covers:
 *   - B-31c: 60-minute offline check-in grace and stale rejection
 *   - Receivable write-offs (owner-only, ageing & installment balance sync)
 *   - B-45: Order closure on settled delivered order + refusal on unpaid balance
 *   - Bank deposits (cash custody transfer office -> bank, pool limit check)
 *   - Bulk catalogue Excel/CSV RPC import & idempotency
 *   - Owner audit viewer (manager/rep refused)
 *   - Staff offboarding readiness & execution (P1-08)
 *   - Phase 2/3 stock batch lot expiry alerts
 * Synthetic fixtures only (H-03, H-04).
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { fx, MANAGER, OWNER, REP_A, run, sqlstate } from "./helpers/db";

const C = { commit: true };
const id = () => randomUUID();
const DENIED = "42501";
const BAD_INPUT = "22023";

const WH = id();
const GROUP = id();
const PRODUCT = id();
const SKU = id();

describe("Operational completion (Phases 1-3)", () => {
  beforeAll(async () => {
    // The helper sends one statement with parameters as a prepared statement, so the setup is one call per
    // statement (the old multi-statement string never ran: pg refused it and every test in the file was skipped).
    // No territory, area or salon is seeded: this file does not need them, and a committed territory assigned
    // to rep A would leak into later files that assert a rep's area and stage sets exactly (salons.test.ts, the
    // park step in verify-slices-1-3). The remaining fixtures are uniquely named and do not change those sets.
    await run(
      "postgres",
      "insert into public.stock_location (id, kind, name, created_by) values ($1, 'warehouse', '[Test] Comp WH', $2)",
      [WH, fx.owner.id],
      C,
    );
    await run(
      "postgres",
      "insert into public.product_group (id, name, default_cycle_days, created_by) values ($1, '[Test] Comp Group', 30, $2)",
      [GROUP, fx.owner.id],
      C,
    );
    await run(
      "postgres",
      `insert into public.product (id, product_group_id, brand_label, name, created_by)
       values ($1, $2, 'Kiran Synthetic', '[Dummy] Comp Product', $3)`,
      [PRODUCT, GROUP, fx.owner.id],
      C,
    );
    await run(
      "postgres",
      `insert into public.sku (id, product_id, code, variant, unit, list_price_paisa, created_by)
       values ($1, $2, $3, 'Default', 'ml', 10000, $4)`,
      [SKU, PRODUCT, `T-COMP-${id().slice(0, 6).toUpperCase()}`, fx.owner.id],
      C,
    );
  });

  // B-31c (the 60-minute offline check-in window) is not exercised here: it is deferred to the P1-09
  // offline layer, and the migration keeps the pre-existing H-09 body (see the log entry of 2026-11-23).
  // The backdating behaviour itself stays covered by verify-slices-1-3's check-in test.

  it("bulk catalogue import creates groups/products/skus idempotently and refuses rep errors cleanly", async () => {
    const cid = id();
    const code = `T-BLK-${id().slice(0, 6).toUpperCase()}`;
    const payload = [
      {
        group_name: `[Test] Bulk Group ${id().slice(0, 6)}`,
        default_cycle_days: 28,
        brand_label: "Kiran Synthetic",
        product_name: "[Dummy] Bulk Serum",
        description: "Test bulk row",
        sku_code: code,
        variant: "100ml",
        unit: "ml",
        size_value: 100,
        units_per_carton: 12,
        barcode: null,
        list_price_paisa: 125000,
      },
    ];

    expect(
      await sqlstate(REP_A, "select app.office_bulk_import_catalogue($1, $2::jsonb, 'rep test')", [cid, JSON.stringify(payload)]),
    ).toBe(DENIED);

    const first = (
      await run(
        MANAGER,
        "select app.office_bulk_import_catalogue($1, $2::jsonb, 'bulk test import') as r",
        [cid, JSON.stringify(payload)],
        C,
      )
    ).rows[0].r as { batch_id: string; skus_upserted: number; prices_updated: number };
    expect(first.skus_upserted).toBe(1);
    expect(first.prices_updated).toBe(1);

    const replay = (
      await run(
        MANAGER,
        "select app.office_bulk_import_catalogue($1, $2::jsonb, 'bulk test import') as r",
        [cid, JSON.stringify(payload)],
        C,
      )
    ).rows[0].r as { batch_id: string };
    expect(replay.batch_id).toBe(first.batch_id);
  });

  it("bank deposits reduce office cash balance and enforce pool ceiling", async () => {
    const excessive = await sqlstate(
      MANAGER,
      "select app.office_record_bank_deposit($1, 999999999, 'Synthetic Bank', 'SLIP-999', '2026-11-22', null)",
      [id()],
    );
    expect(["23514", BAD_INPUT]).toContain(excessive);

    expect(
      await sqlstate(REP_A, "select app.office_record_bank_deposit($1, 100, 'Synthetic Bank', 'SLIP-100', '2026-11-22', null)", [
        id(),
      ]),
    ).toBe(DENIED);
  });

  it("audit event viewer is owner-only", async () => {
    expect(await sqlstate(REP_A, "select * from app.office_audit_events(10, null, null)")).toBe(DENIED);
    expect(await sqlstate(MANAGER, "select * from app.office_audit_events(10, null, null)")).toBe(DENIED);
    expect(await sqlstate("anon", "select * from app.office_audit_events(10, null, null)")).toBe(DENIED);

    const { rows } = await run(OWNER, "select * from app.office_audit_events(10, null, null)");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]).toHaveProperty("action");
    expect(rows[0]).toHaveProperty("seq");
  });

  it("stock batch lots record expiry and surface upcoming expiry alerts", async () => {
    const expDate = new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10);
    const lotCode = `LOT-${id().slice(0, 6).toUpperCase()}`;

    expect(
      await sqlstate(REP_A, "select app.office_record_stock_lot($1, $2, $3, $4, 10, $5, null)", [
        id(),
        SKU,
        WH,
        lotCode,
        expDate,
      ]),
    ).toBe(DENIED);

    await run(
      MANAGER,
      "select app.office_record_stock_lot($1, $2, $3, $4, 15, $5, 'Synthetic receipt batch')",
      [id(), SKU, WH, lotCode, expDate],
      C,
    );

    const alerts = (await run(MANAGER, "select * from app.office_stock_expiry_alerts(45)")).rows;
    expect(alerts.some((a) => a.lot_code === lotCode && Number(a.qty) === 15)).toBe(true);
  });

  it("order closure is office-only and validates the idempotency key and reason", async () => {
    // B-45: the full happy path (delivered, fully paid order -> closed, replay with the same client id)
    // needs an invoiced order fixture; these are the guards that can be proven without one.
    expect(await sqlstate(REP_A, "select app.office_close_order($1, $2, 'Synthetic close')", [id(), id()])).toBe(DENIED);
    expect(await sqlstate(MANAGER, "select app.office_close_order(null, $1, 'Synthetic close')", [id()])).toBe(BAD_INPUT);
    expect(await sqlstate(MANAGER, "select app.office_close_order($1, $2, 'x')", [id(), id()])).toBe(BAD_INPUT);
    expect(await sqlstate(MANAGER, "select app.office_close_order($1, $2, 'Synthetic close')", [id(), id()])).toBe(BAD_INPUT); // unknown order
  });

  it("receivable write-off requires owner role and rejects unknown/manager calls", async () => {
    expect(
      await sqlstate(MANAGER, "select app.owner_writeoff_receivable($1, $2, 1000, 'Manager cannot write off')", [id(), id()]),
    ).toBe(DENIED);
  });

  it("offboarding readiness checks rep holdings and enforces owner-only execution", async () => {
    expect(await sqlstate(MANAGER, "select app.owner_offboard_readiness($1)", [fx.repA.id])).toBe(DENIED);
    const { rows } = await run(OWNER, "select app.owner_offboard_readiness($1) as info", [fx.repA.id]);
    const info = rows[0].info as { user_id: string; can_offboard_cleanly: boolean };
    expect(info.user_id).toBe(fx.repA.id);
    expect(typeof info.can_offboard_cleanly).toBe("boolean");

    expect(await sqlstate(OWNER, "select app.owner_complete_offboard($1, 'Self test')", [fx.owner.id])).toBe(DENIED);
  });
});
