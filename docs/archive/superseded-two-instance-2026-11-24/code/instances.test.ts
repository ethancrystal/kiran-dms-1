import { afterEach, describe, expect, it, vi } from "vitest";

// The two-instance rule (MJ, 2026-11-24): /app runs on `field`, everything else on `kiran-dms`.
// These tests pin the routing table and the resolution precedence, not the hosted projects' state.

const FIELD_REF = "mbtrgtacikkqfyffbgbb";
const CORE_REF = "nwxidylbfeciungrqdkm";

/** Reload the module with a given env, since the NEXT_PUBLIC_* values are read at import time. */
async function load(env: Record<string, string> = {}) {
  vi.resetModules();
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  return await import("./instances");
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("flagInstanceTarget — the single routing rule", () => {
  it("sends the rep PWA to the field instance", async () => {
    const { flagInstanceTarget } = await load();
    expect(flagInstanceTarget("/app")).toBe("field");
    expect(flagInstanceTarget("/app/route")).toBe("field");
    expect(flagInstanceTarget("/app/salons/123")).toBe("field");
    expect(flagInstanceTarget("field")).toBe("field");
  });

  it("keeps office, salon portal, invites and the shop on kiran-dms", async () => {
    const { flagInstanceTarget } = await load();
    for (const path of ["/office", "/office/stock", "/salon", "/salon/invoices/1", "/invite/tok", "/shop", "/", "/apple"]) {
      expect(flagInstanceTarget(path), path).toBe("kiran-dms");
    }
    expect(flagInstanceTarget("office")).toBe("kiran-dms");
    expect(flagInstanceTarget("portal")).toBe("kiran-dms");
    expect(flagInstanceTarget("shop")).toBe("kiran-dms");
  });

  it("matches whole path segments, so /apple is not the field app", async () => {
    const { flagInstanceTarget } = await load();
    expect(flagInstanceTarget("/apple")).toBe("kiran-dms");
    expect(flagInstanceTarget("/app")).toBe("field");
  });

  it("falls back to the auth instance for anything it does not recognise", async () => {
    const { flagInstanceTarget } = await load();
    expect(flagInstanceTarget("/unknown")).toBe("kiran-dms");
    expect(flagInstanceTarget("")).toBe("kiran-dms");
  });
});

describe("surfaceOf", () => {
  it("names the surface behind a path", async () => {
    const { surfaceOf } = await load();
    expect(surfaceOf("/app/route")).toBe("field");
    expect(surfaceOf("/office/stock")).toBe("office");
    expect(surfaceOf("/salon")).toBe("portal");
    expect(surfaceOf("/invite/tok")).toBe("portal");
    expect(surfaceOf("/shop")).toBe("shop");
    expect(surfaceOf("/nothing-here")).toBeNull();
  });
});

describe("instance identity and defaults", () => {
  it("knows which instance is which", async () => {
    const { isFieldInstance, isKiranDmsInstance } = await load();
    expect(isFieldInstance("field")).toBe(true);
    expect(isFieldInstance("kiran-dms")).toBe(false);
    expect(isKiranDmsInstance("kiran-dms")).toBe(true);
    expect(isKiranDmsInstance("field")).toBe(false);
  });

  it("defaults to the two hosted projects MJ confirmed", async () => {
    const { defaultUrlFor, instanceRef } = await load();
    expect(defaultUrlFor("field")).toBe(`https://${FIELD_REF}.supabase.co`);
    expect(defaultUrlFor("kiran-dms")).toBe(`https://${CORE_REF}.supabase.co`);
    expect(instanceRef("field")).toBe(FIELD_REF);
    expect(instanceRef("kiran-dms")).toBe(CORE_REF);
  });
});

describe("resolveInstanceConfig", () => {
  it("reports an unconfigured pair with the hosted default, and does not claim to be routable", async () => {
    const { resolveInstanceConfig } = await load();
    const cfg = resolveInstanceConfig("field");
    expect(cfg.instance).toBe("field");
    expect(cfg.ref).toBe(FIELD_REF);
    expect(cfg.configured).toBe(false);
    expect(cfg.source).toBe("default");
    expect(cfg.enabled).toBe(false);
    expect(cfg.routable).toBe(false);
    expect(cfg.url).toBe(`https://${FIELD_REF}.supabase.co`);
  });

  it("takes the env pair when both parts are usable", async () => {
    const { resolveInstanceConfig } = await load({
      NEXT_PUBLIC_SUPABASE_URL: "https://local-stack.example.test",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "local-anon",
    });
    const cfg = resolveInstanceConfig("kiran-dms");
    expect(cfg.configured).toBe(true);
    expect(cfg.source).toBe("env");
    expect(cfg.url).toBe("https://local-stack.example.test");
    expect(cfg.routable).toBe(true);
  });

  it("rejects a placeholder URL with angle brackets and falls back to the hosted default", async () => {
    const { resolveInstanceConfig } = await load({
      NEXT_PUBLIC_SUPABASE_URL: "https://<PROJECT>.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "<anon key>",
    });
    const cfg = resolveInstanceConfig("kiran-dms");
    expect(cfg.configured).toBe(false);
    expect(cfg.source).toBe("default");
    expect(cfg.url).toBe(`https://${CORE_REF}.supabase.co`);
  });

  it("routes a path, not only an instance name", async () => {
    const { resolveInstanceConfig } = await load();
    expect(resolveInstanceConfig("/app/route").instance).toBe("field");
    expect(resolveInstanceConfig("/office/stock").instance).toBe("kiran-dms");
  });
});

describe("the field switch", () => {
  it("is off until NEXT_PUBLIC_FIELD_INSTANCE_ENABLED=true, even with a full env pair", async () => {
    const { resolveInstanceConfig, fieldInstanceEnabled } = await load({
      NEXT_PUBLIC_FIELD_SUPABASE_URL: `https://${FIELD_REF}.supabase.co`,
      NEXT_PUBLIC_FIELD_SUPABASE_ANON_KEY: "field-anon",
    });
    expect(fieldInstanceEnabled()).toBe(false);
    const cfg = resolveInstanceConfig("field");
    expect(cfg.configured).toBe(true);
    expect(cfg.enabled).toBe(false);
    expect(cfg.routable).toBe(false);
  });

  it("becomes routable only with the switch and the env pair", async () => {
    const { resolveInstanceConfig } = await load({
      NEXT_PUBLIC_FIELD_SUPABASE_URL: `https://${FIELD_REF}.supabase.co`,
      NEXT_PUBLIC_FIELD_SUPABASE_ANON_KEY: "field-anon",
      NEXT_PUBLIC_FIELD_INSTANCE_ENABLED: "true",
    });
    const cfg = resolveInstanceConfig("field");
    expect(cfg.enabled).toBe(true);
    expect(cfg.routable).toBe(true);
    expect(cfg.source).toBe("env");
  });
});

describe("resolveAuthConfig — auth is central", () => {
  it("always resolves to kiran-dms, whatever the path", async () => {
    const { resolveAuthConfig } = await load();
    expect(resolveAuthConfig().instance).toBe("kiran-dms");
    expect(resolveAuthConfig().ref).toBe(CORE_REF);
  });

  it("is never the field instance", async () => {
    const { resolveAuthConfig, isKiranDmsInstance } = await load();
    expect(isKiranDmsInstance(resolveAuthConfig().instance)).toBe(true);
  });
});

describe("isLiveBackend", () => {
  it("is false with no configured pair", async () => {
    const { isLiveBackend } = await load();
    expect(isLiveBackend()).toBe(false);
  });

  it("is true once any pair is configured", async () => {
    const { isLiveBackend } = await load({
      NEXT_PUBLIC_SUPABASE_URL: "https://local-stack.example.test",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "local-anon",
    });
    expect(isLiveBackend()).toBe(true);
  });
});

describe("instanceSummary", () => {
  it("lists both instances and never returns key material", async () => {
    const { instanceSummary } = await load({
      NEXT_PUBLIC_SUPABASE_URL: "https://local-stack.example.test",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "local-anon",
    });
    const rows = instanceSummary();
    expect(rows.map((r) => r.instance)).toEqual(["field", "kiran-dms"]);
    for (const row of rows) expect("anonKey" in row).toBe(false);
    expect(rows.find((r) => r.instance === "kiran-dms")?.keySet).toBe(true);
    expect(rows.find((r) => r.instance === "field")?.keySet).toBe(false);
  });
});