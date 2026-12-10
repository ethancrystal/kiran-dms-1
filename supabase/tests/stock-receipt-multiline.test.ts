/**
 * A receipt batch with more than one line (INV-03, H-08): migration 20261122120000.
 *
 * The sheet import's browser journey found the defect (CI runs 45017685173 and 45020070574):
 * the batch's single-use index was on source_id alone, so a batch with two or more SKUs hit it
 * on its second line and the function reported the whole batch as a replay with nothing landed.
 * This file proves the fixed behaviour: every line of a multi-line batch lands, a replayed batch
 * changes nothing, a different batch may reuse a SKU, and a rep is refused.
 *
 * One persona per transaction, fresh ids, synthetic values only.
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { MANAGER, REP_A, run, sqlstate, type Who } from "./helpers/db";

const C = { commit: true };
const id = () => randomUUID();

const GROUP = id(),
  PRODUCT = id(),
  S1 = id(),
  S2 = id(),
  WH = id();
const BATCH = id();

const one = async (who: Who, sqlText: string, params: unknown[] = []) => (await run(who, sqlText, params, C)).rows[0];
const onHand = async (loc: string, sku: string) =>
  Number((await run("postgres", "select app.on_hand($1, $2) n", [loc, sku])).rows[0].n);

beforeAll(async () => {
  await one(MANAGER, "select app.office_upsert_product_group($1, $2, 30)", [GROUP, `[Test] multiline group ${id()}`]);
  await one(MANAGER, "select app.office_upsert_product($1, $2, '[Dummy] Kiran', '[Dummy] Sheet colour')", [PRODUCT, GROUP]);
  await one(MANAGER, "select app.office_upsert_sku($1, $2, $3, '[Dummy] Regular', 'ml', 400)", [
    S1,
    PRODUCT,
    `T-${id().slice(0, 8).toUpperCase()}`,
  ]);
  await one(MANAGER, "select app.office_upsert_sku($1, $2, $3, '[Dummy] Regular', 'ml', 200)", [
    S2,
    PRODUCT,
    `T-${id().slice(0, 8).toUpperCase()}`,
  ]);
  await one(MANAGER, "select app.office_create_location($1, 'warehouse', $2)", [WH, `[Test] multiline warehouse ${id()}`]);
}, 60_000);

describe("a receipt batch with several lines (the sheet import's shape)", () => {
  it("lands every line of a two-SKU batch into the warehouse", async () => {
    const r = (
      await one(MANAGER, "select app.office_receive_stock($1, $2, $3, $4, current_date, $5) r", [
        BATCH,
        WH,
        JSON.stringify([
          { sku_id: S1, qty: 12 },
          { sku_id: S2, qty: 6 },
        ]),
        "Supplier 1",
        null,
      ])
    ).r;
    expect(r.replay).toBe(false);
    expect(r.lines).toBe(2);
    expect(r.units).toBe(18);
    expect(await onHand(WH, S1)).toBe(12);
    expect(await onHand(WH, S2)).toBe(6);
  });

  it("a replay of the same batch is reported and changes nothing (H-08)", async () => {
    const r = (
      await one(MANAGER, "select app.office_receive_stock($1, $2, $3, $4, current_date, $5) r", [
        BATCH,
        WH,
        JSON.stringify([
          { sku_id: S1, qty: 12 },
          { sku_id: S2, qty: 6 },
        ]),
        "Supplier 1",
        null,
      ])
    ).r;
    expect(r.replay).toBe(true);
    expect(await onHand(WH, S1)).toBe(12);
    expect(await onHand(WH, S2)).toBe(6);
  });

  it("a different batch may receive an overlapping SKU again; the first batch is untouched", async () => {
    const r = (
      await one(MANAGER, "select app.office_receive_stock($1, $2, $3, $4, current_date, $5) r", [
        id(),
        WH,
        JSON.stringify([{ sku_id: S1, qty: 3 }]),
        "Supplier 1",
        null,
      ])
    ).r;
    expect(r.replay).toBe(false);
    expect(r.lines).toBe(1);
    expect(await onHand(WH, S1)).toBe(15);
    expect(await onHand(WH, S2)).toBe(6);
  });

  it("a rep is refused for a multi-line batch (42501)", async () => {
    expect(
      await sqlstate(REP_A, "select app.office_receive_stock($1, $2, $3, $4, current_date, $5)", [
        id(),
        WH,
        JSON.stringify([
          { sku_id: S1, qty: 1 },
          { sku_id: S2, qty: 1 },
        ]),
        "Supplier 1",
        null,
      ]),
    ).toBe("42501");
  });
});
