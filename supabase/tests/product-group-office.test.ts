/**
 * Product groups (ADM-01, D-62, B-41). app.office_upsert_product_group is the only write.
 * An owner or a manager at AAL2 may add and change a group. A rep, a manager without MFA,
 * and anon are refused by app.assert_office (42501). The row comes back from the same function.
 */
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { MANAGER, MANAGER_AAL1, OWNER, REP_A, run, sqlstate } from "./helpers/db";

const DENIED = "42501";
const tag = () => randomUUID().slice(0, 8);

describe("app.office_upsert_product_group (D-62)", () => {
  it("a manager adds a group and reads the same row back", async () => {
    const id = randomUUID();
    const name = `[Dummy] Group ${tag()}`;
    const written = (
      await run(
        MANAGER,
        "select name, default_cycle_days as days from app.office_upsert_product_group($1, $2, $3)",
        [id, name, 21],
        { commit: true },
      )
    ).rows[0];
    expect(written).toEqual({ name, days: 21 });
    const read = (await run(MANAGER, "select name, default_cycle_days from public.product_group where id = $1", [id])).rows[0];
    expect(read).toEqual({ name, default_cycle_days: 21 });
  });

  it("the owner changes that cycle through the same function", async () => {
    const id = randomUUID();
    const name = `[Dummy] Group ${tag()}`;
    await run(OWNER, "select app.office_upsert_product_group($1, $2, 14)", [id, name], { commit: true });
    const changed = (
      await run(OWNER, "select (app.office_upsert_product_group($1, $2, 30)).default_cycle_days as days", [id, name], {
        commit: true,
      })
    ).rows[0];
    expect(changed).toEqual({ days: 30 });
  });

  it.each([
    ["a rep", REP_A],
    ["a manager without MFA", MANAGER_AAL1],
    ["anon", "anon" as const],
  ])("%s cannot add a product group", async (_label, who) => {
    expect(
      await sqlstate(who, "select app.office_upsert_product_group($1, $2, 21)", [randomUUID(), `[Dummy] Group ${tag()}`]),
    ).toBe(DENIED);
  });
});