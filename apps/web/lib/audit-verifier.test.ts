import { describe, expect, it } from "vitest";
import { computeEpochSealHash, computeMerkleRoot, sha256Hex, verifyAuditChain } from "./audit-verifier";

describe("audit-verifier (Slice 3.2)", () => {
  it("computes SHA-256 hex correctly", async () => {
    const hash = await sha256Hex("hello-kiran-dms");
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe("baaa47abed27c3ff582f236803175319feb25849af287a68d1eeba7dc5da5406");
  });

  it("verifies an unbroken audit hash chain", () => {
    const chain = [
      { seq: 1, prev_hash: null, hash: "aaa111" },
      { seq: 2, prev_hash: "aaa111", hash: "bbb222" },
      { seq: 3, prev_hash: "bbb222", hash: "ccc333" },
    ];
    const res = verifyAuditChain(chain);
    expect(res.isValid).toBe(true);
    expect(res.totalChecked).toBe(3);
    expect(res.brokenSeq).toBeNull();
  });

  it("detects a broken hash chain immediately", () => {
    const brokenChain = [
      { seq: 1, prev_hash: null, hash: "aaa111" },
      { seq: 2, prev_hash: "tampered", hash: "bbb222" },
      { seq: 3, prev_hash: "bbb222", hash: "ccc333" },
    ];
    const res = verifyAuditChain(brokenChain);
    expect(res.isValid).toBe(false);
    expect(res.brokenSeq).toBe(2);
  });

  it("computes composite Merkle root and epoch seal hash", async () => {
    const hashes = ["aaa111", "bbb222", "ccc333"];
    const root = await computeMerkleRoot(hashes);
    expect(root).toMatch(/^[0-9a-f]{64}$/);

    const sealHash = await computeEpochSealHash({
      prevSealHash: null,
      merkleRoot: root,
      startSeq: 1,
      endSeq: 3,
      epochDate: "2026-11-30",
    });
    expect(sealHash).toMatch(/^[0-9a-f]{64}$/);
  });
});
