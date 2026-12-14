import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { type Browser, expect, type Page, test } from "@playwright/test";
import pg from "pg";

// Page-level E2E for catalog routes that lacked navigation tests.
// Runs on the real local stack (scripts/e2e-stack-seed.mjs). Serial so the shared seed state works.

type P = { id: string; email: string; name: string };
const seed = JSON.parse(readFileSync(new URL("./.seed.json", import.meta.url), "utf8")) as {
  password: string;
  people: Record<"owner" | "manager" | "rep", P>;
  sku: { id: string; code: string; list_price_paisa: number };
  warehouse: { id: string; name: string };
  catalogueSalon: { id: string; name: string };
  productGroup: { name: string };
};
const { owner, rep } = seed.people;
const MAILPIT = process.env.KIRAN_STACK_MAILPIT_URL ?? "http://127.0.0.1:54324";

const secrets = new Map<string, string>();
const usedStep = new Map<string, number>();
function totp(secret: string, step: number) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of secret.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(ch).toString(2).padStart(5, "0");
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(Number.parseInt(bits.slice(i, i + 8), 2));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  const o = h[h.length - 1] & 0xf;
  return ((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).toString().padStart(6, "0");
}
async function freshCode(who: string) {
  const secret = secrets.get(who);
  if (!secret) throw new Error(`no TOTP secret captured for ${who}`);
  let step = Math.floor(Date.now() / 30_000);
  while (usedStep.get(who) === step) {
    await new Promise((r) => setTimeout(r, 1_000));
    step = Math.floor(Date.now() / 30_000);
  }
  usedStep.set(who, step);
  return totp(secret, step);
}
async function officeSignIn(page: Page, p: P) {
  await page.goto("/office/login");
  await page.getByLabel("Email").fill(p.email);
  await page.getByLabel("Password").fill(seed.password);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL(/\/office\/mfa/);
  const key = page.locator("code");
  const enrol = await key
    .first()
    .waitFor({ timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  if (enrol) {
    secrets.set(p.email, ((await key.first().textContent()) ?? "").trim());
  } else if (!secrets.has(p.email)) {
    const [factor] = await stackQuery<{ secret: string }>(
      `select f.secret from auth.mfa_factors f join auth.users u on u.id = f.user_id where u.email = $1 and f.factor_type = 'totp' and f.status = 'verified' order by f.created_at desc limit 1`,
      [p.email],
    );
    if (factor?.secret) secrets.set(p.email, factor.secret);
  }
  await page.getByLabel("6-digit code").fill(await freshCode(p.email));
  await page.getByRole("button", { name: "Verify" }).click();
  await page.waitForURL(/\/office$/);
}
async function newPage(browser: Browser) {
  const ctx = await browser.newContext();
  return ctx.newPage();
}
async function stackQuery<T extends pg.QueryResultRow = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  const dbUrl = process.env.KIRAN_STACK_DB_URL ?? "";
  expect(["127.0.0.1", "localhost"]).toContain(new URL(dbUrl).hostname);
  const c = new pg.Client({ connectionString: dbUrl });
  await c.connect();
  try {
    return (await c.query<T>(sql, params)).rows;
  } finally {
    await c.end();
  }
}

test.describe.configure({ mode: "serial" });

test.describe("Catalog coverage: office pages that had no page-level test", () => {
  test("office sign-in and overview smoke", async ({ page }) => {
    await officeSignIn(page, owner);
    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Office" })).toBeVisible();
  });

  test("office audit page renders the append-only trail (no DB rows on fresh stack)", async ({ page }) => {
    await officeSignIn(page, owner);
    await page.getByRole("navigation", { name: "Office" }).getByRole("link", { name: "Audit", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Audit trail" })).toBeVisible();
    await expect(page.getByText(/no events|Nothing here|empty/i)).toBeVisible();
    await expect(page.locator("p.error")).toHaveCount(0);
  });

  test("office deposits page renders and shows no rows on fresh stack", async ({ page }) => {
    await officeSignIn(page, owner);
    await page.getByRole("navigation", { name: "Office" }).getByRole("link", { name: "Deposits", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Deposits" })).toBeVisible();
    await expect(page.getByText(/no deposits|empty/i)).toBeVisible();
    await expect(page.locator("p.error")).toHaveCount(0);
  });

  test("office writeoffs page renders and shows no rows on fresh stack", async ({ page }) => {
    await officeSignIn(page, owner);
    await page.getByRole("navigation", { name: "Office" }).getByRole("link", { name: "Write-offs", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Write-offs" })).toBeVisible();
    await expect(page.getByText(/no write.?offs|empty/i)).toBeVisible();
    await expect(page.locator("p.error")).toHaveCount(0);
  });

  test("office receivables page renders ageing with no rows on fresh stack", async ({ page }) => {
    await officeSignIn(page, owner);
    await page.getByRole("navigation", { name: "Office" }).getByRole("link", { name: "Receivables", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Receivables" })).toBeVisible();
    await expect(page.getByText(/nothing is owed|empty/i)).toBeVisible();
    await expect(page.locator("p.error")).toHaveCount(0);
  });

  test("office territories page renders and allows adding a territory", async ({ page }) => {
    await officeSignIn(page, owner);
    await page.getByRole("navigation", { name: "Office" }).getByRole("link", { name: "Territories", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Territories" })).toBeVisible();
    const tname = `[Test] Territory ${Date.now()}`;
    await page.getByLabel("New territory").fill(tname);
    await page.getByRole("button", { name: "Add territory" }).click();
    await expect(page.getByText(`Added territory ${tname}.`)).toBeVisible();
    await expect(page.locator("section", { has: page.getByRole("heading", { name: tname }) })).toBeVisible();
    await expect(page.locator("p.error")).toHaveCount(0);
  });

  test("office people page renders and shows owner controls", async ({ page }) => {
    await officeSignIn(page, owner);
    await page.getByRole("navigation", { name: "Office" }).getByRole("link", { name: "People", exact: true }).click();
    await expect(page.getByRole("heading", { name: "People" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add a person" })).toBeVisible();
    await expect(page.locator("p.error")).toHaveCount(0);
  });

  test("office vault suppliers page renders and shows no rows on fresh stack", async ({ page }) => {
    await officeSignIn(page, owner);
    await page.getByRole("navigation", { name: "Office" }).getByRole("link", { name: "Vault suppliers", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Vault suppliers" })).toBeVisible();
    await expect(page.getByText(/no suppliers|empty/i)).toBeVisible();
    await expect(page.locator("p.error")).toHaveCount(0);
  });

  test("office investors list renders and individual investor page is reachable", async ({ page }) => {
    await officeSignIn(page, owner);
    await page.getByRole("navigation", { name: "Office" }).getByRole("link", { name: "Investors", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Investors" })).toBeVisible();
    // Add a dummy investor so the list is non-empty
    const name = `[Test] Investor ${Date.now()}`;
    await page.getByRole("form", { name: "Add an investor" }).getByLabel("Name").fill(name);
    await page.getByRole("form", { name: "Add an investor" }).getByRole("button", { name: "Add investor" }).click();
    await expect(page.getByText(`Investor ${name} added.`)).toBeVisible();
    await page.getByRole("link", { name, exact: true }).click();
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    await expect(page.locator("p.error")).toHaveCount(0);
  });
});

test.describe("Catalog coverage: rep PWA pages that had no page-level test", () => {
  // The rep sign-in uses email code; reuse pattern from office.spec.ts
  const CODE_LENGTH = 6;
  const MAIL_TRIES = 20;
  const MAIL_POLL_MS = 1_000;
  const MAIL_CLOCK_SLACK_MS = 5_000;

  async function mailedCode(email: string, since: number) {
    const tries = Array.from({ length: MAIL_TRIES });
    const found = await tries.reduce<Promise<string>>(async (prev) => {
      const got = await prev;
      if (got) return got;
      await new Promise((r) => setTimeout(r, MAIL_POLL_MS));
      const list = (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json()) as {
        messages?: Array<{ ID: string; Created: string }>;
      };
      const latest = (list.messages ?? []).find((m) => Date.parse(m.Created) >= since - MAIL_CLOCK_SLACK_MS);
      if (!latest) return "";
      const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${latest.ID}`)).json()) as { Text?: string; HTML?: string };
      const text = `${msg.Text ?? ""} ${msg.HTML ?? ""}`;
      return text.match(/\b(\d{6})\b/)?.[1] ?? "";
    }, Promise.resolve(""));
    expect(found, "the one-time code e-mail reached the local mail catcher").toHaveLength(CODE_LENGTH);
    return found;
  }

  test("rep outbox page renders and shows the queue status", async ({ browser, page }) => {
    await page.goto("/app/login");
    await page.getByLabel(/Email/).fill(rep.email);
    const asked = Date.now();
    await page.getByRole("button", { name: /Send code/ }).click();
    const token = await mailedCode(rep.email, asked);
    await page.getByLabel(/Code/).fill(token);
    await page.getByRole("button", { name: /Sign in/ }).click();
    await page.waitForURL(/\/app$/);

    // Rep's phone needs office approval first; use owner to approve
    const office = await newPage(browser);
    await officeSignIn(office, owner);
    await office.getByRole("link", { name: "Devices", exact: true }).click();
    const row = office.getByRole("row", { name: new RegExp(rep.name.replace(/[[\]]/g, "\\$&")) });
    await row.getByRole("button", { name: "Approve" }).click();
    await row.getByRole("button", { name: "Approve" }).click();
    await expect(office.getByTestId("device-notice")).toHaveText(`Approved ${rep.name}'s phone.`);

    await page.reload();
    await expect(page.getByText("This phone is approved.")).toBeVisible();

    // Now navigate to outbox
    await page.goto("/app/outbox");
    await expect(page.getByRole("heading", { name: "Outbox" })).toBeVisible();
    await expect(page.locator("p.error")).toHaveCount(0);
  });

  test("rep order-notes page renders", async ({ browser, page }) => {
    // Reuse the already-approved rep session from the previous test by using a new context
    const office = await newPage(browser);
    await officeSignIn(office, owner);
    await office.getByRole("link", { name: "Devices", exact: true }).click();
    const row = office.getByRole("row", { name: new RegExp(rep.name.replace(/[[\]]/g, "\\$&")) });
    await row.getByRole("button", { name: "Approve" }).click();
    await row.getByRole("button", { name: "Approve" }).click();

    await page.goto("/app/login");
    await page.getByLabel(/Email/).fill(rep.email);
    const asked = Date.now();
    await page.getByRole("button", { name: /Send code/ }).click();
    const token = await mailedCode(rep.email, asked);
    await page.getByLabel(/Code/).fill(token);
    await page.getByRole("button", { name: /Sign in/ }).click();
    await page.waitForURL(/\/app$/);

    await page.goto("/app/order-notes");
    await expect(page.getByRole("heading", { name: "Order notes" })).toBeVisible();
    await expect(page.locator("p.error")).toHaveCount(0);
  });

  test("rep receipt page renders (404 or empty on fresh stack)", async ({ browser, page }) => {
    const office = await newPage(browser);
    await officeSignIn(office, owner);
    await office.getByRole("link", { name: "Devices", exact: true }).click();
    const row = office.getByRole("row", { name: new RegExp(rep.name.replace(/[[\]]/g, "\\$&")) });
    await row.getByRole("button", { name: "Approve" }).click();
    await row.getByRole("button", { name: "Approve" }).click();

    await page.goto("/app/login");
    await page.getByLabel(/Email/).fill(rep.email);
    const asked = Date.now();
    await page.getByRole("button", { name: /Send code/ }).click();
    const token = await mailedCode(rep.email, asked);
    await page.getByLabel(/Code/).fill(token);
    await page.getByRole("button", { name: /Sign in/ }).click();
    await page.waitForURL(/\/app$/);

    // Use a non-existent ID; the page should render a not-found or empty state gracefully
    await page.goto("/app/receipts/00000000-0000-4000-8000-000000000000");
    // Either a branded 404 or a "not found" message - both are acceptable for non-existent data
    const heading = page.getByRole("heading", { level: 1 });
    await expect(heading).toBeVisible();
    await expect(page.locator("p.error")).toHaveCount(0);
  });
});

test.describe("Catalog coverage: public shop category detail page", () => {
  test("shop category page renders without error on fresh stack", async ({ page }) => {
    // The stack seeds no categories; the page should render cleanly with an empty state
    await page.goto("/shop/test-category");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("p.error")).toHaveCount(0);
  });
});