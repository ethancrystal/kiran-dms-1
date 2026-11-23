import { BulkCatalogueRowSchema, BulkStockReceiptRowSchema } from "@kiran/shared";
import { expect, test } from "@playwright/test";

// Verifies standalone PWA assets, validation schemas, public shop shell, and fail-closed API guards.

test("Web App Manifest serves valid PWA metadata and icons", async ({ request }) => {
  const res = await request.get("/manifest.webmanifest");
  expect(res.ok()).toBe(true);
  const body = (await res.json()) as { name?: string; start_url?: string; icons?: Array<{ src: string }> };
  expect(body.name).toContain("Kiran");
  expect(body.start_url).toBe("/app");
  expect((body.icons ?? []).some((i) => i.src.includes("icon-192x192.png"))).toBe(true);
});

test("Offline fallback page renders recovery guidance", async ({ page }) => {
  await page.goto("/offline");
  await expect(page.getByRole("heading", { name: /no connection/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /open waiting to send/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /back to today/i })).toBeVisible();
});

test("Public storefront index renders cleanly without error", async ({ page }) => {
  await page.goto("/shop");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

// The invoice PDF route ships with PR #145 (feat/p1-31-invoice-pdf), which this port does not
// duplicate (the ported copy was superseded); its 400-on-a-malformed-id behaviour is asserted
// with that work, not here.

test("Reminder cron endpoint fails closed (401) when unauthenticated", async ({ request }) => {
  const res = await request.post("/api/cron/reminders");
  expect(res.status()).toBe(401);
});

test("Excel/CSV parse endpoint fails closed (401) when unauthenticated", async ({ request }) => {
  const res = await request.post("/api/import/parse");
  expect(res.status()).toBe(401);
});

test("Shared bulk import schemas validate valid and invalid rows strictly", () => {
  const okCat = BulkCatalogueRowSchema.safeParse({
    group_name: "Serums",
    default_cycle_days: 30,
    brand_label: "Kiran",
    product_name: "Silk Serum",
    description: null,
    sku_code: "sr-100",
    variant: "100ml",
    unit: "ml",
    size_value: 100,
    units_per_carton: 12,
    barcode: null,
    list_price_paisa: 150000,
  });
  expect(okCat.success).toBe(true);
  if (okCat.success) expect(okCat.data.sku_code).toBe("SR-100");

  const badStock = BulkStockReceiptRowSchema.safeParse({
    sku_code: "SR-100",
    qty: 0,
  });
  expect(badStock.success).toBe(false);
});
