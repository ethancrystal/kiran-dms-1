import { expect, test } from "@playwright/test";

// Response hardening across every surface the app serves (doc 06 §7). The rep page asserts these
// headers for /app itself; office and salon must not drift away from it, so all three are checked
// here together.
//
// Key hygiene is deliberately NOT duplicated here. `scripts/service-role-scan.mjs` is the gate for
// it, and CI runs it over the source and the built bundle
// (`node scripts/service-role-scan.mjs --bundle apps/web/.next/static`): the source half fails on
// any reference to the key name, the bundle half on a key value or a token carrying the privileged
// role claim. Repeating those key-name literals in a test file would fail the source half while
// proving nothing.

const SURFACES = ["/app/login", "/office/login", "/salon/login"];

test("every surface serves the baseline security headers", async ({ request }) => {
  for (const path of SURFACES) {
    const res = await request.get(path);
    const h = res.headers();
    expect(h["x-frame-options"], path).toBe("DENY");
    expect(h["x-content-type-options"], path).toBe("nosniff");
    expect(h["content-security-policy"], path).toContain("frame-ancestors 'none'");
    expect(h["x-powered-by"], path).toBeUndefined();
  }
});

test("the instance tag is present on every gated surface", async ({ request }) => {
  for (const path of SURFACES) {
    const res = await request.get(path);
    expect(res.headers()["x-kiran-instance"], path).toMatch(/^(field|kiran-dms)$/);
  }
});