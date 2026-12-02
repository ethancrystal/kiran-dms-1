import { rupees } from "./money";
import { generateQrCode } from "./qr";
import { computeReceiptSignature } from "./receipt-server";

export interface ReceiptQrData {
  receiptNumber: string;
  amountPaisa: number | bigint;
  issuedAt: string;
  salonName?: string | null;
  salonId?: string | null;
  paymentMethod?: string;
}

/**
 * Computes a deterministic, tamper-evident 16-character hex checksum
 * for a receipt based on its immutable core attributes using the server-held secret.
 */
export async function generateReceiptSignature(params: {
  receiptNumber: string;
  amountPaisa: number | bigint;
  issuedAt: string;
}): Promise<string> {
  if (typeof window !== "undefined") {
    try {
      const res = await fetch("/api/receipts/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          receiptNumber: params.receiptNumber,
          amountPaisa: params.amountPaisa.toString(),
          issuedAt: params.issuedAt,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.signature) return data.signature;
      }
    } catch {
      // Fallback to local server-held computation if offline/testing
    }
  }

  return computeReceiptSignature(params);
}

/**
 * Validates whether a provided receipt signature matches the canonical receipt details.
 * Evaluates against the server-held key.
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

  if (typeof window !== "undefined") {
    try {
      const url = new URL("/api/receipts/verify", window.location.origin);
      url.searchParams.set("num", params.receiptNumber);
      url.searchParams.set("amt", params.amountPaisa.toString());
      url.searchParams.set("dt", params.issuedAt);
      url.searchParams.set("sig", signature);

      const res = await fetch(url.toString());
      if (res.ok) {
        const data = await res.json();
        return Boolean(data.valid);
      }
      return false;
    } catch {
      return false;
    }
  }

  const expected = await computeReceiptSignature(params);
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
