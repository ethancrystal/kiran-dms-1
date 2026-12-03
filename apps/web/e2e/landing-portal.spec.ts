import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

test.describe("Root Landing Portal (/)", () => {
  const artifactsDir = fs.existsSync(path.join(process.cwd(), "apps", "web"))
    ? path.join(process.cwd(), "apps", "web", "artifacts", "landing-portal")
    : path.join(process.cwd(), "artifacts", "landing-portal");

  test.beforeAll(() => {
    if (!fs.existsSync(artifactsDir)) {
      fs.mkdirSync(artifactsDir, { recursive: true });
    }
  });

  test("1. Landing portal renders enterprise branding, live telemetry, and hero", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");

    // Verify Brand Header
    await expect(page.getByRole("heading", { name: "Kiran DMS", level: 1 })).toBeVisible();
    await expect(page.locator(".portal-brand-subtitle")).toContainText("Kiran Company · Karachi Wholesale Distribution");
    await expect(page.locator(".portal-telemetry")).toBeVisible();
    await expect(page.locator(".portal-location-tag")).toContainText("Karachi, PK");

    // Verify Hero Section
    await expect(page.locator(".portal-eyebrow")).toContainText("B2B Distribution Management System");
    await expect(page.getByRole("heading", { name: /Enterprise Salon Distribution/i, level: 2 })).toBeVisible();
    await expect(page.locator(".portal-hero-desc")).toBeVisible();

    // Verify KPI Stat Ribbon (Executive Slide Grade)
    const kpiRibbon = page.locator(".portal-kpi-ribbon");
    await expect(kpiRibbon).toBeVisible();
    await expect(kpiRibbon).toContainText("Offline-First");
    await expect(kpiRibbon).toContainText("Zero Float");
    await expect(kpiRibbon).toContainText("Dual Control");
    await expect(kpiRibbon).toContainText("SHA-256");

    // Capture visual artifact for desktop/initial viewport
    await page.screenshot({
      path: path.join(artifactsDir, "01-landing-portal-desktop.png"),
      fullPage: true,
    });
  });

  test("2. Landing portal provides accessible role cards, primary CTAs, and secondary paths", async ({ page }) => {
    await page.goto("/");

    // 1. Field Sales Rep PWA Card
    const repCard = page.locator(".portal-role-card").filter({ hasText: /Field Sales Rep/i });
    await expect(repCard).toBeVisible();
    const repCta = repCard.getByRole("link", { name: /Launch Field/i });
    await expect(repCta).toBeVisible();
    await expect(repCta).toHaveAttribute("href", "/app");
    await expect(repCard.getByRole("link", { name: /Route Plan/i })).toHaveAttribute("href", "/app/day");
    await expect(repCard.getByRole("link", { name: /Order Queue/i })).toHaveAttribute("href", "/app/orders");

    // 2. Salon Partners Portal Card
    const salonCard = page.locator(".portal-role-card").filter({ hasText: /Salon Partner/i });
    await expect(salonCard).toBeVisible();
    const salonCta = salonCard.getByRole("link", { name: /Access Salon Portal/i });
    await expect(salonCta).toBeVisible();
    await expect(salonCta).toHaveAttribute("href", "/salon/login");
    await expect(salonCard.getByRole("link", { name: /Account Overview/i })).toHaveAttribute("href", "/salon");

    // 3. Central Office Card
    const officeCard = page.locator(".portal-role-card").filter({ hasText: /Central Office/i });
    await expect(officeCard).toBeVisible();
    const officeCta = officeCard.getByRole("link", { name: /Enter Central Office/i });
    await expect(officeCta).toBeVisible();
    await expect(officeCta).toHaveAttribute("href", "/office");
    await expect(officeCard.getByRole("link", { name: /Office Login/i })).toHaveAttribute("href", "/office/login");
    await expect(officeCard.getByRole("link", { name: /Reset Password/i })).toHaveAttribute("href", "/forgot-password");

    // Verify Trust Pillars (Architectural Invariants)
    const trustSection = page.locator(".portal-trust-section");
    await expect(trustSection).toBeVisible();
    await expect(trustSection).toContainText("Zero-Float Paisa Math");
    await expect(trustSection).toContainText("AAL2 Central Governance");
    await expect(trustSection).toContainText("Van & Bag Limit Controls");

    // Verify Quick Utility Bar
    const quickBar = page.locator(".portal-quick-bar");
    await expect(quickBar).toBeVisible();
    await expect(quickBar.getByRole("link", { name: /Reset Office Password/i })).toHaveAttribute("href", "/forgot-password");
    await expect(quickBar.getByRole("link", { name: /Change Password/i })).toHaveAttribute("href", "/change-password");
    await expect(quickBar.getByRole("link", { name: /Staff Login/i })).toHaveAttribute("href", "/office/login");
  });

  test("3. Responsive mobile layout: no horizontal scrollbar overflow and accessible touch targets", async ({ page }) => {
    // low-end-android profile default: 360x640
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto("/");

    // Touch targets >= 44px
    const ctas = page.locator(".portal-btn-main");
    const count = await ctas.count();
    expect(count).toBeGreaterThanOrEqual(3);

    for (let i = 0; i < count; i++) {
      const box = await ctas.nth(i).boundingBox();
      expect(box).not.toBeNull();
      if (box) {
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
    }

    // Verify no horizontal overflow on mobile
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    // Capture visual artifact for mobile viewport
    await page.screenshot({
      path: path.join(artifactsDir, "02-landing-portal-mobile.png"),
      fullPage: true,
    });
  });
});
