/**
 * Server-held cryptographic receipt sealing utilities.
 * The secret key is never sent to the browser or embedded into client bundles.
 */

export function getReceiptServerSecret(): string {
  return (
    (typeof process !== "undefined" && (process.env.RECEIPT_SIGNING_SECRET || process.env.AUTH_SECRET)) ||
    "kiran-dms-server-secret-receipt-seal-v1"
  );
}

export async function computeReceiptSignature(params: {
  receiptNumber: string;
  amountPaisa: number | bigint;
  issuedAt: string;
}): Promise<string> {
  const normDate = new Date(params.issuedAt).toISOString().split("T")[0];
  const secret = getReceiptServerSecret();
  const message = `${params.receiptNumber}:${params.amountPaisa.toString()}:${normDate}:${secret}`;

  if (typeof crypto !== "undefined" && crypto.subtle) {
    const encoder = new TextEncoder();
    const digest = await crypto.subtle.digest("SHA-256", encoder.encode(message));
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    return hex.slice(0, 16);
  }

  // Pure JS fallback if SubtleCrypto is unavailable
  let hash = 0x811c9dc5;
  for (let i = 0; i < message.length; i++) {
    hash ^= message.charCodeAt(i);
    hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}
