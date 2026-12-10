/**
 * A receipt batch with multiple lines and immutable replay identity (INV-03, H-08):
 * migrations 20261122120000 and 20261212020000.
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
  WH = id(),
  WH2 = id();
const BATCH = id();

const one = async (who: Who, sqlText: string, params: unknown[] = []) => (await run(who, sqlText, params, C)).rows[0];
const onHand = async (loc: string, sku: string) =>
  Number((await run("postgres", "select app.on_hand($1, $2) n", [loc, sku])).rows[0].n);
const receiptCount = async (batch: string) =>
  Number(
    (
      await run(
        "postgres",
        "select count(*) n from public.stock_movement where source_type = 'stock_receipt' and source_id = $1",
        [batch],
      )
    ).rows[0].n,
  );
const receive = async (
  batch: string,
  location: string,
  lines: Array<{ sku_id: string; qty: number }>,
  alias: string,
  receivedOn: string,
  note: string | null,
) =>
  (
    await one(MANAGER, "select app.office_receive_stock($1, $2, $3, $4, $5::date, $6) r", [
      batch,
      location,
      JSON.stringify(lines),
      alias,
      receivedOn,
      note,
    ])
  ).r;
const today = async () => String((await run("postgres", "select current_date::text as day")).rows[0].day);
const receiveAndConflict = async (batch: string, changed: () => Promise<Record<string, unknown>>) => {
  const before = await receiptCount(batch);
  const result = await changed();
  expect(result).toMatchObject({ replay: false, conflict: true, client_id: batch });
  expect(await receiptCount(batch)).toBe(before);
};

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
  await one(MANAGER, "select app.office_create_location($1, 'warehouse', $2)", [
    WH2,
    `[Test] second multiline warehouse ${id()}`,
  ]);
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
    expect(r).toMatchObject({ replay: false, lines: 2, units: 18 });
    expect(r.lines).toBe(2);
    expect(r.units).toBe(18);
    expect(await onHand(WH, S1)).toBe(12);
    expect(await onHand(WH, S2)).toBe(6);
  });

  it("a replay of the same batch is reported and changes nothing (H-08)", async () => {
    const before = await receiptCount(BATCH);
    const r = await receive(
      BATCH,
      WH,
      [
        { sku_id: S2, qty: 6 },
        { sku_id: S1, qty: 5 },
        { sku_id: S1, qty: 7 },
      ],
      "Supplier 1",
      await today(),
      null,
    );
    expect(r.replay).toBe(true);
    expect(await receiptCount(BATCH)).toBe(before);
    expect(await onHand(WH, S1)).toBe(12);
    expect(await onHand(WH, S2)).toBe(6);
  });

  it("conflicts when the anonymous alias changes under the same batch id", async () => {
    const batch = id();
    const date = await today();
    await receive(batch, WH, [{ sku_id: S1, qty: 2 }], "Supplier 1", date, null);
    await receiveAndConflict(batch, () => receive(batch, WH, [{ sku_id: S1, qty: 2 }], "Supplier 2", date, null));
  });

  it("conflicts when the warehouse changes under the same batch id", async () => {
    const batch = id();
    const date = await today();
    await receive(batch, WH, [{ sku_id: S1, qty: 2 }], "Supplier 1", date, null);
    await receiveAndConflict(batch, () => receive(batch, WH2, [{ sku_id: S1, qty: 2 }], "Supplier 1", date, null));
  });

  it("conflicts when the received date changes under the same batch id", async () => {
    const batch = id();
    const date = await today();
    const priorDate = new Date(`${date}T00:00:00.000Z`);
    priorDate.setUTCDate(priorDate.getUTCDate() - 1);
    await receive(batch, WH, [{ sku_id: S1, qty: 2 }], "Supplier 1", date, null);
    await receiveAndConflict(batch, () =>
      receive(batch, WH, [{ sku_id: S1, qty: 2 }], "Supplier 1", priorDate.toISOString().slice(0, 10), null),
    );
  });

  it("conflicts when the operational note changes under the same batch id", async () => {
    const batch = id();
    const date = await today();
    await receive(batch, WH, [{ sku_id: S1, qty: 2 }], "Supplier 1", date, null);
    await receiveAndConflict(batch, () => receive(batch, WH, [{ sku_id: S1, qty: 2 }], "Supplier 1", date, "quantity_verified"));
  });

  it("conflicts when the normalized SKU and quantity set changes under the same batch id", async () => {
    const batch = id();
    const date = await today();
    await receive(
      batch,
      WH,
      [
        { sku_id: S1, qty: 2 },
        { sku_id: S2, qty: 3 },
      ],
      "Supplier 1",
      date,
      null,
    );
    await receiveAndConflict(batch, () =>
      receive(
        batch,
        WH,
        [
          { sku_id: S1, qty: 2 },
          { sku_id: S2, qty: 4 },
        ],
        "Supplier 1",
        date,
        null,
      ),
    );
  });

  it("serializes concurrent calls with one batch id and rejects the losing disjoint line set atomically", async () => {
    const batch = id();
    const date = await today();
    const [first, second] = await Promise.all([
      receive(batch, WH, [{ sku_id: S1, qty: 2 }], "Supplier 1", date, null),
      receive(batch, WH, [{ sku_id: S2, qty: 3 }], "Supplier 1", date, null),
    ]);

    expect([first, second].filter((result) => result.conflict)).toHaveLength(1);
    expect([first, second].filter((result) => result.replay === false && !result.conflict)).toHaveLength(1);
    const rows = (
      await run(
        "postgres",
        "select sku_id, qty from public.stock_movement where source_type = 'stock_receipt' and source_id = $1",
        [batch],
      )
    ).rows;
    expect(rows).toHaveLength(1);
    const winner = rows[0] as { sku_id: string; qty: number };
    expect((winner.sku_id === S1 && Number(winner.qty) === 2) || (winner.sku_id === S2 && Number(winner.qty) === 3)).toBe(true);
  });

  it("a different batch may receive an overlapping SKU again; the first batch is untouched", async () => {
    const s1Before = await onHand(WH, S1);
    const s2Before = await onHand(WH, S2);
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
    expect(await onHand(WH, S1)).toBe(s1Before + 3);
    expect(await onHand(WH, S2)).toBe(s2Before);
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
