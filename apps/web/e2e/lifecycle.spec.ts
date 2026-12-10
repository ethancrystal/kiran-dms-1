import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type Request, type Route, test } from "@playwright/test";
import { KH_SKUS } from "../../../scripts/lib/kh-catalogue.mjs";

/**
 * End-to-end multi-stage lifecycle test covering Kiran DMS:
 *   Stage 1: Warehouse stock verification of all 31 KH Enterprises SKUs with 10 units quantity each
 *   Stage 2: Salon order placement via <OrderForm> at /office/orders
 *   Stage 3: Batch dispatch manifest generation, cryptographic sealing (SHA-256), and handover at /office/deliveries
 *   Stage 4: Invoice billing verification at /office/invoices and printable sheet at /office/invoices/[id]
 */

const OWNER_USER_ID = "11111111-1111-1111-1111-111111111111";
const WAREHOUSE_ID = "00000000-0000-0000-0000-000000000010";
const SALON_ID = "22222222-2222-2222-2222-222222222222";
const ORDER_ID = "33333333-3333-3333-3333-333333333333";
const MANIFEST_ID = "44444444-4444-4444-4444-444444444444";
const INVOICE_ID = "55555555-5555-5555-5555-555555555555";

// Build 31 database SKU items matching scripts/lib/kh-catalogue.mjs
const SKUS = KH_SKUS.map((s, index) => {
  const id = `00000000-0000-0000-0000-${(100 + index).toString().padStart(12, "0")}`;
  return {
    id,
    code: s.code,
    variant: s.variant,
    unit: s.unit,
    size_value: s.sizeValue,
    list_price_paisa: s.listPricePaisa,
    active: true,
    product: {
      name: s.productName,
      image_path: null,
    },
  };
});

// 31 stock-on-hand records: 10 units each in Main Central Warehouse
const STOCK_ON_HAND = SKUS.map((sku) => ({
  location_id: WAREHOUSE_ID,
  sku_id: sku.id,
  on_hand: 10,
}));

let mockServer: http.Server | null = null;

// Mock application state tracking across the lifecycle stages
const state = {
  orderCreated: false,
  manifestCreated: false,
  manifestSealed: false,
  manifestHandover: false,
  manifestSha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
};

/**
 * Deterministic router matching all Supabase REST and Auth endpoints
 * for both SSR (via Node http.Server on 54321) and browser client fetches (via Playwright route).
 */
