import { describe, expect, it } from "vitest";
import {
  buildReceiptVerificationUrl,
  buildReceiptWhatsAppShareUrl,
  generateReceiptQrCode,
  generateReceiptSignature,
  verifyReceiptSignature,
} from "./receipt-qr";

describe("Receipt QR Utility", () => {
  const sampleReceipt = {
    receiptNumber: "REC-20261130-0042",
    amountPaisa: 1400000n, // Rs. 14,000
    issuedAt: "2026-11-30T10:30:00Z",
    salonName: "Glow & Shine Beauty Lounge",
  };

  it("generates deterministic tamper-evident signatures", async () => {
    const sig1 = await generateReceiptSignature({
      receiptNumber: sampleReceipt.receiptNumber,
      amountPaisa: sampleReceipt.amountPaisa,
      issuedAt: sampleReceipt.issuedAt,
    });
    const sig2 = await generateReceiptSignature({
      receiptNumber: sampleReceipt.receiptNumber,
      amountPaisa: sampleReceipt.amountPaisa,
      issuedAt: sampleReceipt.issuedAt,
    });

    expect(sig1).toBe(sig2);
    expect(sig1).toHaveLength(16);
  });

  it("verifies matching signatures and rejects tampered attributes", async () => {
    const sig = await generateReceiptSignature({
      receiptNumber: sampleReceipt.receiptNumber,
      amountPaisa: sampleReceipt.amountPaisa,
      issuedAt: sampleReceipt.issuedAt,
    });

    // Valid
    const isValid = await verifyReceiptSignature(
      {
        receiptNumber: sampleReceipt.receiptNumber,
        amountPaisa: sampleReceipt.amountPaisa,
        issuedAt: sampleReceipt.issuedAt,
      },
      sig,
    );
    expect(isValid).toBe(true);

    // Tampered amount (e.g. rep or salon claims 10,000 instead of 14,000)
    const isTamperedAmount = await verifyReceiptSignature(
      {
        receiptNumber: sampleReceipt.receiptNumber,
        amountPaisa: 1000000n,
        issuedAt: sampleReceipt.issuedAt,
      },
      sig,
    );
    expect(isTamperedAmount).toBe(false);

    // Tampered receipt number
    const isTamperedNum = await verifyReceiptSignature(
      {
        receiptNumber: "REC-20261130-9999",
        amountPaisa: sampleReceipt.amountPaisa,
        issuedAt: sampleReceipt.issuedAt,
      },
      sig,
    );
    expect(isTamperedNum).toBe(false);

    // Tampered date
    const isTamperedDate = await verifyReceiptSignature(
      {
        receiptNumber: sampleReceipt.receiptNumber,
        amountPaisa: sampleReceipt.amountPaisa,
        issuedAt: "2026-11-01T10:30:00Z",
      },
      sig,
    );
    expect(isTamperedDate).toBe(false);

    // Empty or malformed signature
    expect(
      await verifyReceiptSignature(
        {
          receiptNumber: sampleReceipt.receiptNumber,
          amountPaisa: sampleReceipt.amountPaisa,
          issuedAt: sampleReceipt.issuedAt,
        },
        "bad",
      ),
    ).toBe(false);
  });

  it("constructs canonical verification URL with proper query parameters", async () => {
    const url = await buildReceiptVerificationUrl(sampleReceipt, "https://app.kiran.co");
    expect(url).toContain("https://app.kiran.co/verify/receipt?");
    expect(url).toContain("num=REC-20261130-0042");
    expect(url).toContain("amt=1400000");
    expect(url).toContain("sig=");
    expect(url).toContain("sn=Glow");
  });

  it("constructs WhatsApp share URL with bilingual proof notice", () => {
    const verificationUrl = "https://app.kiran.co/verify/receipt?num=REC-123";
    const waUrl = buildReceiptWhatsAppShareUrl(sampleReceipt, verificationUrl);

    expect(waUrl.startsWith("https://wa.me/?text=")).toBe(true);
    const decoded = decodeURIComponent(waUrl.replace("https://wa.me/?text=", ""));
    expect(decoded).toContain("Kiran Company — Cash Payment Receipt");
    expect(decoded).toContain("REC-20261130-0042");
    expect(decoded).toContain("Rs 14,000");
    expect(decoded).toContain("The system receipt is the only valid proof of payment");
    expect(decoded).toContain("کرن کمپنی: نظام کی ڈیجیٹل رسید ہی ادائیگی کا واحد تصدیق شدہ ثبوت ہے۔");
    expect(decoded).toContain(verificationUrl);
  });

  it("generates complete SVG QR code and metadata", async () => {
    const result = await generateReceiptQrCode(sampleReceipt, {
      origin: "https://kiran.co",
      size: 240,
    });

    expect(result.verificationUrl).toContain("https://kiran.co/verify/receipt");
    expect(result.signature).toHaveLength(16);
    expect(result.svg).toContain("<svg");
    expect(result.svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(result.svg).toContain('width="240"');
    expect(result.svg).toContain('height="240"');
    expect(result.svg).toContain("<rect");
  });
});
