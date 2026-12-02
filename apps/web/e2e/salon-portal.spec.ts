import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { type BrowserContext, expect, type Page, test } from "@playwright/test";

/**
 * End-to-end multi-stage role-based verification for Kiran DMS Salon Portal:
 *   Stage 1: Salon Passwordless OTP Authentication Flow (/salon/login)
 *   Stage 2: Salon Account Dashboard, Integer Paisa Balance & Installments (/salon)
 *   Stage 3: Bilingual Statement Dispute Trigger ("Yeh ghalat hai" / "یہ غلط ہے")
 *   Stage 4: Product Catalogue Browsing & Invariant INV-12 Check (Zero unit count leak)
 *   Stage 5: 1-Tap Quick Reorder ("Reorder My Usual" / "آخری آرڈر دہرائیں")
 *   Stage 6: Order Intake, Validation & 4-Stage Lifecycle Stepper (/salon)
 *   Stage 7: Salon Invoices & 72-Hour Product Dispute Intake (/salon/invoices/[id])
 *   Stage 8: Public Storefront Catalogue & Invariant INV-12 Validation (/shop)
 */

const SALON_USER_ID = "22222222-2222-2222-2222-222222222220";
const SALON_ID = "22222222-2222-2222-2222-222222222222";
const INVOICE_ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const ORDER_ID = "33333333-3333-3333-3333-333333333333";
const NEW_REQUEST_ID = "99999999-8888-7777-6666-555555555555";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ARTIFACT_DIR = path.resolve(__dirname, "../artifacts/salon-portal");
if (!fs.existsSync(ARTIFACT_DIR)) {
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
}

let mockServer: http.Server | null = null;

// Application state for mock server
let orderSubmitted = false;
let statementDisputed = false;
let productDisputed = false;

function buildAuthCookie(userId: string, email: string, fullName: string): string {
  const payload = {
    aud: "authenticated",
    exp: Math.floor(Date.now() / 1000) + 3600 * 24,
    sub: userId,
    email,
    role: "authenticated",
    app_metadata: { provider: "email" },
    user_metadata: { full_name: fullName },
  };
  const header = { alg: "HS256", typ: "JWT" };
  const b64 = (obj: object) => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const jwt = `${b64(header)}.${b64(payload)}.sig`;
  const sessionObj = {
    access_token: jwt,
    refresh_token: "refresh-token-salon",
    user: {
      id: userId,
      email,
      role: "authenticated",
    },
    token_type: "bearer",
    expires_in: 86400,
    expires_at: Math.floor(Date.now() / 1000) + 86400,
  };
  return `base64-${Buffer.from(JSON.stringify(sessionObj)).toString("base64url")}`;
}

const salonCookieVal = buildAuthCookie(SALON_USER_ID, "contact@starsalon.example", "Star Salon Clifton");

const cookieNames = [
  "sb-127-auth-token",
  "sb-127.0.0.1-auth-token",
  "sb-nwxidylbfeciungrqdkm-auth-token",
  "sb-e2e-placeholder-auth-token",
  "sb-localhost-auth-token",
];

async function setSalonSession(context: BrowserContext) {
  for (const name of cookieNames) {
    await context.addCookies([
      { name, value: salonCookieVal, domain: "127.0.0.1", path: "/" },
      { name, value: salonCookieVal, domain: "localhost", path: "/" },
    ]);
  }
}

