/**
 * Client-Side Cryptographic Audit Chain & Merkle Verifier (Slice 3.2)
 *
 * Utilizes the browser's native Web Crypto API (crypto.subtle) to execute
 * SHA-256 operations in native code without blocking the main rendering thread.
 * Conforms to H-06 & H-17 append-only tamper-evidence standards.
 */

export type ChainValidationSummary = {
  isValid: boolean;
  totalChecked: number;
  brokenSeq: number | null;
  startSeq: number | null;
  endSeq: number | null;
};

/**
 * Computes SHA-256 hash in hex format using Web Crypto API or Node.js crypto fallback.
 */
export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  if (typeof window !== "undefined" && window.crypto?.subtle) {
    // Slice ArrayBuffer safely to satisfy BufferSource type
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const hashBuffer = await window.crypto.subtle.digest("SHA-256", buffer);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Node.js fallback for unit tests
  const nodeCrypto = await import("node:crypto");
  return nodeCrypto.createHash("sha256").update(bytes).digest("hex");
}

/**
 * Verifies that an array of audit events forms an unbroken SHA-256 hash chain.
 * Events are expected to be ordered ascending by seq.
 */
export function verifyAuditChain(events: Array<{ seq: number; prev_hash: string | null; hash: string }>): ChainValidationSummary {
  if (events.length === 0) {
    return {
      isValid: true,
      totalChecked: 0,
      brokenSeq: null,
      startSeq: null,
      endSeq: null,
    };
  }

  let expectedPrevHash: string | null = null;
  let brokenSeq: number | null = null;

  for (const ev of events) {
    if (expectedPrevHash !== null && ev.prev_hash !== expectedPrevHash) {
      brokenSeq = ev.seq;
      break;
    }
    expectedPrevHash = ev.hash;
  }

  return {
    isValid: brokenSeq === null,
    totalChecked: events.length,
    brokenSeq,
    startSeq: events[0].seq,
    endSeq: events[events.length - 1].seq,
  };
}

/**
 * Computes the composite Merkle root over a sequence of audit event hashes.
 * Formula matches PostgreSQL: encode(sha256(string_agg(hash, '' order by seq)::bytea), 'hex')
 */
export async function computeMerkleRoot(hashes: string[]): Promise<string> {
  if (hashes.length === 0) {
    return "0000000000000000000000000000000000000000000000000000000000000000";
  }
  const concatenated = hashes.join("");
  return await sha256Hex(concatenated);
}

/**
 * Computes epoch seal hash linking with the previous epoch.
 * Formula matches PostgreSQL: sha256(prev_seal_hash || merkle_root || start_seq || end_seq || epoch_date)
 */
export async function computeEpochSealHash(params: {
  prevSealHash: string | null;
  merkleRoot: string;
  startSeq: number;
  endSeq: number;
  epochDate: string;
}): Promise<string> {
  const prev = params.prevSealHash || "0000000000000000000000000000000000000000000000000000000000000000";
  const payload = `${prev}${params.merkleRoot}${params.startSeq}${params.endSeq}${params.epochDate}`;
  return await sha256Hex(payload);
}
