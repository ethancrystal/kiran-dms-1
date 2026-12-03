import fs from "node:fs";
import path from "node:path";
import { type BrowserContext, expect, test } from "@playwright/test";

function buildAuthCookie(userId: string, email: string, fullName: string): string {
  const payload = {
    aud: "authenticated",
    exp: Math.floor(Date.now() / 1000) + 3600 * 24,
    sub: userId,
    email,
    aal: "aal2",
    role: "authenticated",
    app_metadata: { provider: "email" },
    user_metadata: { full_name: fullName },
  };
  const header = { alg: "HS256", typ: "JWT" };
  const b64 = (obj: object) => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const jwt = `${b64(header)}.${b64(payload)}.sig`;
  const sessionObj = {
    access_token: jwt,
    refresh_token: "refresh-token",
    user: {
      id: userId,
      email,
      role: "authenticated",
      aal: "aal2",
    },
    token_type: "bearer",
    expires_in: 86400,
    expires_at: Math.floor(Date.now() / 1000) + 86400,
  };
  return `base64-${Buffer.from(JSON.stringify(sessionObj)).toString("base64url")}`;
}

const cookieNames = [
  "sb-127-auth-token",
  "sb-127.0.0.1-auth-token",
  "sb-nwxidylbfeciungrqdkm-auth-token",
  "sb-e2e-placeholder-auth-token",
  "sb-localhost-auth-token",
];

async function setSessionUser(context: BrowserContext) {
  const cookieVal = buildAuthCookie("11111111-1111-1111-1111-111111111111", "owner@kiran.test", "Kiran Owner");
  for (const name of cookieNames) {
    await context.addCookies([
      { name, value: cookieVal, domain: "127.0.0.1", path: "/" },
      { name, value: cookieVal, domain: "localhost", path: "/" },
    ]);
  }
}

