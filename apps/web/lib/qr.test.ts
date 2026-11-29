import { describe, expect, it } from "vitest";
import { generateQrCode } from "./qr";

describe("Standalone QR Code Generator", () => {
  it("encodes a typical receipt verification URL into a valid QR code", () => {
    const url = "https://kiran.co/verify/receipt?num=REC-26-000042&amt=2500000&dt=2026-11-30T01:54:00Z&sig=8f4e2b1c";
    const qr = generateQrCode(url, "M");

    // Check version and dimensions
    expect(qr.version).toBeGreaterThanOrEqual(1);
    expect(qr.version).toBeLessThanOrEqual(10);
    expect(qr.size).toBe(17 + 4 * qr.version);
    expect(qr.modules.length).toBe(qr.size);
    expect(qr.modules[0].length).toBe(qr.size);

    // Verify SVG generation
    const svg = qr.toSvg({ size: 200, quietZone: 4 });
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('viewBox="0 0 ');
    expect(svg).toContain('width="200" height="200"');
    expect(svg).toContain("<rect");
  });

  it("places finder patterns correctly at the three corners", () => {
    const qr = generateQrCode("TEST-RECEIPT-12345", "M");
    const { size, modules } = qr;

    // Check top-left finder pattern core (center 3x3 is black)
    for (let r = 2; r <= 4; r++) {
      for (let c = 2; c <= 4; c++) {
        expect(modules[r][c]).toBe(true);
      }
    }
    // Check top-right finder pattern core
    for (let r = 2; r <= 4; r++) {
      for (let c = size - 5; c <= size - 3; c++) {
        expect(modules[r][c]).toBe(true);
      }
    }
    // Check bottom-left finder pattern core
    for (let r = size - 5; r <= size - 3; r++) {
      for (let c = 2; c <= 4; c++) {
        expect(modules[r][c]).toBe(true);
      }
    }
  });

  it("respects quiet zone and custom foreground/background colors", () => {
    const qr = generateQrCode("KIRAN-CASH-PROOF", "L");
    const svg = qr.toSvg({ quietZone: 2, foreground: "#111827", background: "#f9fafb" });

    expect(svg).toContain('fill="#111827"');
    expect(svg).toContain('fill="#f9fafb"');
    expect(svg).toContain(`viewBox="0 0 ${qr.size + 4} ${qr.size + 4}"`);
  });

  it("handles different error correction levels (L, M, Q, H)", () => {
    const text = "REC-26-0001";
    const qrL = generateQrCode(text, "L");
    const qrH = generateQrCode(text, "H");

    expect(qrL.size).toBeGreaterThan(0);
    expect(qrH.size).toBeGreaterThan(0);
    // H has more error correction bytes, so it might select a higher or equal version
    expect(qrH.version).toBeGreaterThanOrEqual(qrL.version);
  });
});
