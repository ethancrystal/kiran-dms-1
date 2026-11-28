/**
 * Slice M7: Owner Daily Anomaly Digest (app.owner_digest)
 * Invariant: Only the Owner at AAL2 can read the daily anomaly digest.
 * Returns phone reveals at cap (>= 20), cash reversals > Rs 10,000, aged unpaid invoices, and audit health.
 */
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { errorOf, fx, MANAGER, OWNER, OWNER_AAL1, REP_A, run, sqlstate } from "./helpers/db";

const id = () => randomUUID();

describe("Slice M7: Owner Anomaly Digest (app.owner_digest)", () => {
  it("allows Owner at AAL2 to query daily anomaly digest", async () => {
    const res = await run(
      OWNER,
      "select app.owner_digest((now() at time zone 'Asia/Karachi')::date) as digest"
    );

    expect(res.rows[0]).toBeDefined();
    const digest = res.rows[0].digest;
    expect(digest).toHaveProperty("date");
    expect(digest).toHaveProperty("reveals_at_cap");
    expect(digest).toHaveProperty("reversals_above_10k");
    expect(digest).toHaveProperty("unpaid_aged_invoices_count");
    expect(digest).toHaveProperty("audit_chain_valid");
    expect(Array.isArray(digest.reveals_at_cap)).toBe(true);
    expect(Array.isArray(digest.reversals_above_10k)).toBe(true);
  });

  it("refuses Owner at AAL1 (MFA required)", async () => {
    const code = await sqlstate(
      OWNER_AAL1,
      "select app.owner_digest((now() at time zone 'Asia/Karachi')::date) as digest"
    );
    expect(code).toBe("42501");
  });

  it("refuses Manager and Rep callers from invoking owner_digest", async () => {
    const codeManager = await sqlstate(
      MANAGER,
      "select app.owner_digest((now() at time zone 'Asia/Karachi')::date) as digest"
    );
    expect(codeManager).toBe("42501");

    const codeRep = await sqlstate(
      REP_A,
      "select app.owner_digest((now() at time zone 'Asia/Karachi')::date) as digest"
    );
    expect(codeRep).toBe("42501");
  });
});