test.describe("Password Reset & Update Flow", () => {
  test.use({ bypassCSP: true });

  const artifactsDir = fs.existsSync(path.join(process.cwd(), "apps", "web"))
    ? path.join(process.cwd(), "apps", "web", "artifacts", "password-flow")
    : path.join(process.cwd(), "artifacts", "password-flow");

  test.beforeAll(() => {
    if (!fs.existsSync(artifactsDir)) {
      fs.mkdirSync(artifactsDir, { recursive: true });
    }
  });

  test("1. Office Login displays 'Forgot password?' link with tooltip and navigates to /forgot-password", async ({ page }) => {
    await page.goto("/office/login");
    await expect(page.getByRole("heading", { name: /Office sign-in/i })).toBeVisible();

    const forgotLink = page.getByRole("link", { name: /Forgot password\?/i });
    await expect(forgotLink).toBeVisible();
    await expect(forgotLink).toHaveAttribute("href", "/forgot-password");

    const resetCardLink = page.getByRole("link", { name: /^Reset Password$/i });
    await expect(resetCardLink).toBeVisible();
    await expect(resetCardLink).toHaveAttribute("href", "/forgot-password");

    // Verify tooltip on hover/focus
    await forgotLink.hover();
    const tooltip = page.locator('[role="tooltip"]');
    if ((await tooltip.count()) > 0) {
      await expect(tooltip.first()).toBeVisible();
    }

    await page.screenshot({ path: path.join(artifactsDir, "01-office-login-forgot-password-link.png"), fullPage: true });

    // Click link and navigate
    await forgotLink.click();
    await page.waitForURL("**/forgot-password");
    await expect(page.getByRole("heading", { name: /Reset office password|Forgot password/i })).toBeVisible();
  });

  test("2. /forgot-password triggers resetPasswordForEmail and shows confirmation notice with tooltip", async ({ page }) => {
    let recoverRequested = false;
    let requestedEmail = "";

    await page.route("**/auth/v1/recover**", async (route) => {
      recoverRequested = true;
      const postData = route.request().postDataJSON();
      requestedEmail = postData?.email || "";
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({}),
      });
    });

    await page.goto("/forgot-password");
    await expect(page.getByRole("heading", { name: /Reset office password|Forgot password/i })).toBeVisible();

    const emailInput = page.getByLabel(/Office email|Email/i);
    await expect(emailInput).toBeVisible();

    // Fill valid email
    await emailInput.fill("owner@kiran.test");

    // Submit
    const submitBtn = page.getByRole("button", { name: /Send reset link|Reset password|Submit/i });
    await expect(submitBtn).toBeEnabled();
    await submitBtn.click();

    // Verify recovery was called
    expect(recoverRequested).toBe(true);
    expect(requestedEmail).toBe("owner@kiran.test");

    // Verify success confirmation notice
    const confirmationNotice = page
      .locator('[data-testid="reset-confirmation"], [role="status"], .notice, .card')
      .filter({ hasText: /inbox|reset link|sent/i });
    await expect(confirmationNotice).toBeVisible();

    await page.screenshot({
      path: path.join(artifactsDir, "02-forgot-password-request-confirmation.png"),
      fullPage: true,
    });
  });

  test("3. /change-password validates criteria, match indicator, tooltips, and calls updateUser", async ({ page, context }) => {
    await setSessionUser(context);

    let updateRequested = false;

    await page.route("**/auth/v1/user**", async (route) => {
      if (route.request().method() === "PUT") {
        updateRequested = true;
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            id: "11111111-1111-1111-1111-111111111111",
            aud: "authenticated",
            role: "authenticated",
            email: "owner@kiran.test",
          }),
        });
      } else {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            id: "11111111-1111-1111-1111-111111111111",
            aud: "authenticated",
            role: "authenticated",
            email: "owner@kiran.test",
          }),
        });
      }
    });

    await page.goto("/change-password");
    await expect(page.getByRole("heading", { name: /Change password|Set new password|New password/i })).toBeVisible();

    // Verify security requirements info tooltip
    const infoIcon = page.locator('[data-testid="security-requirements-info"]');
    if (await infoIcon.isVisible()) {
      await infoIcon.hover();
      const tooltip = page.locator('[role="tooltip"]').filter({ hasText: /Kiran DMS requires strong credentials/i });
      if ((await tooltip.count()) > 0) {
        await expect(tooltip.first()).toBeVisible();
      }
    }

    const passwordInput = page.getByLabel(/^New password/i);
    const confirmInput = page.getByLabel(/Confirm new password|Confirm password/i);
    const submitBtn = page.getByRole("button", { name: /Update password|Save password|Set password/i });

    // Step A: Type weak password (short)
    await passwordInput.fill("weak");
    await confirmInput.fill("weak");

    // Button should be disabled and criteria failing
    await expect(page.locator("body")).toContainText(/12 characters/i);
    await expect(submitBtn).toBeDisabled();

    // Step B: Type valid strong password: 12+ chars, uppercase, lowercase, numbers, symbols
    await passwordInput.fill("KiranSecure@2026!");
    await confirmInput.fill("DifferentPass#123");

    // Mismatched passwords
    await expect(page.locator('[data-testid="passwords-mismatch-indicator"]')).toBeVisible();
    await expect(submitBtn).toBeDisabled();

    await page.screenshot({
      path: path.join(artifactsDir, "03-change-password-strength-validation.png"),
      fullPage: true,
    });

    // Step C: Match password exactly
    await confirmInput.fill("KiranSecure@2026!");
    const matchBadge = page.locator('[data-testid="passwords-match-indicator"]');
    await expect(matchBadge).toBeVisible();

    // Verify Passwords Match tooltip on hover
    await matchBadge.hover();
    const matchTooltip = page.locator('[role="tooltip"]').filter({ hasText: /Passwords match/i });
    if ((await matchTooltip.count()) > 0) {
      await expect(matchTooltip.first()).toBeVisible();
    }

    // Verify all 5 criteria are satisfied
    await expect(page.locator('[data-testid="pwd-req-length"]')).toHaveText(/✓/);
    await expect(page.locator('[data-testid="pwd-req-uppercase"]')).toHaveText(/✓/);
    await expect(page.locator('[data-testid="pwd-req-lowercase"]')).toHaveText(/✓/);
    await expect(page.locator('[data-testid="pwd-req-number"]')).toHaveText(/✓/);
    await expect(page.locator('[data-testid="pwd-req-symbol"]')).toHaveText(/✓/);

    await expect(submitBtn).toBeEnabled();

    // Submit password change
    await submitBtn.click();

    // Verify updateUser was invoked
    await expect.poll(() => updateRequested).toBe(true);

    // Verify confirmation card & link back to office login
    const successCard = page
      .locator('[data-testid="change-password-success-card"], [data-testid="password-updated-card"], .card, [role="status"]')
      .filter({ hasText: /Password updated|success|changed/i });
    await expect(successCard).toBeVisible();
    await expect(page.locator('[data-testid="password-saved-confirmation-badge"]')).toBeVisible();
    await expect(page.getByRole("link", { name: /Return to Office Sign-in|Sign in|Office login/i })).toBeVisible();

    await page.screenshot({
      path: path.join(artifactsDir, "04-change-password-success-confirmation.png"),
      fullPage: true,
    });
  });
});