function routeMock(
  url: string,
  _method: string,
  postBody: string,
): { status: number; body: string; headers?: Record<string, string> } {
  // Auth endpoints
  if (url.includes("/auth/v1/user")) {
    return {
      status: 200,
      body: JSON.stringify({
        id: SALON_USER_ID,
        aud: "authenticated",
        role: "authenticated",
        email: "contact@starsalon.example",
        app_metadata: { provider: "email" },
        user_metadata: { full_name: "Star Salon Clifton" },
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  if (url.includes("/auth/v1/otp")) {
    return {
      status: 200,
      body: JSON.stringify({}),
      headers: { "Content-Type": "application/json" },
    };
  }

  if (url.includes("/auth/v1/verify") || url.includes("/auth/v1/token")) {
    return {
      status: 200,
      body: JSON.stringify({
        access_token: "mock-salon-access-token",
        token_type: "bearer",
        expires_in: 86400,
        refresh_token: "mock-salon-refresh-token",
        user: {
          id: SALON_USER_ID,
          aud: "authenticated",
          role: "authenticated",
          email: "contact@starsalon.example",
          user_metadata: { full_name: "Star Salon Clifton" },
        },
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  if (url.includes("/auth/v1/logout")) {
    return {
      status: 200,
      body: JSON.stringify({}),
      headers: { "Content-Type": "application/json" },
    };
  }

  // RPC: salon_me
  if (url.includes("/rest/v1/rpc/salon_me")) {
    return {
      status: 200,
      body: JSON.stringify({
        name: "Star Salon Clifton",
        address: "Plot 12-C, 5th Commercial Lane, Clifton, Karachi",
        approval_status: "approved",
        membership_status: "active",
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // RPC: salon_login_status
  if (url.includes("/rest/v1/rpc/salon_login_status")) {
    return {
      status: 200,
      body: JSON.stringify({
        membership_status: "active",
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // RPC: salon_my_account
  if (url.includes("/rest/v1/rpc/salon_my_account")) {
    return {
      status: 200,
      body: JSON.stringify({
        balance: {
          invoiced_paisa: 3_000_000,
          paid_paisa: 1_500_000,
          balance_paisa: 1_500_000, // Rs 15,000
          overdue_paisa: 0,
          next_due_on: "2026-12-10",
        },
        installments: [
          {
            invoice_number: "INV-2026-001",
            seq: 1,
            of_count: 2,
            due_on: "2026-12-10",
            remaining_paisa: 1_500_000,
            status: "pending",
          },
        ],
        payments: [
          {
            receipt_number: "REC-2026-089",
            paid_at: "2026-11-20T10:30:00Z",
            method: "bank_transfer",
            amount_paisa: 1_500_000,
            reversed: false,
          },
        ],
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // RPC: salon_catalogue (INV-12 invariant: zero unit counts exposed, availability boolean only)
  if (url.includes("/rest/v1/rpc/salon_catalogue")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          product_id: "00000000-0000-0000-0000-000000000001",
          brand_label: "Kiran Hair Care",
          product_name: "Clarifying Shampoo",
          description: "Deep cleansing formula for professional styling prep",
          image_path: null,
          group_name: "Cleansing",
          sku_id: "00000000-0000-0000-0000-000000000101",
          code: "KHC-CS-500",
          variant: "500ml",
          unit: "bottle",
          size_value: 500,
          price_paisa: 120_000, // Rs 1,200
          own_price: true,
          in_stock: true,
          is_low_stock: false,
        },
        {
          product_id: "00000000-0000-0000-0000-000000000002",
          brand_label: "Kiran Hair Care",
          product_name: "Keratin Repair Mask",
          description: "Intense restorative treatment for heat-damaged hair",
          image_path: null,
          group_name: "Treatments",
          sku_id: "00000000-0000-0000-0000-000000000102",
          code: "KHC-KM-250",
          variant: "250ml",
          unit: "tub",
          size_value: 250,
          price_paisa: 240_000, // Rs 2,400
          own_price: false,
          in_stock: true,
          is_low_stock: true,
        },
        {
          product_id: "00000000-0000-0000-0000-000000000003",
          brand_label: "Kiran Hair Care",
          product_name: "Argan Gloss Serum",
          description: "Finishing shine serum with UV protection",
          image_path: null,
          group_name: "Finishing",
          sku_id: "00000000-0000-0000-0000-000000000103",
          code: "KHC-AS-100",
          variant: "100ml",
          unit: "bottle",
          size_value: 100,
          price_paisa: 180_000,
          own_price: false,
          in_stock: false,
          is_low_stock: false,
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // RPC: salon_my_requests
  if (url.includes("/rest/v1/rpc/salon_my_requests")) {
    const list: Array<Record<string, unknown>> = [
      {
        request_id: "11111111-2222-3333-4444-555555555555",
        created_at: "2026-11-25T14:00:00Z",
        updated_at: "2026-11-25T14:00:00Z",
        version: 1,
        note: "Urgent order for weekend appointments",
        lines: [
          {
            line_no: 1,
            sku_id: "00000000-0000-0000-0000-000000000101",
            code: "KHC-CS-500",
            product_name: "Clarifying Shampoo",
            variant: "500ml",
            qty: 5,
            price_paisa: 120_000,
          },
        ],
        status: "converted",
        order_id: ORDER_ID,
        reason: null,
      },
    ];
    if (orderSubmitted) {
      list.unshift({
        request_id: NEW_REQUEST_ID,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        version: 1,
        note: "Please deliver before 2 PM",
        lines: [
          {
            line_no: 1,
            sku_id: "00000000-0000-0000-0000-000000000101",
            code: "KHC-CS-500",
            product_name: "Clarifying Shampoo",
            variant: "500ml",
            qty: 5,
            price_paisa: 120_000,
          },
        ],
        status: "open",
        order_id: null,
        reason: null,
      });
    }
    return {
      status: 200,
      body: JSON.stringify(list),
      headers: { "Content-Type": "application/json" },
    };
  }

  // RPC: salon_my_orders (Provides order history for SalonQuickReorder)
  if (url.includes("/rest/v1/rpc/salon_my_orders")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          order_id: ORDER_ID,
          created_at: "2026-11-25T14:30:00Z",
          status: "confirmed",
          plan: "WEEKLY",
          subtotal_paisa: 600_000,
          discount_paisa: 0,
          total_paisa: 600_000,
          from_request: true,
          lines: [
            {
              line_no: 1,
              code: "KHC-CS-500",
              product_name: "Clarifying Shampoo",
              variant: "500ml",
              qty: 5,
              unit_price_paisa: 120_000,
              line_total_paisa: 600_000,
            },
          ],
          waiting_on: null,
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // RPC: salon_submit_order_request
  if (url.includes("/rest/v1/rpc/salon_submit_order_request")) {
    orderSubmitted = true;
    return {
      status: 200,
      body: JSON.stringify({
        request_id: NEW_REQUEST_ID,
        status: "open",
        version: 1,
        created_at: new Date().toISOString(),
        message: "Your order is in review. The office is verifying pricing and schedule.",
        estimate_paisa: 600_000,
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // RPC: salon_dispute_statement ("Yeh ghalat hai" / "یہ غلط ہے")
  if (url.includes("/rest/v1/rpc/salon_dispute_statement")) {
    statementDisputed = true;
    return {
      status: 200,
      body: JSON.stringify({ ok: true }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // RPC: salon_my_invoices
  if (url.includes("/rest/v1/rpc/salon_my_invoices")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          invoice_id: INVOICE_ID,
          number: "INV-2026-001",
          issued_at: new Date(Date.now() - 3600 * 1000 * 12).toISOString(), // 12 hours ago (within 72h)
          total_paisa: 600_000,
          paid_paisa: 300_000,
          outstanding_paisa: 300_000,
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // RPC: salon_list_product_disputes
  if (url.includes("/rest/v1/rpc/salon_list_product_disputes")) {
    const disputes = [];
    if (productDisputed) {
      disputes.push({
        id: "dddddddd-1111-2222-3333-444444444444",
        dispute_number: "DSP-2026-001",
        invoice_id: INVOICE_ID,
        invoice_number: "INV-2026-001",
        salon_id: SALON_ID,
        salon_name: "Star Salon Clifton",
        total_disputed_paisa: 120_000,
        status: "submitted",
        created_at: new Date().toISOString(),
        credit_note_number: null,
        total_credited_paisa: null,
        resolution_note: null,
      });
    }
    return {
      status: 200,
      body: JSON.stringify(disputes),
      headers: { "Content-Type": "application/json" },
    };
  }

  // RPC: salon_invoice_document
  if (url.includes("/rest/v1/rpc/salon_invoice_document")) {
    return {
      status: 200,
      body: JSON.stringify({
        id: INVOICE_ID,
        number: "INV-2026-001",
        financial_year: "2026-2027",
        issued_at: new Date(Date.now() - 3600 * 1000 * 12).toISOString(),
        issue_date: new Date().toISOString().slice(0, 10),
        status: "issued",
        company: {
          name_en: "Kiran Enterprises",
          city: "Karachi",
          address: "Karachi, Pakistan",
          phone: "+92 21 30000000",
          email: "support@khentrprises.com",
        },
        bank_accounts: [
          {
            bank: "Meezan Bank",
            account_title: "Kiran Enterprises",
            account_no: "010101010101",
          },
        ],
        salon: {
          name: "Star Salon Clifton",
          address: "Plot 12-C, 5th Commercial Lane, Clifton, Karachi",
          area: "Clifton",
        },
        customer: {
          reference: "SAL-001",
          name: "Star Salon Clifton",
          contact_person: "Salon Manager",
          telephone: "03001234567",
          billing_address: "Plot 12-C, 5th Commercial Lane, Clifton, Karachi",
          area: "Clifton",
        },
        sales_officer: "Field Rep Tariq",
        delivery_person: "Van Driver Aslam",
        delivery: {
          delivered_at: new Date(Date.now() - 3600 * 1000 * 12).toISOString(),
          received_by_name: "Salon Manager",
          status: "delivered",
        },
        plan: {
          code: "installments_2",
          name: "2 Installments",
        },
        lines: [
          {
            line_no: 1,
            sku_id: "00000000-0000-0000-0000-000000000101",
            sku_code: "KHC-CS-500",
            product: "Clarifying Shampoo",
            variant: "500ml",
            qty: 5,
            unit_price_paisa: 120_000,
            discount_paisa: 0,
            line_total_paisa: 600_000,
          },
        ],
        totals: {
          subtotal_paisa: 600_000,
          discount_paisa: 0,
          total_paisa: 600_000,
        },
        total_qty: 5,
        paid_paisa: 300_000,
        outstanding_paisa: 300_000,
        schedule: [
          {
            no: 1,
            of: 2,
            due_on: new Date().toISOString().slice(0, 10),
            pct: 50,
            amount_paisa: 300_000,
          },
        ],
        receipts: [],
        notices: [
          {
            code: "PROOF",
            en: "The system receipt is the only valid proof of payment.",
          },
        ],
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // RPC: salon_submit_product_dispute
  if (url.includes("/rest/v1/rpc/salon_submit_product_dispute")) {
    productDisputed = true;
    return {
      status: 200,
      body: JSON.stringify({
        dispute_id: "dddddddd-1111-2222-3333-444444444444",
        dispute_number: "DSP-2026-001",
        status: "submitted",
        total_disputed_paisa: 120_000,
        lines_count: 1,
        message: "Product dispute registered successfully.",
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Storefront RPC: catalogue (/shop)
  if (url.includes("/rest/v1/rpc/catalogue")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          product_id: "00000000-0000-0000-0000-000000000001",
          slug: "clarifying-shampoo",
          title: "Clarifying Shampoo",
          summary: "Deep cleansing salon formula for prep styling",
          brand_label: "Kiran Hair Care",
          category_slug: "cleansing",
          category_title: "Cleansing",
          image_path: null,
          skus: [
            {
              sku_id: "00000000-0000-0000-0000-000000000101",
              code: "KHC-CS-500",
              variant: "500ml",
              unit: "bottle",
              list_price_paisa: 120_000,
              in_stock: true,
            },
          ],
        },
        {
          product_id: "00000000-0000-0000-0000-000000000002",
          slug: "keratin-repair-mask",
          title: "Keratin Repair Mask",
          summary: "Intense restorative treatment for damaged hair",
          brand_label: "Kiran Hair Care",
          category_slug: "treatments",
          category_title: "Treatments",
          image_path: null,
          skus: [
            {
              sku_id: "00000000-0000-0000-0000-000000000102",
              code: "KHC-KM-250",
              variant: "250ml",
              unit: "tub",
              list_price_paisa: 240_000,
              in_stock: true,
            },
          ],
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Default fallback
  return {
    status: 200,
    body: JSON.stringify([]),
    headers: { "Content-Type": "application/json" },
  };
}

test.beforeAll(async () => {
  // Start deterministic Supabase mock server on port 54321 for Next.js SSR
  await new Promise<void>((resolve, reject) => {
    mockServer = http.createServer((req, res) => {
      const origin = req.headers.origin || "*";
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS, PUT, PATCH, DELETE");
      const requestedHeaders =
        req.headers["access-control-request-headers"] ||
        "authorization, x-client-info, apikey, content-type, accept, prefer, range, range-unit, x-kiran-device, *";
      res.setHeader("Access-Control-Allow-Headers", requestedHeaders);

      if (req.method === "OPTIONS") {
        res.writeHead(200);
        res.end();
        return;
      }

      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
      });

      req.on("end", () => {
        const url = req.url || "";
        const resp = routeMock(url, req.method || "GET", body);
        res.writeHead(resp.status, {
          "Content-Type": resp.headers?.["Content-Type"] || "application/json",
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Credentials": "true",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS, PUT, PATCH, DELETE",
          "Access-Control-Allow-Headers": requestedHeaders,
          ...(resp.headers || {}),
        });
        res.end(resp.body);
      });
    });

    mockServer.listen(54321, "127.0.0.1", () => {
      resolve();
    });
    mockServer.on("error", (err) => {
      reject(err);
    });
  });
});

test.afterAll(async () => {
  if (mockServer) {
    mockServer.closeAllConnections?.();
    await new Promise<void>((resolve) => mockServer?.close(() => resolve()));
    mockServer = null;
  }
});

test.describe
  .serial("Kiran DMS Salon Portal & Storefront E2E Suite", () => {
    test("Complete role-based Salon Portal & Shop journey verification", async ({ browser }) => {
      test.setTimeout(120_000);

      const context = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        bypassCSP: true,
        serviceWorkers: "block",
      });

      // Strip CSP headers from Next.js server to avoid Chromium blocking localhost mock calls
      await context.route("http://127.0.0.1:3100/**", async (route) => {
        const response = await route.fetch();
        const headers = response.headers();
        delete headers["content-security-policy"];
        delete headers["content-security-policy-report-only"];
        await route.fulfill({
          response,
          headers,
        });
      });

      const handleSupabaseRoute = async (route: any, request: any) => {
        try {
          const url = request.url();
          const reqHeaders = request.headers();
          const origin = reqHeaders.origin || "*";
          const requestedHeaders =
            reqHeaders["access-control-request-headers"] ||
            "authorization, x-client-info, apikey, content-type, accept, prefer, range, range-unit, x-kiran-device, *";
          const corsHeaders: Record<string, string> = {
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Credentials": "true",
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS, PUT, PATCH, DELETE",
            "Access-Control-Allow-Headers": requestedHeaders,
          };

          if (request.method() === "OPTIONS") {
            await route.fulfill({
              status: 200,
              headers: corsHeaders,
            });
            return;
          }

          const postData = request.postData() || "";
          const resp = routeMock(url, request.method(), postData);
          await route.fulfill({
            status: resp.status,
            body: resp.body,
            headers: {
              ...corsHeaders,
              "Content-Type": resp.headers?.["Content-Type"] || "application/json",
              ...(resp.headers || {}),
            },
          });
        } catch (err) {
          console.error("[ROUTE INTERCEPT ERROR]", err);
          await route.abort();
        }
      };

      const isSupabaseUrl = (url: URL) => {
        const u = url.toString();
        return u.includes(":54321") || u.includes("/rest/v1/") || u.includes("/auth/v1/");
      };
      await context.route(isSupabaseUrl, handleSupabaseRoute);

      const page = await context.newPage();

      // -------------------------------------------------------------------------
      // Stage 1: Salon Passwordless OTP Authentication Flow (/salon/login)
      // -------------------------------------------------------------------------
      await test.step("Stage 1: Salon Sign-in OTP Flow", async () => {
        await page.goto("/salon/login");
        await page.waitForLoadState("domcontentloaded");

        await expect(page.locator("h1")).toHaveText("Salon sign-in");
        const emailInput = page.locator("#email");
        await expect(emailInput).toBeVisible();

        // Submit valid salon email
        await emailInput.fill("contact@starsalon.example");
        await page.locator('button[type="submit"]:has-text("Send code")').click();

        // Verify OTP step screen
        await expect(page.locator("text=We emailed a 6-digit code to contact@starsalon.example.")).toBeVisible();
        const codeInput = page.locator("#code");
        await expect(codeInput).toBeVisible();

        // Fill 6-digit OTP code
        await codeInput.fill("123456");

        // Set cookie into session context before submit so redirect to /salon is pre-authenticated
        await setSalonSession(context);

        await page.locator('button[type="submit"]:has-text("Sign in")').click();

        await page.screenshot({ path: path.join(ARTIFACT_DIR, "stage1-salon-login-otp.png") });
      });

      // -------------------------------------------------------------------------
      // Stage 2: Salon Account Dashboard, Integer Paisa Balance & Statement Discrepancy
      // -------------------------------------------------------------------------
      await test.step("Stage 2: Salon Account Dashboard & Balance Check", async () => {
        await page.goto("/salon");
        await page.waitForLoadState("domcontentloaded");

        // Verify Salon identity and active status
        await expect(page.locator("#salon-h")).toHaveText("Star Salon Clifton");
        await expect(page.locator("text=Plot 12-C, 5th Commercial Lane, Clifton, Karachi")).toBeVisible();
        await expect(page.locator(".badge:has-text('Active')")).toBeVisible();

        // Invariant check: Balance formatted strictly with integer paisa (Rs 15,000)
        const balanceEl = page.locator('[data-testid="salon-balance"]');
        await expect(balanceEl).toBeVisible();
        await expect(balanceEl).toHaveText("Rs 15,000");

        // Installments table verification
        await expect(page.locator("text=INV-2026-001").first()).toBeVisible();
        await expect(page.locator("text=1 of 2")).toBeVisible();

        await page.screenshot({ path: path.join(ARTIFACT_DIR, "stage2-salon-dashboard.png") });
      });

      // -------------------------------------------------------------------------
      // Stage 3: Bilingual Statement Dispute Trigger ("Yeh ghalat hai" / "یہ غلط ہے")
      // -------------------------------------------------------------------------
      await test.step("Stage 3: Statement Dispute Trigger & Submission", async () => {
        // Find the dispute button with bilingual Urdu tooltip
        const disputeBtn = page.locator("button:has-text('Dispute Statement'), button:has([aria-label*='Yeh ghalat hai'])");
        await expect(disputeBtn).toBeVisible();

        // Verify bilingual Urdu / Roman Urdu accessibility label
        const tooltip = disputeBtn.locator('[role="tooltip"]');
        await expect(tooltip).toHaveAttribute("aria-label", /Yeh ghalat hai/);
        await expect(tooltip).toHaveAttribute("aria-label", /یہ غلط ہے/);

        await disputeBtn.click({ force: true });

        // Verify SalonDisputeModal dialog opened
        const modal = page.locator('[role="dialog"][aria-labelledby="modal-dispute-title"]');
        await expect(modal).toBeVisible();
        await expect(page.locator("#modal-dispute-title")).toHaveText("Dispute Statement");

        // Input discrepancy details
        const reasonInput = page.locator("#dispute-reason");
        await reasonInput.fill("Payment made on 20th Nov was Rs 15,000 via Meezan bank transfer. Please reconcile.");

        // Intercept window alert
        page.once("dialog", async (dialog) => {
          await dialog.accept();
        });

        await page.locator('button[type="submit"]:has-text("Submit Dispute")').click({ force: true });

        // Ensure modal closed and statementDisputed was registered
        await expect(modal).not.toBeVisible();
        expect(statementDisputed).toBe(true);

        await page.screenshot({ path: path.join(ARTIFACT_DIR, "stage3-statement-dispute-submitted.png") });
      });

      // -------------------------------------------------------------------------
      // Stage 4: Product Catalogue Browsing & Invariant INV-12 Validation
      // -------------------------------------------------------------------------
      await test.step("Stage 4: Catalogue Browsing & Invariant INV-12 Check", async () => {
        // Verify catalogue cards render
        await expect(page.locator('[data-testid="catalogue-item"]:has-text("Clarifying Shampoo")')).toBeVisible();
        await expect(page.locator('[data-testid="catalogue-item"]:has-text("Keratin Repair Mask")')).toBeVisible();
        await expect(page.locator('[data-testid="catalogue-item"]:has-text("Argan Gloss Serum")')).toBeVisible();

        // Strict Invariant INV-12 verification:
        // The DOM MUST ONLY show qualitative availability badges ("In stock" / "Not available"),
        // and NEVER expose numerical unit counts (e.g. "10 units", "10 on hand").
        const stockShampoo = page.locator('[data-testid="stock-KHC-CS-500"]');
        await expect(stockShampoo).toHaveText("In stock");

        const stockSerum = page.locator('[data-testid="stock-KHC-AS-100"]');
        await expect(stockSerum).toHaveText("Not available");

        const catalogueItems = page.locator('[data-testid="catalogue-item"]');
        const count = await catalogueItems.count();
        for (let i = 0; i < count; i++) {
          const text = await catalogueItems.nth(i).innerText();
          // Regex ensures no string like "10 in stock", "10 units", or "5 on hand" exists
          expect(text).not.toMatch(/\b\d+\s*(units?|in stock|on hand|left)\b/i);
        }

        // Check Low Stock filter
        const filterLowStockBtn = page.locator('[data-testid="filter-low-stock"]');
        if (await filterLowStockBtn.isVisible()) {
          await filterLowStockBtn.click();
          await expect(page.locator('[data-testid="low-stock-KHC-KM-250"]')).toBeVisible();
          await page.locator('button:has-text("All products")').click();
        }

        await page.screenshot({ path: path.join(ARTIFACT_DIR, "stage4-catalogue-inv12.png") });
      });

      // -------------------------------------------------------------------------
      // Stage 5: 1-Tap Quick Reorder ("Reorder My Usual" / "آخری آرڈر دہرائیں")
      // -------------------------------------------------------------------------
      await test.step("Stage 5: 1-Tap Quick Reorder", async () => {
        const quickReorderSec = page.locator('[data-testid="salon-quick-reorder"]');
        await expect(quickReorderSec).toBeVisible();

        // Verify Urdu staple reorder title
        await expect(page.locator("text=آخری آرڈر دہرائیں")).toBeVisible();

        // Click 1-tap reorder button
        const reorderBtn = page.locator('[data-testid="btn-quick-reorder-tap"]');
        await expect(reorderBtn).toBeVisible();
        await reorderBtn.click();

        // Verify feedback state on button
        await expect(page.locator("text=Added to Basket")).toBeVisible();

        // Verify that the basket section now contains the reordered product line
        const basketHeading = page.locator("#basket-h");
        await expect(basketHeading).toBeVisible();
        await expect(page.locator('[data-testid="basket-line"]:has-text("Clarifying Shampoo")')).toBeVisible();

        await page.screenshot({ path: path.join(ARTIFACT_DIR, "stage5-quick-reorder-applied.png") });
      });

      // -------------------------------------------------------------------------
      // Stage 6: Order Intake, Validation & 4-Stage Lifecycle Stepper
      // -------------------------------------------------------------------------
      await test.step("Stage 6: Submit Order & Verify 4-Stage Stepper", async () => {
        // Add delivery note
        const noteInput = page.locator("#basket-note, #note, textarea");
        if (await noteInput.isVisible()) {
          await noteInput.fill("Please deliver before 2 PM");
        }

        // Submit order request
        const submitBtn = page.locator('button[type="submit"]:has-text("Send request")');
        await expect(submitBtn).toBeVisible();
        await submitBtn.click({ force: true });

        // Verify notice
        await expect(page.locator("text=Your order is in review. The office is verifying pricing and schedule.")).toBeVisible();
        expect(orderSubmitted).toBe(true);

        // Verify 4-Stage Order Lifecycle Stepper
        const timeline = page.locator('[data-testid="salon-order-timeline"]');
        await expect(timeline).toBeVisible();
        await expect(timeline).toContainText("Where Is My Stock? (آرڈر کی صورتحال)");
        await expect(timeline).toContainText("1. Order Submitted");
        await expect(timeline).toContainText("آرڈر موصول");
        await expect(timeline).toContainText("2. Packed in Warehouse");
        await expect(timeline).toContainText("3. Out for Delivery");
        await expect(timeline).toContainText("4. Delivered to Doorstep");

        // Verify WhatsApp support link
        const waLink = timeline.locator('a[href^="https://wa.me/"]');
        await expect(waLink).toBeVisible();

        await page.screenshot({ path: path.join(ARTIFACT_DIR, "stage6-order-stepper-timeline.png") });
      });

      // -------------------------------------------------------------------------
      // Stage 7: Salon Invoices & 72-Hour Product Dispute Intake (/salon/invoices/[id])
      // -------------------------------------------------------------------------
      await test.step("Stage 7: Invoices & Product Dispute Intake", async () => {
        // Check invoice row in dashboard
        const invoiceRow = page.locator('[data-testid="salon-invoice-row"]');
        await expect(invoiceRow).toBeVisible();
        await expect(invoiceRow).toContainText("INV-2026-001");

        // Navigate to invoice detail sheet
        await page.goto(`/salon/invoices/${INVOICE_ID}`);
        await page.waitForLoadState("domcontentloaded");

        // Verify InvoiceSheet header and details
        await expect(page.locator("text=INV-2026-001").first()).toBeVisible();
        await expect(page.locator("text=Star Salon Clifton")).toBeVisible();
        await expect(page.locator("text=Clarifying Shampoo").first()).toBeVisible();

        // Verify 72-hour dispute action button is present
        const productDisputeBtn = page.locator("button:has-text('Report Damaged / Missing Item')");
        await expect(productDisputeBtn).toBeVisible();
        await productDisputeBtn.click({ force: true });

        // Verify SalonProductDisputeModal opened
        const disputeModal = page.locator('[role="dialog"][aria-labelledby="modal-product-dispute-title"]');
        await expect(disputeModal).toBeVisible();

        // Toggle first disputable item line
        const lineCheckbox = disputeModal.locator('input[type="checkbox"]').first();
        await lineCheckbox.check();

        // Fill external photo url evidence
        const photoUrlInput = disputeModal.locator("#photo-evidence-url");
        await photoUrlInput.fill("https://images.example.com/damaged-carton-khc-cs-500.jpg");

        // Fill notes
        const notesInput = disputeModal.locator("#dispute-notes");
        await notesInput.fill("One carton arrived crushed with 2 broken bottles leaking.");

        // Submit dispute
        const submitDisputeBtn = disputeModal.locator('button[type="submit"]:has-text("Submit Product Dispute")');
        await expect(submitDisputeBtn).toBeEnabled();
        await submitDisputeBtn.click({ force: true });

        // Verify success feedback notice
        await expect(page.locator("text=Product dispute submitted successfully")).toBeVisible();
        expect(productDisputed).toBe(true);

        await page.screenshot({ path: path.join(ARTIFACT_DIR, "stage7-product-dispute-submitted.png") });
      });

      // -------------------------------------------------------------------------
      // Stage 8: Public Storefront Catalogue & Invariant INV-12 Validation (/shop)
      // -------------------------------------------------------------------------
      await test.step("Stage 8: Public Storefront Catalogue", async () => {
        await page.goto("/shop");
        await page.waitForLoadState("domcontentloaded");

        // Verify header
        await expect(page.locator("h1")).toHaveText("Kiran Company Catalogue");
        await expect(page.locator("text=Professional salon hair care products at official PKR list prices.")).toBeVisible();

        // Verify products and prices
        await expect(page.locator("text=Clarifying Shampoo")).toBeVisible();
        await expect(page.locator("text=From Rs 1,200")).toBeVisible();

        // Verify Invariant INV-12 on public catalog: only badges "In stock" / "Not available"
        const badges = page.locator(".shop-card .badge");
        const badgeCount = await badges.count();
        expect(badgeCount).toBeGreaterThan(0);
        for (let i = 0; i < badgeCount; i++) {
          const text = await badges.nth(i).innerText();
          expect(["In stock", "Not available"]).toContain(text);
        }

        await page.screenshot({ path: path.join(ARTIFACT_DIR, "stage8-public-storefront-catalogue.png") });
      });

      await context.close();
    });
  });
