"use client";

// Same-tab, per-user cache for rep reads (NFR-01, H-14).
// Persistent caching is deliberately disabled until it can use the outbox's encrypted IndexedDB store.
// No salon, visit, route, order or stock data is written to localStorage.

import { supabaseBrowser } from "@/lib/supabase/browser";

export const CACHE_PREFIX = "kiran_rcache_";
export type CachedItem<T> = { data: T; cachedAt: string };
const entries = new Map<string, CachedItem<unknown>>();

export function getCacheKey(scope: string, userId?: string | null): string {
  return userId ? `${CACHE_PREFIX}${userId}_${scope}` : `${CACHE_PREFIX}anonymous_${scope}`;
}

export function readStoredCache<T>(key: string): CachedItem<T> | null {
  const item = entries.get(key);
  return item ? (item as CachedItem<T>) : null;
}

export function writeStoredCache<T>(key: string, data: T): boolean {
  entries.set(key, { data, cachedAt: new Date().toISOString() });
  return true;
}

export function clearStoredCache(userId?: string | null): void {
  if (!userId) {
    entries.clear();
    return;
  }
  const prefix = `${CACHE_PREFIX}${userId}_`;
  for (const key of entries.keys()) if (key.startsWith(prefix)) entries.delete(key);
}

/** Use a per-user in-memory snapshot only for transport/offline failures, never permission refusals. */
export async function readWithCache<T>(scope: string, fetcher: () => Promise<T>, userId?: string | null): Promise<T> {
  let owner = userId ?? null;
  if (!owner) {
    try {
      owner = (await supabaseBrowser().auth.getSession()).data.session?.user.id ?? null;
    } catch {
      owner = null;
    }
  }
  if (!owner) return fetcher();
  const key = getCacheKey(scope, owner);
  try {
    const fresh = await fetcher();
    if (fresh !== null && fresh !== undefined) writeStoredCache(key, fresh);
    return fresh;
  } catch (error) {
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    const message = error instanceof Error ? error.message : String(error);
    const network = offline || /network|fetch|failed to fetch|load failed|connection refused|timeout|timed out/i.test(message);
    if (/42501|denied|unapproved|not ready|waiting for approval/i.test(message)) throw error;
    if (network) {
      const cached = readStoredCache<T>(key);
      if (cached) return cached.data;
    }
    throw error;
  }
}