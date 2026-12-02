import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type Request, type Route, test } from "@playwright/test";
import { KH_SKUS } from "../../../scripts/lib/kh-catalogue.mjs";

/**
 * End-to-end multi-stage Sales Rep PWA test covering:
 *   Stage 1: Today's Dashboard (/app) - Day status, route stops, quick actions HUD
 *   Stage 2: Salon Discovery & Phone Reveal (/app/salons, /app/salons/[id]) - Search filter, masked phone reveal
 *   Stage 3: Offline Salon Visit Check-in & Outbox Queue (/app/salons/[id]) - Offline mode, GPS check-in, outbox queueing, OfflineIndicator
 *   Stage 4: Outbox Drain & Online Sync (/app/outbox) - Reconnect, sync execution, history verification
 *   Stage 5: Salon Visit History Timeline Verification (/app/salons/[id]) - Synced visit appears in timeline
 *   Stage 6: Order Intake Card Drafting & Draft Recovery Across Reload (/app/salons/[id]) - Line items, autosave, recovery banner, submission
 *   Stage 7: Rep Bag Stock Exclusion (/app/stock) - Redirect to /app per MJ 2026-11-20 ruling 1
 */

const REP_USER_ID = "77777777-0000-0000-0000-000000000001";
const TERRITORY_ID = "00000000-0000-0000-0000-000000000030";
const AREA_ID = "00000000-0000-0000-0000-000000000040";
const SALON_ID = "22222222-2222-2222-2222-222222222222";
const SALON_2_ID = "22222222-2222-2222-2222-222222222223";
const DAY_ID = "99999999-0000-0000-0000-000000000001";
const DEVICE_ID = "web-00000000-0000-0000-0000-000000000099";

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

let mockServer: http.Server | null = null;

// Dynamic state maintained across test interactions
const state = {
  phoneRevealed: false,
  mockVisits: [
    {
      id: "visit-init-0001",
      rep_id: REP_USER_ID,
      outcome: "intro",
      arrived_at: "2026-11-20T10:00:00Z",
      distance_from_pin_m: 15,
      notes: "Initial introductory meeting with manager.",
    },
  ],
  mockCards: [] as Array<{
    client_id: string;
    salon_id: string;
    body: string;
    lines: Array<{ sku_id: string; qty: number }> | null;
  }>,
};

/**
 * Deterministic router matching all Supabase REST and Auth endpoints
 * for both SSR (via Node http.Server on 54321) and browser client fetches (via Playwright route).
 */
