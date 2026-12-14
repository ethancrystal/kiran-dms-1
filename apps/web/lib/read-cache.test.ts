import { describe, expect, it } from "vitest";
import { createReadCache, isNetworkFailure } from "./read-cache";

// The policy under test is what a rep sees when the signal drops: a remembered answer, marked as
// remembered, and never a cached answer standing in for a refusal by the database.

const offline = () => {
  throw new TypeError("Failed to fetch");
};
const refused = () => {
  throw Object.assign(new Error("permission denied"), { status: 403 });
};

describe("isNetworkFailure", () => {
  it("recognises the shapes a dropped connection takes", () => {
    expect(isNetworkFailure(new TypeError("Failed to fetch"))).toBe(true);
    expect(isNetworkFailure(Object.assign(new Error("x"), { status: 0 }))).toBe(true);
    expect(isNetworkFailure(new Error("load failed"))).toBe(true);
    expect(isNetworkFailure(new Error("The operation timed out"))).toBe(true);
  });

  it("does not treat a refusal as a network problem", () => {
    expect(isNetworkFailure(Object.assign(new Error("permission denied"), { status: 403 }))).toBe(false);
    expect(isNetworkFailure(new Error("not allowed to check in"))).toBe(false);
    expect(isNetworkFailure(null)).toBe(false);
  });
});

describe("createReadCache", () => {
  it("caches a live answer and reports it as live", async () => {
    const cache = createReadCache(() => 1000);
    const first = await cache.cached("rep1:route", async () => ({ stops: 3 }));
    expect(first).toEqual({ data: { stops: 3 }, fromCache: false, cachedAt: null });
    expect(cache.peek("rep1:route")).toEqual({ value: { stops: 3 }, cachedAt: 1000 });
  });

  it("answers from cache when the network drops, and says so", async () => {
    const cache = createReadCache(() => 2000);
    await cache.cached("rep1:route", async () => ({ stops: 3 }));
    const second = await cache.cached("rep1:route", async () => offline());
    expect(second).toEqual({ data: { stops: 3 }, fromCache: true, cachedAt: 2000 });
  });

  it("never answers a refusal from cache", async () => {
    const cache = createReadCache();
    await cache.cached("rep1:route", async () => ({ stops: 3 }));
    await expect(cache.cached("rep1:route", async () => refused())).rejects.toThrow("permission denied");
  });

  it("rethrows a network failure when nothing was ever cached", async () => {
    const cache = createReadCache();
    await expect(cache.cached("rep2:route", async () => offline())).rejects.toThrow("Failed to fetch");
  });

  it("keeps one user's entry away from another", async () => {
    const cache = createReadCache();
    await cache.cached("rep1:route", async () => ({ stops: 3 }));
    await expect(cache.cached("rep2:route", async () => offline())).rejects.toThrow("Failed to fetch");
  });

  it("refreshes the cached value on the next successful read", async () => {
    const cache = createReadCache(() => 3000);
    await cache.cached("k", async () => 1);
    await cache.cached("k", async () => 2);
    expect(cache.peek("k")).toEqual({ value: 2, cachedAt: 3000 });
  });

  it("forgets everything on clear", async () => {
    const cache = createReadCache();
    await cache.cached("k", async () => 1);
    cache.clear();
    await expect(cache.cached("k", async () => offline())).rejects.toThrow("Failed to fetch");
  });
});