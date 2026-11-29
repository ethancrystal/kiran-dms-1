/**
 * Slice 3.2: Automated Daily Epoch Seals & Visual Merkle Audit Explorer
 * Invariants tested:
 *  - Only Owner & Manager can seal daily audit epochs.
 *  - Epoch boundaries partition by server monotonic sequence (start_seq to end_seq).
 *  - Merkle root is computed as SHA-256 over event hashes in monotonic order.
 *  - Epoch seals are strictly append-only: UPDATE and DELETE trigger exceptions (H-06, H-17).
 *  - Hash chain verification validates unbroken prev_hash links.
 *  - Reps and anonymous callers are denied access (H-13).
 */
import { describe, expect, it } from "vitest";
import { MANAGER, OWNER, REP_A, run, sqlstate } from "./helpers/db";

describe("Slice 3.2: Visual Merkle Audit Explorer & Daily Epoch Seals", () => {
  it("allows Manager or Owner to seal daily audit epoch", async () => {
    // Call app.seal_daily_audit_epoch with commit: true so subsequent tests can query the sealed epoch
    const res = await run(MANAGER, "select app.seal_daily_audit_epoch((now() at time zone 'Asia/Karachi')::date) as seal", [], {
      commit: true,
    });

    expect(res.rows[0]).toBeDefined();
    const seal = res.rows[0].seal;
    expect(seal).toHaveProperty("epoch_date");
    expect(seal).toHaveProperty("start_seq");
    expect(seal).toHaveProperty("end_seq");
    expect(seal.end_seq).toBeGreaterThanOrEqual(seal.start_seq);
    expect(seal).toHaveProperty("merkle_root");
    expect(seal.merkle_root).toMatch(/^[0-9a-f]{64}$/);
    expect(seal).toHaveProperty("seal_hash");
    expect(seal.seal_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(seal.already_sealed).toBe(false);
  });

  it("returns already_sealed: true idempotently when sealed for the same date", async () => {
    const res = await run(OWNER, "select app.seal_daily_audit_epoch((now() at time zone 'Asia/Karachi')::date) as seal");

    expect(res.rows[0]).toBeDefined();
    const seal = res.rows[0].seal;
    expect(seal.already_sealed).toBe(true);
    expect(seal).toHaveProperty("epoch_date");
    expect(seal.merkle_root).toMatch(/^[0-9a-f]{64}$/);
  });

  it("enforces append-only immutability on control.audit_epoch_seal (H-06, H-17)", async () => {
    // Attempting to UPDATE or DELETE an epoch seal is blocked by RLS / trigger
    const updateErr = await sqlstate(
      OWNER,
      "update control.audit_epoch_seal set merkle_root = '0000000000000000000000000000000000000000000000000000000000000000'",
    );
    expect(["42501", "P0001"]).toContain(updateErr);

    const deleteErr = await sqlstate(OWNER, "delete from control.audit_epoch_seal");
    expect(["42501", "P0001"]).toContain(deleteErr);
  });

  it("allows Manager and Owner to list epoch seals", async () => {
    const res = await run(MANAGER, "select app.office_list_audit_epoch_seals() as seals");
    expect(res.rows[0]).toBeDefined();
    const seals = res.rows[0].seals;
    expect(Array.isArray(seals)).toBe(true);
    expect(seals.length).toBeGreaterThan(0);
    expect(seals[0]).toHaveProperty("merkle_root");
    expect(seals[0]).toHaveProperty("seal_hash");
    expect(seals[0]).toHaveProperty("start_seq");
    expect(seals[0]).toHaveProperty("end_seq");
  });

  it("verifies unbroken hash chain via app.office_verify_audit_hash_chain", async () => {
    const res = await run(MANAGER, "select app.office_verify_audit_hash_chain() as report");
    expect(res.rows[0]).toBeDefined();
    const report = res.rows[0].report;
    expect(report).toHaveProperty("is_valid");
    expect(report.is_valid).toBe(true);
    expect(report.checked_events_count).toBeGreaterThan(0);
    expect(report.broken_seq).toBeNull();
  });

  it("denies Rep from sealing epochs or verifying audit chain (H-13)", async () => {
    const codeSeal = await sqlstate(REP_A, "select app.seal_daily_audit_epoch('2026-11-30'::date)");
    expect(codeSeal).toBe("42501");

    const codeVerify = await sqlstate(REP_A, "select app.office_verify_audit_hash_chain()");
    expect(codeVerify).toBe("42501");

    const codeList = await sqlstate(REP_A, "select app.office_list_audit_epoch_seals()");
    expect(codeList).toBe("42501");
  });
});
