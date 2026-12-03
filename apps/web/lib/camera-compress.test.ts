import { describe, expect, it } from "vitest";
import { calculateDimensions } from "./camera-compress";

describe("calculateDimensions", () => {
  it("preserves aspect ratio when downscaling wide image", () => {
    const original = { width: 3840, height: 2160 }; // 16:9 4K
    const result = calculateDimensions(original.width, original.height, 1280, 1280);

    expect(result.width).toBe(1280);
    expect(result.height).toBe(720);
  });

  it("preserves aspect ratio when downscaling tall image", () => {
    const original = { width: 2000, height: 4000 }; // 1:2 portrait
    const result = calculateDimensions(original.width, original.height, 1280, 1280);

    expect(result.height).toBe(1280);
    expect(result.width).toBe(640);
  });

  it("does not upscale images smaller than max bounds", () => {
    const original = { width: 800, height: 600 };
    const result = calculateDimensions(original.width, original.height, 1280, 1280);

    expect(result.width).toBe(800);
    expect(result.height).toBe(600);
  });

  it("handles square images", () => {
    const original = { width: 2500, height: 2500 };
    const result = calculateDimensions(original.width, original.height, 1000, 1000);

    expect(result.width).toBe(1000);
    expect(result.height).toBe(1000);
  });

  it("handles zero or negative dimensions gracefully", () => {
    const result = calculateDimensions(0, -100, 1280, 1280);
    expect(result.width).toBe(1280);
    expect(result.height).toBe(1280);
  });
});
