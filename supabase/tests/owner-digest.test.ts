/**
 * Slice M7 & Slice 3.4: Owner Daily Digest & Operational Digest
 * Invariants:
 *  - Only Owner at AAL2 can read the full executive digest (app.owner_digest).
 *  - Managers can read the operational digest (app.office_operational_digest) without sensitive financial velocity.
 *  - Reps cannot read either digest (42501).
 *  - Critical stock SKUs (<= 1 unit) are reported for proactive replenishment.
 */
import { describe, expect, it } from "vitest";
import { MANAGER, OWNER, OWNER_AAL1, REP_A, run, sqlstate } from "./helpers/db";

describe("Slice 3.4: Executive Morning Digest HUD (app.owner_digest & app.office_operational_digest)", () => {
  it("allows Owner at AAL2 to query full executive digest with cash & aging metrics", async () => {
    const res = await run(OWNER, "select app.owner_digest((now() at time zone 'Asia/Karachi')::date) as digest");

    expect(res.rows[0]).toBeDefined();
    const digest = res.rows[0].digest;
    expect(digest).toHaveProperty("date");
    expect(digest).toHaveProperty("today_cash_collected_paisa");
    expect(digest).toHaveProperty("yesterday_cash_collected_paisa");
    expect(digest).toHaveProperty("receivables_aging");
    expect(digest.receivables_aging).toHaveProperty("total_receivables_paisa");
    expect(digest).toHaveProperty("critical_stock_skus");
    expect(Array.isArray(digest.critical_stock_skus)).toBe(true);

    // Verify critical stock SKUs detection (KH Enterprises 31-SKU catalog was seeded with 1 unit each)
    expect(digest.critical_stock_skus.length).toBeGreaterThan(0);
    const firstSku = digest.critical_stock_skus[0];
    expect(firstSku).toHaveProperty("sku_code");
    expect(firstSku).toHaveProperty("product_name");
    expect(firstSku.current_stock).toBeLessThanOrEqual(1);

    expect(digest).toHaveProperty("pending_dispatch_manifests_count");
    expect(digest).toHaveProperty("reveals_at_cap");
    expect(digest).toHaveProperty("reversals_above_10k");
    expect(digest).toHaveProperty("unpaid_aged_invoices_count");
    expect(digest).toHaveProperty("audit_chain_valid");
    expect(digest.audit_chain_valid).toBe(true);
  });

  it("refuses Owner at AAL1 (MFA required)", async () => {
    const code = await sqlstate(OWNER_AAL1, "select app.owner_digest((now() at time zone 'Asia/Karachi')::date) as digest");
    expect(code).toBe("42501");
  });

  it("refuses Manager and Rep callers from invoking owner_digest", async () => {
    const codeManager = await sqlstate(MANAGER, "select app.owner_digest((now() at time zone 'Asia/Karachi')::date) as digest");
    expect(codeManager).toBe("42501");

    const codeRep = await sqlstate(REP_A, "select app.owner_digest((now() at time zone 'Asia/Karachi')::date) as digest");
    expect(codeRep).toBe("42501");
  });

  it("allows Manager to query office_operational_digest without sensitive cash leakage", async () => {
    const res = await run(MANAGER, "select app.office_operational_digest((now() at time zone 'Asia/Karachi')::date) as digest");

    expect(res.rows[0]).toBeDefined();
    const digest = res.rows[0].digest;
    expect(digest).toHaveProperty("date");
    expect(digest).toHaveProperty("pending_dispatch_manifests_count");
    expect(digest).toHaveProperty("open_product_disputes_count");
    expect(digest).toHaveProperty("critical_stock_skus");
    expect(Array.isArray(digest.critical_stock_skus)).toBe(true);

    // Strict zero-leakage check (H-01, H-05): no cash velocity, margin, or phone reveal data
    expect(digest).not.toHaveProperty("today_cash_collected_paisa");
    expect(digest).not.toHaveProperty("reveals_at_cap");
    expect(digest).not.toHaveProperty("reversals_above_10k");
  });

  it("refuses Rep from querying office_operational_digest", async () => {
    const code = await sqlstate(
      REP_A,
      "select app.office_operational_digest((now() at time zone 'Asia/Karachi')::date) as digest",
    );
    expect(code).toBe("42501");
  });
});
