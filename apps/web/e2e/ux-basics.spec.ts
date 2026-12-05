import { expect, test } from "@playwright/test";

// Phase A audit acceptance: every route names its page in the browser tab (F10), and an unknown
// route gets a real not-found screen instead of Next's default (F1). No auth server is involved:
// these three pages are public.

test("each sign-in surface names its page in the browser tab", async ({ page }) => {
  await page.goto("/app/login");
  await expect(page).toHaveTitle("Sign in · Kiran DMS");

  await page.goto("/office/login");
  await expect(page).toHaveTitle("Office sign in · Kiran DMS");

  await page.goto("/salon/login");
  await expect(page).toHaveTitle("Salon sign in · Kiran DMS");
});

test("an unknown route shows the shared not-found card", async ({ page }) => {
  // Outside the gated surfaces: /office, /app and /salon redirect a signed-out visitor to their
  // sign-in pages by design (proxy.ts), so they cannot show a 404 to this visitor.
  const res = await page.goto("/does-not-exist");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Today" })).toHaveAttribute("href", "/app");
});

test("clicking the Kiran DMS logo takes the user back to home", async ({ page }) => {
  for (const route of ["/app/login", "/office/login", "/salon/login", "/forgot-password"]) {
    await page.goto(route);
    const homeLink = page.getByRole("link", { name: /Kiran DMS/i });
    await expect(homeLink).toBeVisible();
    await expect(homeLink).toHaveAttribute("href", "/");
    await homeLink.click();
    await expect(page).toHaveURL(/\/$/);
  }
});
