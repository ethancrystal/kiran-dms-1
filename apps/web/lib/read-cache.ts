// Read cache for the rep PWA, harvested in shape from kiran-dms-google (2026-11-24, P1-56).
//
// google's `lib/outbox/read-cache.ts` seals each response in the user's encrypted IndexedDB cache and
// falls back to it when the network drops. That persistent half is NOT here: this repository's
// `store-idb.ts` is an outbox queue with a single encrypted record, and it exposes no generic
// get/put for arbitrary reads. Adding one is a change to a security-sensitive module and belongs in
// its own slice with its own review.
//
// What this module does provide, and tests: the network-failure test and the fallback policy, so the
// caller-facing behaviour is identical to google's and the storage underneath can be swapped without
// touching a page. The cache here lives for the life of the tab.

export type CachedResult<T> = {
  data: T;
  fromCache: boolean;
  cachedAt: number | null;
};

/**
 * True when a failed read looks like a network problem rather than a refusal. Only a network problem
 * may be answered from cache: a refusal is the database's answer and must reach the caller.
 */
export const isNetworkFailure = (error: unknown): boolean => {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  if (error instanceof TypeError) return true;
  if (typeof error === "object" && error !== null) {
    const status = "status" in error ? (error as { status?: unknown }).status : undefined;
    if (status === 0) return true;
    const message = "message" in error ? String((error as { message?: unknown }).message) : "";
    if (/failed to fetch|network|load failed|timeout|timed out|abort/i.test(message)) return true;
  }
  return false;
};

export type ReadCache = {
  /** Run `fetcher`; on success remember the value; on a network failure return the remembered one. */
  cached<T>(key: string, fetcher: () => Promise<T>): Promise<CachedResult<T>>;
  /** What is remembered for a key, for tests and diagnostics. */
  peek<T>(key: string): { value: T; cachedAt: number } | null;
  clear(): void;
};

/**
 * A tab-lifetime read cache. Keys are scoped by the caller, so two users on one device never share
 * an entry: pass a key that includes the user id, as `cachedRpc` does.
 */
export function createReadCache(now: () => number = Date.now): ReadCache {
  const entries = new Map<string, { value: unknown; cachedAt: number }>();

  return {
    async cached<T>(key: string, fetcher: () => Promise<T>): Promise<CachedResult<T>> {
      try {
        const value = await fetcher();
        entries.set(key, { value, cachedAt: now() });
        return { data: value, fromCache: false, cachedAt: null };
      } catch (error) {
        if (!isNetworkFailure(error)) throw error;
        const hit = entries.get(key);
        if (!hit) throw error;
        return { data: hit.value as T, fromCache: true, cachedAt: hit.cachedAt };
      }
    },
    peek<T>(key: string) {
      const hit = entries.get(key);
      return hit ? { value: hit.value as T, cachedAt: hit.cachedAt } : null;
    },
    clear() {
      entries.clear();
    },
  };
}

/** The cache a page should use; one per tab, so a second import shares it. */
export const readCache = createReadCache();