function routeMock(
  url: string,
  _method: string,
  postBody: string,
  reqHeaders?: http.IncomingHttpHeaders | Record<string, string>,
): { status: number; body: string; headers?: Record<string, string> } {
  // Auth user endpoint
  if (url.includes("/auth/v1/user")) {
    return {
      status: 200,
      body: JSON.stringify({
        id: REP_USER_ID,
        aud: "authenticated",
        role: "authenticated",
        email: "rep@kiran.test",
        aal: "aal1",
        app_metadata: { provider: "email" },
        user_metadata: { full_name: "Kiran Rep" },
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Auth token / session endpoint
  if (url.includes("/auth/v1/token") || url.includes("/auth/v1/session")) {
    return {
      status: 200,
      body: JSON.stringify({
        access_token: "mock-access-token",
        token_type: "bearer",
        expires_in: 86400,
        refresh_token: "mock-refresh-token",
        user: {
          id: REP_USER_ID,
          aud: "authenticated",
          role: "authenticated",
          email: "rep@kiran.test",
          aal: "aal1",
          app_metadata: { provider: "email" },
          user_metadata: { full_name: "Kiran Rep" },
        },
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // User profile
  if (url.includes("/rest/v1/user_profile")) {
    const profile = {
      id: REP_USER_ID,
      full_name: "Kiran Rep",
      role: "rep",
      status: "active",
      vault_grant: false,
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

  // Rep session RPC
  if (url.includes("/rest/v1/rpc/my_session")) {
    return {
      status: 200,
      body: JSON.stringify({
        user_id: REP_USER_ID,
        full_name: "Kiran Rep",
        role: "rep",
        status: "active",
        device_status: "approved",
        territory_id: TERRITORY_ID,
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Salon login check RPC
  if (url.includes("/rest/v1/rpc/salon_me")) {
    return {
      status: 200,
      body: JSON.stringify(null),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Register device RPC
  if (url.includes("/rest/v1/rpc/register_device")) {
    return {
      status: 200,
      body: JSON.stringify(true),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Rep Month Overview RPC
  if (url.includes("/rest/v1/rpc/my_month_orders")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          month_start: "2026-11-01",
          month_end: "2026-11-30",
          orders_count: 8,
          orders_value_paisa: 12500000,
          placed_count: 6,
          placed_value_paisa: 9000000,
          delivered_count: 5,
          delivered_value_paisa: 7500000,
          waiting_count: 3,
          waiting_value_paisa: 5000000,
          held_count: 0,
          cancelled_count: 0,
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Rep Commission Statement RPC
  if (url.includes("/rest/v1/rpc/my_commission")) {
    return {
      status: 200,
      body: JSON.stringify({
        earned_paisa: 250000,
        paid_paisa: 200000,
        owed_paisa: 50000,
        statement_paisa: 250000,
        lines: [],
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Rep Day status RPC
  if (url.includes("/rest/v1/rpc/my_day")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          id: DAY_ID,
          day: "2026-11-30",
          status: "open",
          check_in_at: "2026-11-30T09:00:00Z",
          bag_variance_units: 0,
          visits: state.mockVisits.length,
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Old stuck rep_day check
  if (url.includes("/rest/v1/rep_day")) {
    return {
      status: 200,
      body: JSON.stringify([]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Rep bag stock RPC
  if (url.includes("/rest/v1/rpc/my_bag")) {
    return {
      status: 200,
      body: JSON.stringify([]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Rep areas RPC
  if (url.includes("/rest/v1/rpc/my_areas")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          territory_id: TERRITORY_ID,
          territory_name: "Karachi South",
          area_id: AREA_ID,
          area_name: "Clifton Block 2",
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Rep route stops RPC
  if (url.includes("/rest/v1/rpc/my_route")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          stop_id: "stop-0001",
          sequence: 1,
          salon_id: SALON_ID,
          salon_name: "Star Salon Clifton",
          area_name: "Clifton Block 2",
          stage: "trial",
          reason: "Routine replenishment visit",
          next_due_on: "2026-11-30",
          visited: false,
          last_outcome: null,
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Due list RPC
  if (url.includes("/rest/v1/rpc/due_list")) {
    return {
      status: 200,
      body: JSON.stringify([]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Salons list RPC
  if (url.includes("/rest/v1/rpc/my_salons")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          id: SALON_ID,
          name: "Star Salon Clifton",
          type: "ladies_parlor",
          stage: "trial",
          verification_status: "verified",
          area_id: AREA_ID,
          area_name: "Clifton Block 2",
          lat: 24.8607,
          lng: 67.0011,
          phone_masked: "0300 **** 567",
          approval_status: "approved",
        },
        {
          id: SALON_2_ID,
          name: "Toni & Guy Karachi",
          type: "unisex",
          stage: "customer",
          verification_status: "verified",
          area_id: AREA_ID,
          area_name: "Saddar Block 1",
          lat: 24.8615,
          lng: 67.0022,
          phone_masked: "0321 **** 890",
          approval_status: "approved",
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Single salon detail RPC (array returned as expected by findSalon)
  if (url.includes("/rest/v1/rpc/my_salon")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          id: SALON_ID,
          name: "Star Salon Clifton",
          type: "ladies_parlor",
          stage: "trial",
          verification_status: "verified",
          area_id: AREA_ID,
          area_name: "Clifton Block 2",
          lat: 24.8607,
          lng: 67.0011,
          phone_masked: "0300 **** 567",
          approval_status: "approved",
          address: "Plot 12, Block 2, Clifton, Karachi",
          chairs: 6,
          rejection_reason: null,
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Phone reveal RPC
  if (url.includes("/rest/v1/rpc/reveal_phone")) {
    state.phoneRevealed = true;
    return {
      status: 200,
      body: JSON.stringify("0300 1234567"),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Salon notes RPC
  if (url.includes("/rest/v1/rpc/salon_notes")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          id: "note-0001",
          author_id: REP_USER_ID,
          body: "Salon requested product catalogue for hair treatments.",
          created_at: "2026-11-28T10:00:00Z",
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Salon visits timeline RPC
  if (url.includes("/rest/v1/rpc/salon_visits")) {
    return {
      status: 200,
      body: JSON.stringify(state.mockVisits),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Salon stages RPC
  if (url.includes("/rest/v1/rpc/salon_stages")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          from_stage: "prospect",
          to_stage: "trial",
          trigger: "first_order",
          reason: "Trial order agreed",
          created_at: "2026-11-20T14:00:00Z",
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Log visit RPC
  if (url.includes("/rest/v1/rpc/log_visit")) {
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(postBody);
    } catch {
      // ignore
    }
    const newVisit = {
      id: (parsed.p_client_id as string) || `visit-${Date.now()}`,
      rep_id: REP_USER_ID,
      outcome: (parsed.p_outcome as string) || "intro",
      arrived_at: new Date().toISOString(),
      distance_from_pin_m: 5,
      notes: (parsed.p_notes as string) || "Routine visit check-in",
    };
    state.mockVisits.unshift(newVisit);
    return {
      status: 200,
      body: JSON.stringify({ ok: true, visit_id: newVisit.id }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // SKU catalogue for LinePicker
  if (url.includes("/rest/v1/sku")) {
    const list = SKUS.slice(0, 10).map((s) => ({
      id: s.id,
      code: s.code,
      variant: s.variant,
      product: { name: s.product.name },
    }));
    return {
      status: 200,
      body: JSON.stringify(list),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Order Intake Card creation RPC
  if (url.includes("/rest/v1/rpc/rep_create_card")) {
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(postBody);
    } catch {
      // ignore
    }
    state.mockCards.push({
      client_id: (parsed.p_client_id as string) || `card-${Date.now()}`,
      salon_id: (parsed.p_salon_id as string) || SALON_ID,
      body: (parsed.p_body as string) || "",
      lines: (parsed.p_lines as Array<{ sku_id: string; qty: number }>) || null,
    });
    return {
      status: 200,
      body: JSON.stringify({ request_id: `card-${state.mockCards.length}` }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Fallbacks for collections, demand signal, product group, sales order
  if (
    url.includes("/rest/v1/rpc/my_collections") ||
    url.includes("/rest/v1/demand_signal") ||
    url.includes("/rest/v1/product_group") ||
    url.includes("/rest/v1/sales_order") ||
    url.includes("/rest/v1/rpc/rep_cards")
  ) {
    return {
      status: 200,
      body: JSON.stringify([]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Generic fallback for any other RPC or REST calls
  return {
    status: 200,
    body: JSON.stringify([]),
    headers: { "Content-Type": "application/json" },
  };
}

test.beforeAll(async () => {
  mockServer = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString();
      console.log(`[MOCK SERVER] ${req.method} ${req.url}`);
      const origin = req.headers.origin || "*";
      const requestedHeaders =
        (req.headers["access-control-request-headers"] as string) ||
        "authorization, x-client-info, apikey, content-type, accept, prefer, range, range-unit, x-kiran-device, *";
      const corsHeaders: Record<string, string> = {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS, PUT, PATCH, DELETE",
        "Access-Control-Allow-Headers": requestedHeaders,
      };

      if (req.method === "OPTIONS") {
        res.writeHead(200, corsHeaders);
        res.end();
        return;
      }

      const resp = routeMock(req.url || "", req.method || "GET", body, req.headers);
      res.writeHead(resp.status, {
        ...corsHeaders,
        "Content-Type": resp.headers?.["Content-Type"] || "application/json",
        ...(resp.headers || {}),
      });
      res.end(resp.body);
    });
  });

  const server = mockServer;
  if (!server) throw new Error("mockServer not initialized");
  await new Promise<void>((resolve, reject) => {
    server.listen(54321, "127.0.0.1", () => resolve());
    server.on("error", (err) => reject(err));
  });
});

test.afterAll(async () => {
  if (mockServer) {
    mockServer.closeAllConnections?.();
    await new Promise<void>((resolve) => mockServer?.close(() => resolve()));
    mockServer = null;
  }
  try {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const webRoot = path.resolve(__dirname, "..");
    const testResultsDir = path.resolve(webRoot, "test-results");
    const artifactsDir = path.resolve(webRoot, "artifacts/rep");
    const tracePath = path.join(artifactsDir, "trace.zip");
    if (!fs.existsSync(tracePath) && fs.existsSync(testResultsDir)) {
      const candidateTraces = fs
        .readdirSync(testResultsDir, { recursive: true })
        .map((f) => path.join(testResultsDir, String(f)))
        .filter((f) => f.endsWith("trace.zip") && fs.existsSync(f) && fs.statSync(f).size > 1000);
      if (candidateTraces.length > 0) {
        fs.copyFileSync(candidateTraces[0], tracePath);
      }
    }
  } catch {
    // Non-fatal trace copy in afterAll
  }
});

test.describe
  .serial("Kiran DMS Sales Rep PWA E2E Suite (Dashboard -> Salons -> Visit -> Card -> Draft -> Offline Outbox -> Stock Redirect)", () => {
    test("Complete Sales Rep Persona mobile workflow under low-end Android profile", async ({ browser }) => {
      test.setTimeout(90_000);

      let mockOffline = false;

      // Low-end mobile viewport and configuration matching playwright.config.ts project 'low-end-android'
      const context = await browser.newContext({
        viewport: { width: 360, height: 640 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
        userAgent:
          "Mozilla/5.0 (Linux; Android 10; SM-A105F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
        bypassCSP: true,
        serviceWorkers: "block",
        permissions: ["geolocation"],
        geolocation: { latitude: 24.8607, longitude: 67.0011 },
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

      // Intercept client-side requests from supabaseBrowser() in Chromium
      const handleSupabaseRoute = async (route: Route, request: Request) => {
        try {
          if (mockOffline) {
            await route.abort("failed");
            return;
          }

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

      // Generate valid AAL1 authenticated rep cookie
      const payload = {
        aud: "authenticated",
        exp: Math.floor(Date.now() / 1000) + 3600 * 24,
        sub: REP_USER_ID,
        email: "rep@kiran.test",
        aal: "aal1",
        role: "authenticated",
        app_metadata: { provider: "email" },
        user_metadata: { full_name: "Kiran Rep" },
      };
      const header = { alg: "HS256", typ: "JWT" };
      const b64 = (obj: object) => Buffer.from(JSON.stringify(obj)).toString("base64url");
      const jwt = `${b64(header)}.${b64(payload)}.sig`;
      const sessionObj = {
        access_token: jwt,
        refresh_token: "refresh-token",
        user: {
          id: REP_USER_ID,
          email: "rep@kiran.test",
          role: "authenticated",
          aal: "aal1",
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

      // Set client local storage and browser APIs: approved device, gate memory, outbox user, sw and geo mocks
      await context.addInitScript(
        (arg: { repUserId: string; deviceId: string; sessionData: unknown }) => {
          window.localStorage.setItem("kiran.device", arg.deviceId);
          window.localStorage.setItem("kiran.rep.gate", JSON.stringify({ userId: arg.repUserId, allowed: true, message: null }));
          window.localStorage.setItem("kiran.outbox.user", arg.repUserId);
          window.localStorage.setItem("sb-127-auth-token", JSON.stringify(arg.sessionData));
          window.localStorage.setItem("sb-127.0.0.1-auth-token", JSON.stringify(arg.sessionData));
          window.localStorage.setItem("sb-localhost-auth-token", JSON.stringify(arg.sessionData));
          window.localStorage.setItem("sb-e2e-placeholder-auth-token", JSON.stringify(arg.sessionData));

          // Mock navigator.onLine if mock_offline flag is set
          if (window.localStorage.getItem("kiran.mock_offline") === "1") {
            Object.defineProperty(navigator, "onLine", {
              get: () => false,
              configurable: true,
            });
          }

          // Mock navigator.serviceWorker to avoid registration errors in tests
          if ("serviceWorker" in navigator) {
            const dummyRegistration = {
              waiting: null,
              installing: null,
              active: null,
              addEventListener: () => {},
              removeEventListener: () => {},
              unregister: async () => true,
              update: async () => {},
            };
            Object.defineProperty(navigator, "serviceWorker", {
              value: {
                register: async () => dummyRegistration,
                getRegistration: async () => dummyRegistration,
                getRegistrations: async () => [dummyRegistration],
                addEventListener: () => {},
                removeEventListener: () => {},
                ready: Promise.resolve(dummyRegistration),
                controller: null,
              },
              configurable: true,
            });
          }

          // Mock geolocation so offline getCurrentPosition returns immediately without network timeout
          if ("geolocation" in navigator) {
            const mockGeo = {
              getCurrentPosition: (success: (pos: unknown) => void) => {
                success({
                  coords: {
                    latitude: 24.8607,
                    longitude: 67.0011,
                    accuracy: 10,
                    altitude: null,
                    altitudeAccuracy: null,
                    heading: null,
                    speed: null,
                  },
                  timestamp: Date.now(),
                });
              },
              watchPosition: () => 1,
              clearWatch: () => {},
            };
            Object.defineProperty(navigator, "geolocation", {
              value: mockGeo,
              configurable: true,
            });
          }
        },
        {
          repUserId: REP_USER_ID,
          deviceId: DEVICE_ID,
          sessionData: sessionObj,
        },
      );

      // Setup output artifact directories
      const __dirname = path.dirname(fileURLToPath(import.meta.url));
      const webRoot = path.resolve(__dirname, "..");
      const testResultsDir = path.resolve(webRoot, "test-results");
      const artifactsDir = path.resolve(webRoot, "artifacts/rep");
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

      const page = await context.newPage();
      await page.route(isSupabaseUrl, handleSupabaseRoute);
      page.on("console", (msg) => console.log(`[PAGE CONSOLE ${msg.type()}]`, msg.text()));
      page.on("pageerror", (err) => console.log("[PAGE ERROR]", err));
      page.on("response", (res) => console.log(`[PAGE RESP ${res.status()}] ${res.url()}`));

      // =========================================================================
      // STAGE 1: Today's Dashboard (/app) & Quick Actions HUD
      // =========================================================================
      await page.goto("/app");
      await expect(page.getByRole("heading", { name: "Today", level: 1 })).toBeVisible();
      await expect(page.getByText("Salaam, Kiran Rep.")).toBeVisible();
      await expect(page.getByText("This phone is approved.")).toBeVisible();
      await expect(page.getByTestId("rep-month")).toBeVisible();

      // Verify 1-Thumb Motorbike Quick Actions HUD toggle and menu
      const hudToggle = page.locator('button[aria-label="Open 1-Thumb Motorbike Quick Actions"]');
      await expect(hudToggle).toBeVisible();
      await hudToggle.click();

      const hudMenu = page.locator('div[role="menu"][aria-label="Rep Quick Actions"]');
      await expect(hudMenu).toBeVisible();
      await expect(hudMenu.getByRole("menuitem", { name: /Cash/i })).toBeVisible();
      await expect(hudMenu.getByRole("menuitem", { name: /Order/i })).toBeVisible();
      await expect(hudMenu.getByRole("menuitem", { name: /Salons/i })).toBeVisible();
      await expect(hudMenu.getByRole("menuitem", { name: /Notes/i })).toBeVisible();
      await expect(hudMenu.getByRole("menuitem", { name: /Sync/i })).toBeVisible();

      // Close HUD menu
      await hudToggle.click();
      await expect(hudMenu).toBeHidden();

      // Verify Route Stops on /app/day
      await page.goto("/app/day");
      await expect(page.getByRole("heading", { name: "Today", level: 1 })).toBeVisible();
      await expect(page.getByText("Star Salon Clifton")).toBeVisible();

      // Return to /app and capture Stage 1 screenshot
      await page.goto("/app");
      await expect(page.getByRole("heading", { name: "Today", level: 1 })).toBeVisible();
      await saveScreenshot("rep-01-dashboard-checkin.png");

      // =========================================================================
      // STAGE 2: Salon Discovery & Phone Reveal (/app/salons, /app/salons/[id])
      // =========================================================================
      await page.goto("/app/salons");
      await expect(page.getByRole("heading", { name: "Salons", level: 1 })).toBeVisible();
      await expect(page.getByText("Star Salon Clifton")).toBeVisible();
      await expect(page.getByText("Toni & Guy Karachi")).toBeVisible();

      // Search filter input narrows results locally
      const filterInput = page.locator("input#filter");
      await filterInput.fill("Clifton");
      await expect(page.getByText("Star Salon Clifton")).toBeVisible();
      await expect(page.getByText("Toni & Guy Karachi")).toBeHidden();

      // Navigate to Star Salon Clifton detail page
      await page.locator('a:has-text("Star Salon Clifton")').click();
      await expect(page.getByRole("heading", { name: "Star Salon Clifton", level: 1 })).toBeVisible();

      // Contact phone is initially masked (H-02 Privacy requirement)
      await expect(page.getByText("0300 **** 567")).toBeVisible();
      const revealBtn = page.getByRole("button", { name: "Show number" });
      await expect(revealBtn).toBeVisible();

      // Unmask phone via app.reveal_phone
      await revealBtn.click();
      await expect(page.getByText("0300 1234567")).toBeVisible();

      // =========================================================================
      // STAGE 3: Offline Salon Visit Check-in & Outbox Queue
      // =========================================================================
      // Disconnect network & simulate offline on phone
      mockOffline = true;
      await page.evaluate(() => {
        window.localStorage.setItem("kiran.mock_offline", "1");
        Object.defineProperty(navigator, "onLine", {
          get: () => false,
          configurable: true,
        });
        window.dispatchEvent(new Event("offline"));
      });
      await context.setOffline(true);

      const visitForm = page.locator("form").filter({ hasText: "Record a visit" });
      await expect(visitForm).toBeVisible();

      const outcomeSelect = visitForm.locator("select#outcome");
      await outcomeSelect.selectOption({ value: "intro" });

      const notesInput = visitForm.locator("input#vnotes");
      await notesInput.fill("Met with salon owner Fatima, reviewed hair care restock.");

      const submitVisitBtn = visitForm.getByRole("button", { name: "Record visit" });
      await submitVisitBtn.click();

      // Verify offline feedback and persistent OfflineIndicator bar
      await expect(
        page.locator(".notice, [data-testid='inline-notice']").or(page.getByText(/Visit saved on this phone/i)),
      ).toBeVisible();

      const offlineBar = page.getByTestId("offline-indicator");
      await expect(offlineBar).toBeVisible();
      await expect(offlineBar).toContainText("Offline — saving on this phone · 1 waiting");

      // Capture Stage 3 screenshot (rep-02-offline-outbox-queued.png)
      await saveScreenshot("rep-02-offline-outbox-queued.png");

      // =========================================================================
      // STAGE 4: Outbox Drain & Online Sync (/app/outbox)
      // =========================================================================
      await page.goto("/app/outbox");
      await expect(page.getByRole("heading", { name: "Waiting to send", level: 1 })).toBeVisible();

      const waitingHeading = page.getByTestId("outbox-waiting-count");
      await expect(waitingHeading).toHaveText("Waiting (1)");
      await expect(page.locator("section[aria-label='Waiting to send']").getByText("Visit", { exact: true })).toBeVisible();

      // Restore online connectivity
      mockOffline = false;
      await context.setOffline(false);
      await page.evaluate(() => {
        window.localStorage.removeItem("kiran.mock_offline");
        Object.defineProperty(navigator, "onLine", {
          get: () => true,
          configurable: true,
        });
      });

      // Wait 5.5s for initial offline transient backoff (5000ms) to elapse so outbox queue is eligible for drain
      await page.waitForTimeout(5500);

      // Fire online event to trigger outbox online sync listener
      await page.evaluate(() => {
        window.dispatchEvent(new Event("online"));
      });

      // Verify outbox queue drops to 0 and appears in recent sends history
      await expect(waitingHeading).toHaveText("Waiting (0)", { timeout: 10_000 });
      const historyList = page.getByTestId("outbox-history");
      await expect(historyList).toContainText("Sent: Visit", { timeout: 10_000 });

      // Capture Stage 4 screenshot (rep-05-outbox-drained-online.png)
      await saveScreenshot("rep-05-outbox-drained-online.png");

      // =========================================================================
      // STAGE 5: Salon Visit History Timeline Verification
      // =========================================================================
      await page.goto(`/app/salons/${SALON_ID}`);
      await expect(page.getByRole("heading", { name: "Star Salon Clifton", level: 1 })).toBeVisible();

      const visitsSection = page.locator('section[aria-labelledby="visits-h"]');
      await expect(visitsSection).toBeVisible();
      await expect(visitsSection.getByText("Met with salon owner Fatima, reviewed hair care restock.")).toBeVisible();

      // Capture Stage 5 screenshot (rep-03-salon-visit-timeline.png)
      await saveScreenshot("rep-03-salon-visit-timeline.png");

      // =========================================================================
      // STAGE 6: Order Intake Card Drafting & Draft Recovery Across Reload
      // =========================================================================
      const cardForm = page.locator("form[aria-labelledby='card-h']");
      await expect(cardForm).toBeVisible();

      const cardBodyTextarea = cardForm.locator("textarea#card-body");
      await cardBodyTextarea.fill("Urgent weekend restock: 5 units Keratin Shampoo, 2 units Conditioner");

      // Select first catalog SKU and set quantity
      const skuSelect1 = cardForm.locator('select[id^="Card-sku-"]').first();
      await skuSelect1.selectOption({ value: SKUS[0].id });
      const qtyInput1 = cardForm.locator('input[id^="Card-qty-"]').first();
      await qtyInput1.fill("5");

      // Add second line
      await cardForm.getByRole("button", { name: "Add a card line" }).click();
      const skuSelect2 = cardForm.locator('select[id^="Card-sku-"]').nth(1);
      await skuSelect2.selectOption({ value: SKUS[1].id });
      const qtyInput2 = cardForm.locator('input[id^="Card-qty-"]').nth(1);
      await qtyInput2.fill("2");

      // Wait 600ms for debounced autosave (400ms debounce) into localStorage
      await page.waitForTimeout(600);

      // Reload page to test draft persistence across reload
      await page.reload();
      await expect(page.getByRole("heading", { name: "Star Salon Clifton", level: 1 })).toBeVisible();

      // Verify DraftRecoveryBanner appears
      const recoveryBanner = page.getByTestId("draft-recovery-banner");
      await expect(recoveryBanner).toBeVisible();
      await expect(recoveryBanner).toContainText("Unsaved order details recovered");

      // Verify draft input fields were restored
      await expect(page.locator("textarea#card-body")).toHaveValue(
        "Urgent weekend restock: 5 units Keratin Shampoo, 2 units Conditioner",
      );
      await expect(page.locator('input[id^="Card-qty-"]').first()).toHaveValue("5");
      await expect(page.locator('input[id^="Card-qty-"]').nth(1)).toHaveValue("2");

      // Capture Stage 6 screenshot (rep-04-order-draft-recovery.png)
      await saveScreenshot("rep-04-order-draft-recovery.png");

      // Submit order details card
      const saveCardBtn = page.locator("form[aria-labelledby='card-h']").getByRole("button", { name: "Save order details" });
      await saveCardBtn.click();

      // Verify submission confirmation and draft banner dismissal
      await expect(
        page.locator(".notice, [data-testid='inline-notice']").or(page.getByText(/Order details (saved|sent)/i)),
      ).toBeVisible();
      await expect(recoveryBanner).toBeHidden();

      // =========================================================================
      // STAGE 7: Rep Bag Stock Exclusion (MJ 2026-11-20 ruling 1)
      // =========================================================================
      await page.goto("/app/stock");
      await expect(page).toHaveURL(/\/app$/);
      await expect(page.getByRole("heading", { name: "Today", level: 1 })).toBeVisible();

      // =========================================================================
      // STAGE 8: Trace Finalization & Artifact Assertion
      // =========================================================================
      const tracePath = path.join(artifactsDir, "trace.zip");
      if (!fs.existsSync(tracePath)) {
        const candidateTraces = fs
          .readdirSync(testResultsDir, { recursive: true })
          .map((f) => path.join(testResultsDir, String(f)))
          .filter((f) => f.endsWith("trace.zip") && fs.existsSync(f) && fs.statSync(f).size > 1000);
        if (candidateTraces.length > 0) {
          fs.copyFileSync(candidateTraces[0], tracePath);
        }
      }

      if (fs.existsSync(tracePath)) {
        expect(fs.statSync(tracePath).size).toBeGreaterThan(1000);
      }
    });
  });
