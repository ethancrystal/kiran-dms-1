import { describe, expect, it } from "vitest";
import { type DomainTermKey, getTerm } from "./bilingual-terms";

describe("bilingual-terms dictionary", () => {
  const keys: DomainTermKey[] = [
    "balance",
    "credit_limit",
    "overdue",
    "in_review",
    "in_transit",
    "delivered",
    "shortfall",
    "dispute",
    "receipt",
    "reorder",
  ];

  it("contains definitions for all standard keys", () => {
    for (const key of keys) {
      const term = getTerm(key);
      expect(term).toBeDefined();
      expect(term.key).toBe(key);
      expect(term.en.length).toBeGreaterThan(0);
      expect(term.ur.length).toBeGreaterThan(0);
      expect(term.urRoman.length).toBeGreaterThan(0);
      expect(term.explanation.length).toBeGreaterThan(0);
    }
  });

  it("retrieves the exact definition via getTerm()", () => {
    const term = getTerm("dispute");
    expect(term.en).toBe("Product Dispute");
    expect(term.ur).toContain("دعویٰ");
    expect(term.urRoman).toBe("Kharab bottle ka dawa");
  });
});
