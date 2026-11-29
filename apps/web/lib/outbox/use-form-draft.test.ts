import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hasMeaningfulContent, readStoredDraft, removeStoredDraft, writeStoredDraft } from "./use-form-draft";

describe("use-form-draft helper functions", () => {
  describe("hasMeaningfulContent", () => {
    it("returns false for completely empty or falsy object values", () => {
      expect(hasMeaningfulContent({ notes: "", outcome: null, location: undefined })).toBe(false);
      expect(hasMeaningfulContent({ tags: [], memo: "" })).toBe(false);
    });

    it("returns true when any string has content", () => {
      expect(hasMeaningfulContent({ notes: "Follow up next Tuesday", outcome: null })).toBe(true);
    });

    it("returns true for numerical values including 0", () => {
      expect(hasMeaningfulContent({ qty: 0 })).toBe(true);
      expect(hasMeaningfulContent({ amountPaisa: 50000 })).toBe(true);
    });

    it("returns true for boolean values", () => {
      expect(hasMeaningfulContent({ isUrgent: false })).toBe(true);
      expect(hasMeaningfulContent({ confirmed: true })).toBe(true);
    });

    it("returns true for non-empty arrays", () => {
      expect(hasMeaningfulContent({ items: [{ skuId: "sku-1", qty: "2" }] })).toBe(true);
    });
  });

  describe("storage engine operations", () => {
    let mockStorage: Record<string, string> = {};

    beforeEach(() => {
      mockStorage = {};
      const localStorageMock = {
        getItem: vi.fn((key: string) => mockStorage[key] ?? null),
        setItem: vi.fn((key: string, value: string) => {
          mockStorage[key] = value;
        }),
        removeItem: vi.fn((key: string) => {
          delete mockStorage[key];
        }),
        clear: vi.fn(() => {
          mockStorage = {};
        }),
      };

      vi.stubGlobal("window", {
        localStorage: localStorageMock,
      });
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("writes and reads back a valid form draft", () => {
      const key = "kiran_draft_visit_123";
      const payload = { notes: "Requested 12 shampoo bottles", status: "interested" };

      const written = writeStoredDraft(key, payload);
      expect(written).toBe(true);

      const readBack = readStoredDraft<typeof payload>(key);
      expect(readBack).not.toBeNull();
      expect(readBack?.values).toEqual(payload);
      expect(readBack?.savedAt).toBeDefined();
    });

    it("removes draft cleanly from storage", () => {
      const key = "kiran_draft_order_456";
      writeStoredDraft(key, { sku: "sku-1" });

      removeStoredDraft(key);
      const readBack = readStoredDraft(key);
      expect(readBack).toBeNull();
    });

    it("handles corrupted JSON gracefully without throwing", () => {
      const key = "kiran_draft_corrupt";
      mockStorage[key] = "NOT_VALID_JSON{:::";

      const result = readStoredDraft(key);
      expect(result).toBeNull();
    });

    it("returns null if stored draft has missing values", () => {
      const key = "kiran_draft_missing_values";
      mockStorage[key] = JSON.stringify({ savedAt: new Date().toISOString() });

      const result = readStoredDraft(key);
      expect(result).toBeNull();
    });
  });
});
