import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearStoredCache, getCacheKey, readStoredCache, readWithCache, writeStoredCache } from "./read-cache";

describe("read-cache (NFR-01, H-14)", () => {
  beforeEach(() => clearStoredCache());
  afterEach(() => {
    clearStoredCache();
    vi.unstubAllGlobals();
  });

  it("caches successful reads under a user-isolated key", async () => {
    const result = await readWithCache("my_salons", async () => [{ id: "s1" }], "user-123");
    expect(result).toEqual([{ id: "s1" }]);
    expect(readStoredCache(getCacheKey("my_salons", "user-123"))?.data).toEqual(result);
    expect(readStoredCache(getCacheKey("my_salons", "user-456"))).toBeNull();
  });

  it("uses the same user's snapshot on a network failure", async () => {
    writeStoredCache(getCacheKey("my_route", "user-123"), [{ stop_id: "stop-1" }]);
    await expect(
      readWithCache(
        "my_route",
        async () => {
          throw new Error("Failed to fetch");
        },
        "user-123",
      ),
    ).resolves.toEqual([{ stop_id: "stop-1" }]);
  });

  it("does not mask permission or device-approval errors", async () => {
    writeStoredCache(getCacheKey("my_route", "user-123"), [{ stop_id: "stop-1" }]);
    await expect(
      readWithCache(
        "my_route",
        async () => {
          throw new Error("42501: device is waiting for approval");
        },
        "user-123",
      ),
    ).rejects.toThrow("42501");
  });

  it("clears only the selected user's in-memory snapshots", () => {
    writeStoredCache(getCacheKey("day", "user-1"), { day: "2026-12-06" });
    writeStoredCache(getCacheKey("day", "user-2"), { day: "2026-12-06" });
    clearStoredCache("user-1");
    expect(readStoredCache(getCacheKey("day", "user-1"))).toBeNull();
    expect(readStoredCache(getCacheKey("day", "user-2"))).not.toBeNull();
  });
});