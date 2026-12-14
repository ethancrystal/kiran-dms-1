/**
 * A device registered through the rep app belongs to a Rep (SEC-03). Office users
 * sign in through their own portal and must never create a device approval request.
 */
import { describe, expect, it } from "vitest";
import { fx, MANAGER, OWNER, REP_A, run, sqlstate } from "./helpers/db";

const fingerprint = (c: string) => c.repeat(32);

describe("app.register_device is for reps only", () => {
  it("refuses an owner and a manager", async () => {
    expect(await sqlstate(OWNER, "select app.register_device($1, 'web', 'office laptop')", [fingerprint("a")])).toBe("42501");
    expect(await sqlstate(MANAGER, "select app.register_device($1, 'web', 'office laptop')", [fingerprint("b")])).toBe("42501");
  });

  it("does not create a device row for an office login", async () => {
    const count = async () =>
      (await run<{ n: number }>("postgres", "select count(*)::int as n from public.device where user_id = $1", [fx.owner.id]))
        .rows[0].n;
    const before = await count();
    expect(await sqlstate(OWNER, "select app.register_device($1, 'web', 'office laptop')", [fingerprint("c")])).toBe("42501");
    expect(await count()).toBe(before);
  });

  it("still allows a Rep to register a phone", async () => {
    expect(await sqlstate(REP_A, "select app.register_device($1, 'web', 'rep phone')", [fingerprint("d")])).toBeNull();
  });
});