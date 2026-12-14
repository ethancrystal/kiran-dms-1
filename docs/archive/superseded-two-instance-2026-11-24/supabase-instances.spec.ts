import { expect, test } from "@playwright/test";

// The two-instance rule, observed from the outside (MJ, 2026-11-24): every gated response carries
// `x-kiran-instance`, so which project a route belongs to is a fact about the running app, not a
// convention someone has to remember. /app belongs to `field`; office, salon portal and invites
// belong to `kiran-dms`. No data is read here, so the test does not need a live backend.

test("the instance header names the owner of each surface", async ({ request }) => {
  const cases: Array<[string, string]> = [
    ["/app/login", "field"],
    ["/office/login", "kiran-dms"],
    ["/salon/login", "kiran-dms"],
  ];
  for (const [path, instance] of cases) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.headers()["x-kiran-instance"], path).toBe(instance);
  }
});

test("a signed-out rep route redirects inside the field surface and keeps its tag", async ({ request }) => {
  const res = await request.get("/app/route", { maxRedirects: 0 });
  expect(res.status()).toBeGreaterThanOrEqual(300);
  expect(res.status()).toBeLessThan(400);
  expect(res.headers()["location"]).toContain("/app/login");
  expect(res.headers()["x-kiran-instance"]).toBe("field");
});

test("a signed-out office route redirects to the office sign-in and stays on kiran-dms", async ({ request }) => {
  const res = await request.get("/office/stock", { maxRedirects: 0 });
  expect(res.status()).toBeGreaterThanOrEqual(300);
  expect(res.status()).toBeLessThan(400);
  expect(res.headers()["location"]).toContain("/office/login");
  expect(res.headers()["x-kiran-instance"]).toBe("kiran-dms");
});

test("a signed-out salon route redirects to the salon sign-in and stays on kiran-dms", async ({ request }) => {
  const res = await request.get("/salon", { maxRedirects: 0 });
  expect(res.status()).toBeGreaterThanOrEqual(300);
  expect(res.status()).toBeLessThan(400);
  expect(res.headers()["location"]).toContain("/salon/login");
  expect(res.headers()["x-kiran-instance"]).toBe("kiran-dms");
});

test("the public rep sign-in page is not a redirect and still carries the field tag", async ({ request }) => {
  const res = await request.get("/app/login", { maxRedirects: 0 });
  expect(res.status()).toBe(200);
  expect(res.headers()["x-kiran-instance"]).toBe("field");
});