// The two Supabase projects Kiran DMS runs on, and only those two.
//
// MJ, 2026-11-24 (chat): "we will just use 2 supabases instance only and flag functions so it is
// easier for them to connect to correct instance".
//
//   field      https://mbtrgtacikkqfyffbgbb.supabase.co   field operations (/app): routes, pinned
//                                                         stops, visits, order notes, devices
//   kiran-dms  https://nwxidylbfeciungrqdkm.supabase.co   central auth (Google/email OTP, TOTP),
//                                                         office (/office), salon portal (/salon),
//                                                         invites (/invite), public shop (/shop)
//
// Auth is central: every session is issued by `kiran-dms`. A request to `field` carries that
// kiran-dms access token; it never signs anyone in on its own (see `resolveAuthConfig`).
//
// Two rules keep this file honest:
//   1. The hosted refs are defaults, not the only source. A local Supabase stack or a test build
//      overrides them through the env pair, so nothing here can point a test at production data.
//   2. NEXT_PUBLIC_* values are read as static expressions. Next.js inlines them into the client
//      bundle at build time; a computed `process.env[name]` would silently become undefined in the
//      browser. Do not replace the four constants below with a lookup table.

/** The canonical hosted project ref of each instance. Environment overrides do not change this map. */
export const INSTANCE_REFS = {
  field: "mbtrgtacikkqfyffbgbb",
  "kiran-dms": "nwxidylbfeciungrqdkm",
} as const;

/** The only two Supabase instances this application may talk to. */
export type SupabaseInstance = keyof typeof INSTANCE_REFS;

/** A user-facing surface. Several surfaces share the kiran-dms instance. */
export type AppSurface = "field" | "office" | "portal" | "shop";

/** Response header the proxy stamps so a route's target instance is observable, not guessed. */
export const INSTANCE_HEADER = "x-kiran-instance";

const FIELD_URL_ENV = process.env.NEXT_PUBLIC_FIELD_SUPABASE_URL ?? "";
const FIELD_KEY_ENV = process.env.NEXT_PUBLIC_FIELD_SUPABASE_ANON_KEY ?? "";
const CORE_URL_ENV = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const CORE_KEY_ENV = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

/**
 * A URL counts as configured only when it parses as an absolute http(s) URL. Placeholder values
 * copied from .env.example (https://<project-ref>.supabase.co) carry angle brackets, which
 * supabase-js throws on at client construction; rejecting them here keeps the app on its "not
 * configured" path instead of a 500. Brought in from the AI Studio staging run of 2026-11-21
 * (docs/integration/2026-11-21-ai-studio-staging-readiness.md), with the key-length rule dropped so
 * the e2e placeholder key stays valid (playwright.config.ts).
 */
export const isConfiguredUrl = (url: string): boolean => {
  if (!url || url.includes("<") || url.includes(">")) return false;
  try {
    const parsed = new URL(url);
    return (parsed.protocol === "https:" || parsed.protocol === "http:") && Boolean(parsed.hostname);
  } catch {
    return false;
  }
};

/** A key counts as configured when it is non-empty and carries no placeholder brackets. */
export const isConfiguredKey = (key: string): boolean => Boolean(key && !key.includes("<") && !key.includes(">"));

/** The hosted default for an instance, used when the env pair is absent. */
export const defaultUrlFor = (instance: SupabaseInstance): string => `https://${INSTANCE_REFS[instance]}.supabase.co`;

/** The project ref in force for an instance, read back from its URL when that URL names one. */
export function instanceRef(instance: SupabaseInstance): string {
  const url = instanceUrl(instance);
  const match = /^https:\/\/([a-z0-9]+)\.supabase\.(co|in)$/.exec(url);
  return match ? match[1] : INSTANCE_REFS[instance];
}

function instanceEnv(instance: SupabaseInstance): { url: string; key: string } {
  switch (instance) {
    case "field":
      return { url: FIELD_URL_ENV, key: FIELD_KEY_ENV };
    case "kiran-dms":
      return { url: CORE_URL_ENV, key: CORE_KEY_ENV };
  }
}

/** The URL in force for an instance: the env override when it is valid, else the hosted default. */
export function instanceUrl(instance: SupabaseInstance): string {
  const { url } = instanceEnv(instance);
  return isConfiguredUrl(url) ? url : defaultUrlFor(instance);
}

/** The public (anon/publishable) key in force for an instance, or "" when none is set. */
export function instanceAnonKey(instance: SupabaseInstance): string {
  const { key } = instanceEnv(instance);
  return isConfiguredKey(key) ? key : "";
}

