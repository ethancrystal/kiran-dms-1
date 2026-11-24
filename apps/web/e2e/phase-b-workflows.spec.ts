import { expect, test } from "@playwright/test";

// Phase B acceptance, public sign-in journeys. No real auth server: OTP requests are intercepted.
// Each journey asserts the visible feedback and that a second code can be requested after a delay.

const OK = { status: 200, contentType: "application/json", body: "{}" };

async function reachCodeStep(page: import("@playwright/test").Page, path: string, email: string) {
  await page.route("**/auth/v1/otp**", (route) => route.fulfill(OK));
  await page.goto(path);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(page.getByText(`We emailed a 6-digit code to ${email}.`)).toBeVisible();
  await expect(page.getByText(/Check your inbox and spam folder for the 6-digit code/)).toBeVisible();
}

test("the rep code step announces the code and offers one resend with a cooldown", async ({ page }) => {
  let asked = 0;
  await page.route("**/auth/v1/otp**", (route) => {
    asked += 1;
    return route.fulfill(OK);
  });
  await page.goto("/app/login");
  await page.getByLabel("Email").fill("rep.test@example.test");
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(page.getByText("We emailed a 6-digit code to rep.test@example.test.")).toBeVisible();
  await expect(page.getByText(/Check your inbox and spam folder for the 6-digit code/)).toBeVisible();
  await expect(page.getByTestId("notice").filter({ hasText: "Code sent" })).toBeVisible();

  const resend = page.getByRole("button", { name: /Resend code/ });
  await expect(resend).toBeEnabled();
  await resend.click();
  await expect(page.getByRole("button", { name: /Resend code in \d+s/ })).toBeDisabled();
  await expect(page.getByTestId("notice").filter({ hasText: "A new code is on its way" })).toBeVisible();
  expect(asked).toBe(2);
});

test("the salon code step offers the same recovery path", async ({ page }) => {
  await reachCodeStep(page, "/salon/login", "salon.test@example.test");
  await expect(page.getByTestId("notice").filter({ hasText: "Code sent" })).toBeVisible();
  await page.getByRole("button", { name: "Resend code" }).click();
  await expect(page.getByRole("button", { name: /Resend code in \d+s/ })).toBeDisabled();
  await expect(page.getByText("A new code is on its way. Check your inbox.")).toBeVisible();
});

test("a wrong sign-in code points the rep and the salon to a new one", async ({ page }) => {
  await page.route("**/auth/v1/verify**", (route) =>
    route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ code: 400, msg: "invalid" }) }),
  );
  for (const [path, email] of [
    ["/app/login", "rep.test@example.test"],
    ["/salon/login", "salon.test@example.test"],
  ]) {
    await reachCodeStep(page, path, email);
    await page.getByLabel("Code").fill("123456");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert").filter({ hasText: /Wrong or expired code\. Send a new one/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Resend code/ })).toBeVisible();
  }
});