function routeMock(
  url: string,
  _method: string,
  _postBody: string,
  reqHeaders?: http.IncomingHttpHeaders | Record<string, string>,
): { status: number; body: string; headers?: Record<string, string> } {
  // Auth endpoint
  if (url.includes("/auth/v1/user")) {
    return {
      status: 200,
      body: JSON.stringify({
        id: OWNER_USER_ID,
        aud: "authenticated",
        role: "authenticated",
        email: "owner@kiran.test",
        aal: "aal2",
        app_metadata: { provider: "email" },
        user_metadata: { full_name: "Kiran Owner" },
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // User profile table
  if (url.includes("/rest/v1/user_profile")) {
    const profile = {
      id: OWNER_USER_ID,
      full_name: "Kiran Owner",
      role: "owner",
      status: "active",
      vault_grant: true,
    };
    const acceptHeader = String(reqHeaders?.accept ?? "");
    if (acceptHeader.includes("application/vnd.pgrst.object+json")) {
      return {
        status: 200,
        body: JSON.stringify(profile),
        headers: { "Content-Type": "application/vnd.pgrst.object+json" },
      };
    }
    return {
      status: 200,
      body: JSON.stringify([profile]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Stock locations
  if (url.includes("/rest/v1/stock_location")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          id: WAREHOUSE_ID,
          kind: "warehouse",
          name: "Main Central Warehouse",
          owner_user_id: null,
          bag_value_limit_paisa: null,
          active: true,
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // SKU catalogue
  if (url.includes("/rest/v1/sku")) {
    return {
      status: 200,
      body: JSON.stringify(SKUS),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Stock on hand RPC
  if (url.includes("/rest/v1/rpc/stock_on_hand")) {
    return {
      status: 200,
      body: JSON.stringify(STOCK_ON_HAND),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Stock issues
  if (url.includes("/rest/v1/stock_issue")) {
    return {
      status: 200,
      body: JSON.stringify([]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Pending approvals RPC
  if (url.includes("/rest/v1/rpc/office_pending_approvals")) {
    return {
      status: 200,
      body: JSON.stringify([]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Device registration RPC
  if (url.includes("/rest/v1/rpc/register_device")) {
    return {
      status: 200,
      body: JSON.stringify({ error: null }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // My session RPC
  if (url.includes("/rest/v1/rpc/my_session")) {
    return {
      status: 200,
      body: JSON.stringify({
        user_id: OWNER_USER_ID,
        full_name: "Kiran Owner",
        role: "owner",
        status: "active",
        device_status: "approved",
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Salons list
  if (url.includes("/rest/v1/salon")) {
    if (url.includes("territory_id")) {
      return {
        status: 200,
        body: JSON.stringify([{ area: { territory_id: "33333333-0000-0000-0000-000000000001" } }]),
        headers: { "Content-Type": "application/json" },
      };
    }
    return {
      status: 200,
      body: JSON.stringify([
        {
          id: SALON_ID,
          name: "Star Salon Clifton",
          approval_status: "approved",
          area: { name: "Clifton" },
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Salon prices RPC
  if (url.includes("/rest/v1/rpc/office_salon_prices")) {
    return {
      status: 200,
      body: JSON.stringify([]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Rep assignments
  if (url.includes("/rest/v1/salon_rep_assignment") || url.includes("/rest/v1/rep_territory")) {
    return {
      status: 200,
      body: JSON.stringify([]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Open cards RPC
  if (url.includes("/rest/v1/rpc/office_open_cards")) {
    return {
      status: 200,
      body: JSON.stringify([]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Office orders RPC
  if (url.includes("/rest/v1/rpc/office_orders")) {
    if (!state.orderCreated) {
      return { status: 200, body: JSON.stringify([]), headers: { "Content-Type": "application/json" } };
    }
    return {
      status: 200,
      body: JSON.stringify([
        {
          id: ORDER_ID,
          salon_id: SALON_ID,
          status: "confirmed",
          plan: "CASH",
          total_paisa: 400000,
          source_channel: "office",
          rep_id: null,
          assigned_rep_id: null,
          created_at: new Date().toISOString(),
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Recent orders RPC
  if (url.includes("/rest/v1/rpc/office_recent_orders")) {
    if (!state.orderCreated) {
      return { status: 200, body: JSON.stringify([]) };
    }
    return {
      status: 200,
      body: JSON.stringify([
        {
          id: ORDER_ID,
          order_number: "ORD-26-000001",
          salon_id: SALON_ID,
          salon_name: "Star Salon Clifton",
          status: "approved",
          plan: "CASH",
          total_paisa: 400000,
          created_at: new Date().toISOString(),
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Sales order table
  if (url.includes("/rest/v1/sales_order")) {
    return {
      status: 200,
      body: JSON.stringify([]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Create order RPC
  if (url.includes("/rest/v1/rpc/office_create_order")) {
    state.orderCreated = true;
    return {
      status: 200,
      body: JSON.stringify({
        id: ORDER_ID,
        status: "confirmed",
        total_paisa: 400000,
        hold_credit: null,
        hold_discount: null,
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Deliveries pending RPC
  if (url.includes("/rest/v1/rpc/office_pending_deliveries")) {
    return {
      status: 200,
      body: JSON.stringify([]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Dispatch manifests list RPC
  if (url.includes("/rest/v1/rpc/office_list_dispatch_manifests")) {
    if (!state.manifestCreated) {
      return { status: 200, body: JSON.stringify([]), headers: { "Content-Type": "application/json" } };
    }
    return {
      status: 200,
      body: JSON.stringify([
        {
          id: MANIFEST_ID,
          manifest_number: "MAN-26-000001",
          courier_code: "TCS",
          status: state.manifestHandover ? "in_transit" : state.manifestSealed ? "sealed" : "draft",
          created_at: new Date().toISOString(),
          sealed_at: state.manifestSealed ? new Date().toISOString() : null,
          handover_at: state.manifestHandover ? new Date().toISOString() : null,
          manifest_sha256: state.manifestSealed ? state.manifestSha256 : null,
          total_orders: 1,
          total_paisa: 400000,
          total_value_paisa: 400000,
          total_weight_grams: 1200,
          courier_driver_name: "Tariq Mehmood",
          courier_driver_phone: "0300-1234567",
          courier_consignment_id: "TCS-78192842",
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Ready dispatch orders RPC
  if (url.includes("/rest/v1/rpc/office_ready_dispatch_orders")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          id: ORDER_ID,
          order_number: "ORD-26-000001",
          salon_name: "Star Salon Clifton",
          area_name: "Clifton",
          total_paisa: 400000,
          item_count: 1,
          plan: "CASH",
          estimated_weight_kg: 1.2,
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Create dispatch manifest RPC
  if (url.includes("/rest/v1/rpc/office_create_dispatch_manifest")) {
    state.manifestCreated = true;
    return {
      status: 200,
      body: JSON.stringify({
        id: MANIFEST_ID,
        manifest_number: "MAN-26-000001",
        status: "draft",
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Get dispatch manifest detail RPC
  if (url.includes("/rest/v1/rpc/office_get_dispatch_manifest")) {
    return {
      status: 200,
      body: JSON.stringify({
        id: MANIFEST_ID,
        manifest_number: "MAN-26-000001",
        courier_code: "TCS",
        courier_consignment_id: "TCS-78192842",
        courier_driver_name: "Tariq Mehmood",
        courier_driver_phone: "0300-1234567",
        courier_driver_cnic_last4: "1234",
        status: state.manifestHandover ? "in_transit" : state.manifestSealed ? "sealed" : "draft",
        created_at: new Date().toISOString(),
        total_orders: 1,
        total_weight_grams: 1200,
        total_value_paisa: 400000,
        manifest_sha256: state.manifestSealed ? state.manifestSha256 : null,
        sealed_at: state.manifestSealed ? new Date().toISOString() : null,
        handover_at: state.manifestHandover ? new Date().toISOString() : null,
        orders: [
          {
            order_id: ORDER_ID,
            order_number: "ORD-26-000001",
            salon_name: "Star Salon Clifton",
            salon_address: "Plot 4B, Block 5, Clifton, Karachi",
            salon_phone: "0300-1112233",
            box_count: 1,
            weight_grams: 1200,
            order_total_paisa: 400000,
          },
        ],
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Seal dispatch manifest RPC
  if (url.includes("/rest/v1/rpc/office_seal_dispatch_manifest")) {
    state.manifestSealed = true;
    return {
      status: 200,
      body: JSON.stringify({
        status: "sealed",
        manifest_sha256: state.manifestSha256,
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Handover dispatch manifest RPC
  if (url.includes("/rest/v1/rpc/office_handover_dispatch_manifest")) {
    state.manifestHandover = true;
    return {
      status: 200,
      body: JSON.stringify({
        status: "in_transit",
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Invoices list RPC
  if (url.includes("/rest/v1/rpc/office_invoices")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          invoice_id: INVOICE_ID,
          number: "INV-26-000001",
          salon_id: SALON_ID,
          salon_name: "Star Salon Clifton",
          total_paisa: 400000,
          issued_at: new Date().toISOString(),
          total_count: 1,
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Office receipts RPC
  if (url.includes("/rest/v1/rpc/office_receipts")) {
    return {
      status: 200,
      body: JSON.stringify([]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Invoice table
  if (url.includes("/rest/v1/invoice")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          order_id: ORDER_ID,
          salon_id: SALON_ID,
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Invoice document RPC
  if (url.includes("/rest/v1/rpc/invoice_document")) {
    return {
      status: 200,
      body: JSON.stringify({
        status: "issued",
        number: "INV-26-000001",
        invoice_number: "INV-26-000001",
        financial_year: "2026-2027",
        issue_date: "2026-11-30",
        issued_at: new Date().toISOString(),
        total_paisa: 400000,
        paid_paisa: 0,
        balance_paisa: 400000,
        bank_accounts: [],
        receipts: [],
        schedule: [],
        notices: [],
        totals: {
          subtotal_paisa: 400000,
          discount_paisa: 0,
          total_paisa: 400000,
        },
        plan: {
          code: "CASH",
          name: "Cash on Delivery",
        },
        delivery: {
          delivered_at: new Date().toISOString(),
          received_by_name: "Salon Manager",
          status: "delivered",
        },
        company: {
          name_en: "KH Enterprises / Kiran DMS",
          address: "Karachi, Pakistan",
          phone: "+92 300 1234567",
          email: "support@kiran.test",
        },
        salon: {
          id: SALON_ID,
          name: "Star Salon Clifton",
          address: "Block 2, Clifton, Karachi",
          area: "Clifton",
        },
        customer: {
          name: "Star Salon Clifton",
          billing_address: "Block 2, Clifton, Karachi",
          telephone: "0300-1112233",
        },
        lines: [
          {
            line_no: 1,
            sku_id: SKUS[0].id,
            sku_code: SKUS[0].code,
            product: SKUS[0].product.name,
            variant: SKUS[0].variant,
            description: `${SKUS[0].product.name} · ${SKUS[0].variant}`,
            qty: 1,
            unit: SKUS[0].unit,
            list_price_paisa: SKUS[0].list_price_paisa,
            unit_price_paisa: SKUS[0].list_price_paisa,
            discount_paisa: 0,
            line_total_paisa: SKUS[0].list_price_paisa,
          },
        ],
      }),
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
        const resp = routeMock(url, req.method || "GET", body, req.headers);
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
  .serial("Kiran DMS Complete Lifecycle (Stock -> Order -> Manifest -> Invoice)", () => {
    test("Stage 1 - Stage 4 complete business lifecycle", async ({ browser }) => {
      test.setTimeout(90_000);

      // Desktop viewport for office dashboard and data tables with CSP bypass and blocked service workers
      const context = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        isMobile: false,
        hasTouch: false,
        bypassCSP: true,
        serviceWorkers: "block",
      });

      // Strip CSP header from Next.js server to ensure Chromium allows requests to mock server without CSP interference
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

      // Start Playwright execution trace if not already started
      let manualTracing = false;
      try {
        await context.tracing.start({ screenshots: true, snapshots: true });
        manualTracing = true;
      } catch {
        manualTracing = false;
      }

      // Intercept client-side requests from supabaseBrowser() in Chromium
      const handleSupabaseRoute = async (route: Route, request: Request) => {
        try {
          const url = request.url();
          console.log(`[ROUTE MATCHED] ${request.method()} ${url}`);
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
          const resp = routeMock(url, request.method(), postData, reqHeaders);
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

      // Generate valid AAL2 authenticated owner cookie
      const payload = {
        aud: "authenticated",
        exp: Math.floor(Date.now() / 1000) + 3600 * 24,
        sub: OWNER_USER_ID,
        email: "owner@kiran.test",
        aal: "aal2",
        role: "authenticated",
        app_metadata: { provider: "email" },
        user_metadata: { full_name: "Kiran Owner" },
      };
      const header = { alg: "HS256", typ: "JWT" };
      const b64 = (obj: object) => Buffer.from(JSON.stringify(obj)).toString("base64url");
      const jwt = `${b64(header)}.${b64(payload)}.sig`;
      const sessionObj = {
        access_token: jwt,
        refresh_token: "refresh-token",
        user: {
          id: OWNER_USER_ID,
          email: "owner@kiran.test",
          role: "authenticated",
          aal: "aal2",
        },
        token_type: "bearer",
        expires_in: 86400,
        expires_at: Math.floor(Date.now() / 1000) + 86400,
      };
      const cookieVal = `base64-${Buffer.from(JSON.stringify(sessionObj)).toString("base64url")}`;

      const cookieNames = [
        "sb-127-auth-token",
        "sb-127.0.0.1-auth-token",
        "sb-nwxidylbfeciungrqdkm-auth-token",
        "sb-e2e-placeholder-auth-token",
        "sb-localhost-auth-token",
      ];
      for (const name of cookieNames) {
        await context.addCookies([
          { name, value: cookieVal, domain: "127.0.0.1", path: "/" },
          { name, value: cookieVal, domain: "localhost", path: "/" },
        ]);
      }

      const page = await context.newPage();
      await page.route(isSupabaseUrl, handleSupabaseRoute);
      page.on("console", (msg) => console.log(`[PAGE LOG ${msg.type()}]`, msg.text()));
      page.on("pageerror", (err) => console.log("[PAGE ERROR]", err));
      page.on("request", (req) => console.log(`[PAGE REQ] ${req.method()} ${req.url()}`));
      page.on("requestfailed", (req) => console.log(`[PAGE REQ FAILED] ${req.method()} ${req.url()}:`, req.failure()?.errorText));

      // Ensure artifact output directories exist
      const __dirname = path.dirname(fileURLToPath(import.meta.url));
      const webRoot = path.resolve(__dirname, "..");
      const testResultsDir = path.resolve(webRoot, "test-results");
      const artifactsDir = path.resolve(webRoot, "artifacts/lifecycle");
      fs.mkdirSync(testResultsDir, { recursive: true });
      fs.mkdirSync(artifactsDir, { recursive: true });

      const saveScreenshot = async (filename: string) => {
        const pathInResults = path.join(testResultsDir, filename);
        const pathInArtifacts = path.join(artifactsDir, filename);
        await page.screenshot({ path: pathInResults, fullPage: true });
        fs.copyFileSync(pathInResults, pathInArtifacts);
        expect(fs.existsSync(pathInResults)).toBe(true);
        expect(fs.statSync(pathInResults).size).toBeGreaterThan(1000);
        expect(fs.existsSync(pathInArtifacts)).toBe(true);
        expect(fs.statSync(pathInArtifacts).size).toBeGreaterThan(1000);
      };

      // =========================================================================
      // STAGE 1: Warehouse Stock Verification
      // =========================================================================
      await page.goto("/office/stock");
      await expect(page.getByRole("heading", { name: "Stock", level: 1 })).toBeVisible();

      // Verify stock table displays all 31 KH Enterprises SKUs with 10 unit quantity
      const onHandRows = page.locator('tr[data-testid="on-hand"]');
      await expect(onHandRows).toHaveCount(31);

      // Verify all 31 KH Enterprises SKUs display location and on-hand quantity of 10 in Main Central Warehouse
      for (const sku of KH_SKUS) {
        const row = onHandRows.filter({ hasText: sku.code });
        await expect(row, `SKU row for ${sku.code} should be visible`).toBeVisible();
        await expect(row.locator('td[data-label="Location"]')).toContainText("Main Central Warehouse");
        await expect(row.locator('td[data-label="SKU"]')).toContainText(sku.code);
        await expect(row.locator('td[data-label="On hand"]')).toHaveText("10");
      }

      // Capture Stage 1 visual screenshot
      await saveScreenshot("stage-1-stock-verified.png");

      // =========================================================================
      // STAGE 2: Salon Order Placement via UI <OrderForm>
      // =========================================================================
      await page.goto("/office/orders");
      await expect(page.getByRole("heading", { name: "Orders", level: 1 })).toBeVisible();

      // Open <OrderForm>
      const createOrderBtn = page.getByRole("button", { name: "Create New Order" });
      await expect(createOrderBtn).toBeVisible();
      await createOrderBtn.click();

      // Form should now be rendered
      const orderForm = page.getByRole("form", { name: "New order" });
      await expect(orderForm).toBeVisible();

      // Select Salon: Star Salon Clifton
      const salonSelect = orderForm.locator("select#order-salon");
      await orderForm.locator(`select#order-salon option[value="${SALON_ID}"]`).waitFor({ state: "attached", timeout: 15_000 });
      await salonSelect.selectOption({ value: SALON_ID });

      // Search and select SKU for line 1
      const skuSearch = orderForm.locator('input[id^="sku-search-"]').first();
      await expect(skuSearch).toBeVisible();
      await skuSearch.fill(SKUS[0].code);

      const skuSelect = orderForm.locator('select[id^="sku-"]').first();
      await orderForm
        .locator(`select[id^="sku-"] option[value="${SKUS[0].id}"]`)
        .first()
        .waitFor({ state: "attached", timeout: 15_000 });
      await skuSelect.selectOption({ value: SKUS[0].id });

      // Verify Quantity defaults to 1 or fill 1
      const qtyInput = orderForm.locator('input[id^="qty-"]').first();
      await qtyInput.fill("1");

      // Select Plan: CASH
      const planSelect = orderForm.locator("select#order-plan");
      await planSelect.selectOption({ value: "CASH" });

      // Submit order creation
      const submitOrderBtn = orderForm.getByRole("button", { name: "Create order" });
      await expect(submitOrderBtn).toBeEnabled();
      await submitOrderBtn.click();

      // Verify order creation success notice
      await expect(page.getByTestId("inline-notice")).toContainText("Order created for Star Salon Clifton");

      // Capture Stage 2 visual screenshot
      await saveScreenshot("stage-2-order-created.png");

      // =========================================================================
      // STAGE 3: Batch Dispatch Manifest Generation
      // =========================================================================
      await page.goto("/office/deliveries");
      await expect(page.getByRole("heading", { name: /Deliver/i, level: 1 })).toBeVisible();

      // Switch to Batch Dispatch Manifests tab
      const manifestsTab = page.getByRole("button", { name: /Batch Dispatch Manifests/i });
      await manifestsTab.click();

      // Open Create Dispatch Manifest modal
      const openModalBtn = page.getByRole("button", { name: "+ Create Dispatch Manifest" });
      await expect(openModalBtn).toBeVisible();
      await openModalBtn.click();

      // Modal is open
      await expect(page.getByRole("heading", { name: "Create Consolidated Dispatch Manifest" })).toBeVisible();

      // Consignment & Driver info
      const consignmentInput = page.locator("#consignment-no-input");
      await consignmentInput.fill("TCS-78192842");

      const driverNameInput = page.locator("#driver-name-input");
      await driverNameInput.fill("Tariq Mehmood");

      const driverPhoneInput = page.locator("#driver-phone-input");
      await driverPhoneInput.fill("0300-1234567");

      // Submit manifest generation
      const generateBtn = page.getByRole("button", { name: /Generate Manifest/i });
      await expect(generateBtn).toBeEnabled();
      await generateBtn.click();

      // Printable manifest sheet appears
      const manifestSheet = page.locator('[data-testid="dispatch-manifest-sheet"]');
      await expect(manifestSheet).toBeVisible();
      await expect(manifestSheet).toContainText("MAN-26-000001");
      await expect(manifestSheet).toContainText("Tariq Mehmood");

      // Seal the manifest with SHA-256
      const sealBtn = manifestSheet.getByRole("button", { name: "Seal Manifest" });
      await expect(sealBtn).toBeVisible();
      await sealBtn.click();

      // Verify sealed status badge
      await expect(manifestSheet).toContainText("sealed");

      // Handover to courier (moves to in_transit)
      const handoverBtn = manifestSheet.getByRole("button", { name: "Dispatch to Courier" });
      await expect(handoverBtn).toBeVisible();
      await handoverBtn.click();

      // Verify in_transit status badge
      await expect(manifestSheet).toContainText("in transit");

      // Capture Stage 3 visual screenshot
      await saveScreenshot("stage-3-manifest-handover.png");

      // =========================================================================
      // STAGE 4: Invoice Billing Verification
      // =========================================================================
      await page.goto("/office/invoices");
      await expect(page.getByRole("heading", { name: "Invoices and receipts", level: 1 })).toBeVisible();

      // Locate the invoice in the list
      const invoiceRow = page.locator('tr[data-testid="invoice-row"]').first();
      await expect(invoiceRow).toBeVisible();
      await expect(invoiceRow).toContainText("INV-26-000001");
      await expect(invoiceRow).toContainText("Star Salon Clifton");

      // Open printable invoice sheet
      await invoiceRow.getByRole("link", { name: "INV-26-000001" }).click();
      await page.waitForURL("**/office/invoices/**");

      // Verify invoice sheet details
      const printableSheet = page.locator('[data-testid="invoice-sheet"]');
      await expect(printableSheet).toBeVisible();
      await expect(printableSheet).toContainText("INV-26-000001");
      await expect(printableSheet).toContainText("Star Salon Clifton");
      await expect(printableSheet).toContainText("KH Enterprises / Kiran DMS");
      await expect(printableSheet).toContainText("Rs 4,000");

      // Capture Stage 4 visual screenshot
      await saveScreenshot("stage-4-invoice-sheet.png");

      // Stop tracing and save trace.zip
      const traceInResults = path.join(testResultsDir, "trace.zip");
      const traceInArtifacts = path.join(artifactsDir, "trace.zip");
      if (manualTracing) {
        await context.tracing.stop({ path: traceInResults });
      } else {
        try {
          await context.tracing.stopChunk({ path: traceInResults });
          await context.tracing.startChunk();
        } catch {
          // If stopChunk fails, use existing trace
        }
      }

      if (!fs.existsSync(traceInResults)) {
        const candidateTraces = fs
          .readdirSync(testResultsDir, { recursive: true })
          .map((f) => path.join(testResultsDir, String(f)))
          .filter((f) => f.endsWith("trace.zip") && fs.existsSync(f) && fs.statSync(f).size > 1000);
        if (candidateTraces.length > 0) {
          fs.copyFileSync(candidateTraces[0], traceInResults);
        }
      }

      if (fs.existsSync(traceInResults)) {
        fs.copyFileSync(traceInResults, traceInArtifacts);
        expect(fs.statSync(traceInResults).size).toBeGreaterThan(1000);
        expect(fs.existsSync(traceInArtifacts)).toBe(true);
        expect(fs.statSync(traceInArtifacts).size).toBeGreaterThan(1000);
      }

      if (manualTracing) {
        await context.close();
      }
    });
  });