/** True when both the URL and the key of an instance are usable. */
export function instanceConfigured(instance: SupabaseInstance): boolean {
  const { url, key } = instanceEnv(instance);
  return isConfiguredUrl(url) && isConfiguredKey(key);
}

/**
 * Field routing is opt-in: it switches on only with NEXT_PUBLIC_FIELD_INSTANCE_ENABLED=true, because
 * the field project must first be proven to carry the Kiran schema and to accept kiran-dms tokens.
 * Until then the flag functions still report `field` as the target, but nothing is sent there.
 */
export const fieldInstanceEnabled = (): boolean => process.env.NEXT_PUBLIC_FIELD_INSTANCE_ENABLED === "true";

/** True when any real backend pair is configured (the app is not on the placeholder path). */
export const isLiveBackend = (): boolean => instanceConfigured("kiran-dms") || instanceConfigured("field");

/** The surface a target names, or null when it is a path outside every known surface. */
export function surfaceOf(target: AppSurface | SupabaseInstance | string): AppSurface | null {
  if (target === "field" || target === "office" || target === "portal" || target === "shop") return target;
  const path = target;
  if (isUnder(path, "/app")) return "field";
  if (isUnder(path, "/office")) return "office";
  if (isUnder(path, "/salon") || isUnder(path, "/invite")) return "portal";
  if (isUnder(path, "/shop")) return "shop";
  return null;
}

/** Path-segment test: "/app" and "/app/route" match, "/apple" does not. */
function isUnder(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}?`);
}

/**
 * Map a surface or a route path to the instance that owns it. This is the one routing rule:
 * the rep PWA (/app) runs on `field`; office, salon portal, invites and the shop run on `kiran-dms`.
 * Anything unrecognised stays on the auth instance, the restrictive default.
 */
export function flagInstanceTarget(surfaceOrPath: AppSurface | SupabaseInstance | string): SupabaseInstance {
  return surfaceOf(surfaceOrPath) === "field" ? "field" : "kiran-dms";
}

/** True when the instance is the field operations project. */
export const isFieldInstance = (instance: SupabaseInstance): boolean => instance === "field";

/** True when the instance is the central kiran-dms project. */
export const isKiranDmsInstance = (instance: SupabaseInstance): boolean => instance === "kiran-dms";

export type InstanceConfig = {
  instance: SupabaseInstance;
  surface: AppSurface | null;
  ref: string;
  url: string;
  anonKey: string;
  /** URL and key are both usable. */
  configured: boolean;
  /** The switch for this instance is on (always true for kiran-dms). */
  enabled: boolean;
  /** `enabled` and `configured`: a request may be sent here. */
  routable: boolean;
  /** Where the pair came from: the environment, or this file's hosted default. */
  source: "env" | "default";
};

/** Resolve everything a client factory needs for a surface, a route path or an instance name. */
export function resolveInstanceConfig(target: AppSurface | SupabaseInstance | string): InstanceConfig {
  const instance = flagInstanceTarget(target);
  const env = instanceEnv(instance);
  const configured = instanceConfigured(instance);
  const enabled = isFieldInstance(instance) ? fieldInstanceEnabled() : true;
  return {
    instance,
    surface: surfaceOf(target),
    ref: instanceRef(instance),
    url: instanceUrl(instance),
    anonKey: instanceAnonKey(instance),
    configured,
    enabled,
    routable: configured && enabled,
    source: isConfiguredUrl(env.url) && isConfiguredKey(env.key) ? "env" : "default",
  };
}

/**
 * Where a session is issued. Auth is central on `kiran-dms` (MJ, 2026-11-24): the field instance
 * never signs anyone in, it only accepts the bearer token this instance issued.
 */
export const resolveAuthConfig = (): InstanceConfig => resolveInstanceConfig("kiran-dms");

/** A short label for screens and logs. */
export const instanceLabel = (instance: SupabaseInstance): string => (isFieldInstance(instance) ? "Field" : "Kiran DMS");

/** One line per instance for a diagnostic screen, with no key material. */
export function instanceSummary(): Array<Omit<InstanceConfig, "anonKey"> & { keySet: boolean }> {
  return (Object.keys(INSTANCE_REFS) as SupabaseInstance[]).map((instance) => {
    const { anonKey, ...rest } = resolveInstanceConfig(instance);
    return { ...rest, keySet: Boolean(anonKey) };
  });
}