"use client";
import type { AppRpcMap, StorefrontRpcMap } from "@kiran/shared";
import type { CachedResult } from "@/lib/read-cache";
import { readCache } from "@/lib/read-cache";
import { supabaseBrowser } from "@/lib/supabase/browser";

export type Role = "owner" | "manager" | "rep";

export type Session = {
  user_id?: string;
  full_name: string;
  role: Role;
  status: "active" | "suspended" | "offboarded";
  device_status: "pending" | "approved" | "revoked" | null;
};

/** The database's own words, or a fallback. Every rule is enforced there (doc 06 §2); the page only reports. */
export function messageOf(error: unknown, fallback = "The request was refused."): string {
  const m = (error as { message?: unknown } | null)?.message;
  return typeof m === "string" && m.trim() ? m : fallback;
}

/** Calls an app.* function on the single Kiran DMS Supabase project. */
export async function rpc<K extends keyof AppRpcMap>(fn: K, args?: AppRpcMap[K]["args"]): Promise<AppRpcMap[K]["result"]>;
export async function rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T>;
export async function rpc(fn: string, args: Record<string, unknown> = {}): Promise<unknown> {
  const { data, error } = await supabaseBrowser().schema("app").rpc(fn, args);
  if (error) throw new Error(messageOf(error));
  return data;
}

/** Calls a storefront.* function (B-62: the anonymous catalogue reads live in their own schema). */
export async function storefrontRpc<K extends keyof StorefrontRpcMap>(
  fn: K,
  args?: StorefrontRpcMap[K]["args"],
): Promise<StorefrontRpcMap[K]["result"]>;
export async function storefrontRpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T>;
export async function storefrontRpc(fn: string, args: Record<string, unknown> = {}): Promise<unknown> {
  const { data, error } = await supabaseBrowser().schema("storefront").rpc(fn, args);
  if (error) throw new Error(messageOf(error, "Could not load the shop catalogue."));
  return data;
}

/** Calls a vault_api.* function. Every call is grant-checked and AAL2-checked in the database. */
export async function vaultRpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabaseBrowser().schema("vault_api").rpc(fn, args);
  if (error) throw new Error(messageOf(error, "The vault refused this request."));
  return data as T;
}

/**
 * A read that survives a dropped signal. Keys must identify both the user and the data;
 * the cache never shares entries between users.
 */
export async function cachedRpc<T = unknown>(
  fn: string,
  args: Record<string, unknown>,
  cacheKey: string,
): Promise<CachedResult<T>> {
  return readCache.cached<T>(cacheKey, async () => {
    const { data, error, status } = await supabaseBrowser().schema("app").rpc(fn, args);
    if (error) throw Object.assign(new Error(messageOf(error)), { status });
    return data as T;
  });
}

/** Reads rows of a public table through RLS. Throws the database's message on refusal. */
export async function rows<T>(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await query;
  if (error) throw new Error(messageOf(error, "Could not load this list."));
  return (data ?? []) as T[];
}

export const db = () => supabaseBrowser();

export async function mySession(): Promise<Session | null> {
  return (await rpc<Session | null>("my_session")) ?? null;
}