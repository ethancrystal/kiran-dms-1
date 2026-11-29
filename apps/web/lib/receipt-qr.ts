import { rupees } from "./money";
import { generateQrCode } from "./qr";

export interface ReceiptQrData {
  receiptNumber: string;
  amountPaisa: number | bigint;
  issuedAt: string;
  salonName?: string | null;
  salonId?: string | null;
  paymentMethod?: string;
}

const SALT = "kiran-dms-receipt-v1-seal";

/**
 * Computes a deterministic, tamper-evident 16-character hex checksum
 * for a receipt based on its immutable core attributes.
 */
export async function generateReceiptSignature(params: {
  receiptNumber: string;
  amountPaisa: number | bigint;
  issuedAt: string;
}): Promise<string> {
  const normDate = new Date(params.issuedAt).toISOString().split("T")[0]; // normalized date component
  const message = `${params.receiptNumber}:${params.amountPaisa.toString()}:${normDate}:${SALT}`;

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

/**
 * Validates whether a provided receipt signature matches the canonical receipt details.
 */
export async function verifyReceiptSignature(
  params: {
    receiptNumber: string;
    amountPaisa: number | bigint;
    issuedAt: string;
  },
  signature: string,
): Promise<boolean> {
  if (!signature || signature.length < 8) return false;
  const expected = await generateReceiptSignature(params);
  return expected.toLowerCase() === signature.toLowerCase();
}

/**
 * Constructs the canonical verification URL to be embedded in the QR code.
 */
export async function buildReceiptVerificationUrl(data: ReceiptQrData, origin = ""): Promise<string> {
  const sig = await generateReceiptSignature({
    receiptNumber: data.receiptNumber,
    amountPaisa: data.amountPaisa,
    issuedAt: data.issuedAt,
  });

  const params = new URLSearchParams();
  params.set("num", data.receiptNumber);
  params.set("amt", data.amountPaisa.toString());
  params.set("dt", data.issuedAt);
  params.set("sig", sig);
  if (data.salonName) params.set("sn", data.salonName);

  const base = origin.replace(/\/$/, "");
  return `${base}/verify/receipt?${params.toString()}`;
}

/**
 * Constructs a prefilled WhatsApp share link so the rep can instantly
 * message the verified receipt summary to the salon owner.
 */
export function buildReceiptWhatsAppShareUrl(data: ReceiptQrData, verificationUrl: string): string {
  const formattedRupees = rupees(Number(data.amountPaisa));
  const formattedDate = new Date(data.issuedAt).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  const lines = [
    "*Kiran Company — Cash Payment Receipt*",
    `Receipt No: *${data.receiptNumber}*`,
    `Amount Received: *${formattedRupees}*`,
    `Date: ${formattedDate}`,
    data.salonName ? `Salon: ${data.salonName}` : null,
    "",
    "✅ *Official Verified Receipt Link:*",
    verificationUrl,
    "",
    "_The system receipt is the only valid proof of payment._",
    "کرن کمپنی: نظام کی ڈیجیٹل رسید ہی ادائیگی کا واحد تصدیق شدہ ثبوت ہے۔",
  ].filter(Boolean);

  const text = lines.join("\n");
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/**
 * Generates the complete SVG QR Code and verification metadata for display.
 */
export async function generateReceiptQrCode(
  data: ReceiptQrData,
  options: { origin?: string; size?: number; quietZone?: number } = {},
): Promise<{ svg: string; verificationUrl: string; signature: string }> {
  const origin = options.origin ?? (typeof window !== "undefined" ? window.location.origin : "https://kiran.co");
  const verificationUrl = await buildReceiptVerificationUrl(data, origin);
  const signature = await generateReceiptSignature({
    receiptNumber: data.receiptNumber,
    amountPaisa: data.amountPaisa,
    issuedAt: data.issuedAt,
  });

  const qr = generateQrCode(verificationUrl, "M");
  const svg = qr.toSvg({
    size: options.size ?? 250,
    quietZone: options.quietZone ?? 4,
    foreground: "#111827",
    background: "#ffffff",
  });

  return {
    svg,
    verificationUrl,
    signature,
  };
}
