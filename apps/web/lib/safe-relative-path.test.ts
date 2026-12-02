import { describe, expect, it } from "vitest";
import { safeRelativePath } from "./safe-relative-path";

describe("safeRelativePath", () => {
  it("allows standard relative paths", () => {
    expect(safeRelativePath("/office/dashboard")).toBe("/office/dashboard");
    expect(safeRelativePath("/app/salons/123?tab=orders#top")).toBe("/app/salons/123?tab=orders#top");
  });

  it("falls back to default fallback on missing or non-string inputs", () => {
    expect(safeRelativePath(null)).toBe("/change-password");
    expect(safeRelativePath(undefined)).toBe("/change-password");
    expect(safeRelativePath("")).toBe("/change-password");
  });

  it("rejects absolute URLs", () => {
    expect(safeRelativePath("https://attacker.example/steal")).toBe("/change-password");
    expect(safeRelativePath("http://attacker.example")).toBe("/change-password");
    expect(safeRelativePath("javascript:alert(1)")).toBe("/change-password");
  });

  it("rejects protocol-relative and backslash bypass attempts", () => {
    expect(safeRelativePath("//attacker.example")).toBe("/change-password");
    expect(safeRelativePath("/\\attacker.example")).toBe("/change-password");
    expect(safeRelativePath("/\\//attacker.example")).toBe("/change-password");
    expect(safeRelativePath("/path\\with\\backslash")).toBe("/change-password");
  });

  it("respects custom fallback", () => {
    expect(safeRelativePath("//evil.com", "/fallback")).toBe("/fallback");
  });
});
