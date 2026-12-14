import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { type BrowserContext, expect, type Request, type Route, test } from "@playwright/test";
import { KH_SKUS } from "../../../scripts/lib/kh-catalogue.mjs";

/**
 * End-to-end multi-role test covering Kiran DMS Owner & Manager office workflows:
 *   Stage 1: Manager stock operations & RBAC check (/office/stock)
 *   Stage 2: Manager visits Approvals - Maker-Checker enforcement (/office/approvals)
 *   Stage 3: Session switch to Owner & Dual-Custody Approval decision (/office/approvals)
 *   Stage 4: Owner posts approved stock adjustment and updates Rep Bag Limit (/office/stock)
 *   Stage 5: Order review, Credit hold release, and Franchise Group Credit Management (/office/orders, /office/salons/groups)
 *   Stage 6: Executive Morning Tea Digest HUD, Bank Reconciliation H-12 Maker-Checker check, and Merkle Audit Chain (/office/digest, /office/reconciliation, /office/audit)
 */

const OWNER_USER_ID = "11111111-1111-1111-1111-111111111111";
const MANAGER_USER_ID = "66666666-6666-6666-6666-666666666666";
const REP_USER_ID = "77777777-0000-0000-0000-000000000001";
const WAREHOUSE_ID = "00000000-0000-0000-0000-000000000010";
const REP_BAG_ID = "00000000-0000-0000-0000-000000000020";
const SALON_ID = "22222222-2222-2222-2222-222222222222";
const GROUP_ID = "88888888-8888-8888-8888-888888888888";
const ORDER_ID = "33333333-3333-3333-3333-333333333333";
const ADJUSTMENT_ID = "55555555-5555-5555-5555-555555555555";
const RECON_IMPORT_ID = "44444444-4444-4444-4444-444444444444";
const STATEMENT_LINE_ID = "99999999-9999-9999-9999-999999999991";
const CANDIDATE_PAYMENT_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const SUPABASE_URL = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321");
const SUPABASE_PORT = Number(SUPABASE_URL.port || (SUPABASE_URL.protocol === "https:" ? 443 : 80));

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

// Application state tracked across the test stages
let activeRole: "owner" | "manager" = "manager";
let bagLimitPaisa = 5_000_000; // Rs 50,000 initially
let groupMasterLimitPaisa = 50_000_000; // Rs 500,000 initially

let adjustmentRequested = false;
let adjustmentApproved = false;
let adjustmentPosted = false;

let goodsInUnits = 0;
let stockIssueProposed = false;

let orderCreditHoldReleased = false;

const stockOnHand = SKUS.map((sku) => ({
  location_id: WAREHOUSE_ID,
  sku_id: sku.id,
  on_hand: 10,
}));

function getActiveUserId(reqHeaders?: http.IncomingHttpHeaders | Record<string, string>): string {
  const authHeader = String(reqHeaders?.authorization ?? "");
  if (authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7);
    const parts = token.split(".");
    if (parts.length === 3) {
      try {
        const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString());
        if (payload.sub === OWNER_USER_ID || payload.sub === MANAGER_USER_ID) {
          return payload.sub;
        }
      } catch {
        // Fallback to activeRole
      }
    }
  }
  return activeRole === "owner" ? OWNER_USER_ID : MANAGER_USER_ID;
}

function routeMock(
  url: string,
  _method: string,
  postBody: string,
  reqHeaders?: http.IncomingHttpHeaders | Record<string, string>,
): { status: number; body: string; headers?: Record<string, string> } {
  const currentUserId = getActiveUserId(reqHeaders);
  const isOwner = currentUserId === OWNER_USER_ID;

  // Auth endpoint
  if (url.includes("/auth/v1/user")) {
    return {
      status: 200,
      body: JSON.stringify({
        id: currentUserId,
        aud: "authenticated",
        role: "authenticated",
        email: isOwner ? "owner@kiran.test" : "manager@kiran.test",
        aal: "aal2",
        app_metadata: { provider: "email" },
        user_metadata: { full_name: isOwner ? "Kiran Owner" : "Kiran Manager" },
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // User profile
  if (url.includes("/rest/v1/user_profile")) {
    const profile = {
      id: currentUserId,
      full_name: isOwner ? "Kiran Owner" : "Kiran Manager",
      role: isOwner ? "owner" : "manager",
      status: "active",
      vault_grant: isOwner,
    };
    const acceptHeader = String(reqHeaders?.accept ?? "");
    if (acceptHeader.includes("application/vnd.pgrst.object+json")) {
      return {
        status: 200,
        body: JSON.stringify(profile),
        headers: { "Content-Type": "application/vnd.pgrst.object+json" },
      };
    }
    if (url.includes("id=eq.")) {
      return {
        status: 200,
        body: JSON.stringify([profile]),
        headers: { "Content-Type": "application/json" },
      };
    }
    // List query for people
    return {
      status: 200,
      body: JSON.stringify([
        { id: OWNER_USER_ID, full_name: "Kiran Owner", role: "owner", status: "active" },
        { id: MANAGER_USER_ID, full_name: "Kiran Manager", role: "manager", status: "active" },
        { id: REP_USER_ID, full_name: "Tariq Rep", role: "rep", status: "active" },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // My session RPC
  if (url.includes("/rest/v1/rpc/my_session")) {
    return {
      status: 200,
      body: JSON.stringify({
        user_id: currentUserId,
        full_name: isOwner ? "Kiran Owner" : "Kiran Manager",
        role: isOwner ? "owner" : "manager",
        status: "active",
        device_status: "approved",
      }),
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
        {
          id: REP_BAG_ID,
          kind: "rep_bag",
          name: "South Karachi Bag",
          owner_user_id: REP_USER_ID,
          bag_value_limit_paisa: bagLimitPaisa,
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
      body: JSON.stringify(stockOnHand),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Stock issues
  if (url.includes("/rest/v1/stock_issue")) {
    if (!stockIssueProposed) {
      return { status: 200, body: JSON.stringify([]), headers: { "Content-Type": "application/json" } };
    }
    return {
      status: 200,
      body: JSON.stringify([
        {
          id: "66666666-0000-0000-0000-000000000001",
          direction: "to_rep",
          warehouse_id: WAREHOUSE_ID,
          bag_id: REP_BAG_ID,
          lines: [{ sku_id: SKUS[0].id, qty: 5 }],
          counted_lines: null,
          status: "pending",
          decision_note: null,
          created_at: new Date().toISOString(),
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Pending approvals RPC
  if (url.includes("/rest/v1/rpc/office_pending_approvals")) {
    const list = [];
    if (adjustmentRequested && !adjustmentPosted) {
      list.push({
        request_id: ADJUSTMENT_ID,
        kind: "adjustment",
        subject_type: "stock_location",
        subject_id: WAREHOUSE_ID,
        location_name: "Main Central Warehouse",
        sku_code: SKUS[0].code,
        qty_delta: 10,
        reason: "Opening stock count for warehouse audit",
        maker_user_id: MANAGER_USER_ID,
        maker_name: "Kiran Manager",
        checker_role_required: "owner",
        status: adjustmentApproved ? "approved" : "pending",
        made_by_me: currentUserId === MANAGER_USER_ID,
        created_at: new Date().toISOString(),
      });
    }
    return {
      status: 200,
      body: JSON.stringify(list),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Refused approvals RPC
  if (url.includes("/rest/v1/rpc/office_refused_approvals")) {
    return {
      status: 200,
      body: JSON.stringify([]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Request approval RPC (Manager asks for opening stock adjustment)
  if (url.includes("/rest/v1/rpc/request_approval")) {
    adjustmentRequested = true;
    return {
      status: 200,
      body: JSON.stringify({ request_id: ADJUSTMENT_ID, status: "pending" }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Decide approval RPC (Owner decides approval)
  if (url.includes("/rest/v1/rpc/decide_approval")) {
    adjustmentApproved = true;
    return {
      status: 200,
      body: JSON.stringify({ request_id: ADJUSTMENT_ID, status: "approved" }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Office post adjustment RPC (Owner posts approved adjustment to stock)
  if (url.includes("/rest/v1/rpc/office_post_adjustment")) {
    adjustmentPosted = true;
    const item = stockOnHand.find((h) => h.sku_id === SKUS[0].id);
    if (item) item.on_hand += 10;
    return {
      status: 200,
      body: JSON.stringify({ ok: true }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Owner set bag limit RPC (Owner updates rep bag value limit)
  if (url.includes("/rest/v1/rpc/owner_set_bag_limit")) {
    try {
      const parsed = JSON.parse(postBody || "{}");
      if (parsed.p_bag_value_limit_paisa) {
        bagLimitPaisa = Number(parsed.p_bag_value_limit_paisa);
      }
    } catch {
      // ignore
    }
    return {
      status: 200,
      body: JSON.stringify({ ok: true }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Office receive stock RPC (Goods in receipt batch)
  if (url.includes("/rest/v1/rpc/office_receive_stock")) {
    goodsInUnits += 50;
    const item = stockOnHand.find((h) => h.sku_id === SKUS[0].id);
    if (item) item.on_hand += 50;
    return {
      status: 200,
      body: JSON.stringify({ replay: false, lines: 1, units: 50, client_id: crypto.randomUUID() }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Office propose stock issue RPC
  if (url.includes("/rest/v1/rpc/office_propose_stock_issue")) {
    stockIssueProposed = true;
    return {
      status: 200,
      body: JSON.stringify({ id: "66666666-0000-0000-0000-000000000001", status: "pending" }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Office orders RPC
  if (url.includes("/rest/v1/rpc/office_orders")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          id: ORDER_ID,
          salon_id: SALON_ID,
          status: orderCreditHoldReleased ? "confirmed" : "draft",
          plan: "CASH",
          total_paisa: 500_000,
          source_channel: "office",
          rep_id: null,
          assigned_rep_id: null,
          created_at: new Date().toISOString(),
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Sales order table
  if (url.includes("/rest/v1/sales_order")) {
    const orderObj = {
      id: ORDER_ID,
      salon_id: SALON_ID,
      status: orderCreditHoldReleased ? "confirmed" : "draft",
      plan: "CASH",
      source_channel: "office",
      subtotal_paisa: 500_000,
      discount_paisa: 0,
      total_paisa: 500_000,
      hold_credit: orderCreditHoldReleased ? null : "credit_limit_exceeded",
      hold_discount: null,
      credit_override_by: orderCreditHoldReleased ? OWNER_USER_ID : null,
      assigned_rep_id: null,
      rep_id: null,
      cancel_reason: null,
      created_at: new Date().toISOString(),
    };
    const acceptHeader = String(reqHeaders?.accept ?? "");
    if (acceptHeader.includes("application/vnd.pgrst.object+json")) {
      return {
        status: 200,
        body: JSON.stringify(orderObj),
        headers: { "Content-Type": "application/vnd.pgrst.object+json" },
      };
    }
    return {
      status: 200,
      body: JSON.stringify([orderObj]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Sales order lines
  if (url.includes("/rest/v1/sales_order_line")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          line_no: 1,
          sku_id: SKUS[0].id,
          qty: 5,
          unit_price_paisa: 100_000,
          line_total_paisa: 500_000,
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Order remaining RPC
  if (url.includes("/rest/v1/rpc/order_remaining")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          line_no: 1,
          sku_id: SKUS[0].id,
          ordered: 5,
          delivered: 0,
          remaining: 5,
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Invoices
  if (url.includes("/rest/v1/invoice")) {
    return {
      status: 200,
      body: JSON.stringify([]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Pending deliveries
  if (url.includes("/rest/v1/rpc/office_pending_deliveries")) {
    return {
      status: 200,
      body: JSON.stringify([]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Salons
  if (url.includes("/rest/v1/salon")) {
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

  // Release credit hold RPC
  if (url.includes("/rest/v1/rpc/office_release_credit_hold")) {
    orderCreditHoldReleased = true;
    return {
      status: 200,
      body: JSON.stringify({
        id: ORDER_ID,
        status: "confirmed",
        hold_credit: null,
        credit_override_by: OWNER_USER_ID,
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Franchise salon groups list RPC
  if (url.includes("/rest/v1/rpc/office_list_salon_groups")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          id: GROUP_ID,
          name: "Toni & Guy Group",
          master_credit_limit_paisa: groupMasterLimitPaisa,
          group_status: "active",
          branch_count: 2,
          total_exposure_paisa: 15_000_000,
          available_headroom_paisa: groupMasterLimitPaisa - 15_000_000,
          created_at: new Date().toISOString(),
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Salon group summary RPC
  if (url.includes("/rest/v1/rpc/office_get_salon_group_summary")) {
    return {
      status: 200,
      body: JSON.stringify({
        group_id: GROUP_ID,
        name: "Toni & Guy Group",
        master_credit_limit_paisa: groupMasterLimitPaisa,
        total_exposure_paisa: 15_000_000,
        available_headroom_paisa: groupMasterLimitPaisa - 15_000_000,
        max_overdue_days: 0,
        group_status: "active",
        is_quarantined: false,
        quarantine_reason: null,
        branches: [
          {
            salon_id: SALON_ID,
            salon_name: "Toni & Guy Clifton",
            area: "Clifton",
            stage: "active_regular",
            plan_eligibility: "WEEKLY",
            individual_credit_limit_paisa: 20_000_000,
            exposure_paisa: 10_000_000,
            oldest_overdue_days: 0,
          },
          {
            salon_id: "22222222-2222-2222-2222-222222222223",
            salon_name: "Toni & Guy DHA Phase 5",
            area: "DHA Phase 5",
            stage: "active_regular",
            plan_eligibility: "WEEKLY",
            individual_credit_limit_paisa: 15_000_000,
            exposure_paisa: 5_000_000,
            oldest_overdue_days: 0,
          },
        ],
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Update salon group credit RPC (Owner updates master credit ceiling)
  if (url.includes("/rest/v1/rpc/owner_set_salon_group_credit")) {
    try {
      const parsed = JSON.parse(postBody || "{}");
      if (parsed.p_master_credit_limit_paisa) {
        groupMasterLimitPaisa = Number(parsed.p_master_credit_limit_paisa);
      }
    } catch {
      // ignore
    }
    return {
      status: 200,
      body: JSON.stringify({ ok: true }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Owner digest RPC (Executive Morning Tea HUD)
  if (url.includes("/rest/v1/rpc/owner_digest")) {
    return {
      status: 200,
      body: JSON.stringify({
        date: new Date().toISOString().slice(0, 10),
        today_cash_collected_paisa: 18_500_000, // Rs 185,000
        yesterday_cash_collected_paisa: 14_000_000,
        receivables_aging: {
          current_paisa: 25_000_000,
          overdue_1_to_7_days_paisa: 10_000_000,
          overdue_8_to_14_days_paisa: 5_000_000,
          overdue_15_to_30_days_paisa: 2_000_000,
          overdue_31_plus_days_paisa: 0,
          total_receivables_paisa: 42_000_000, // Rs 420,000
        },
        critical_stock_skus: [
          {
            sku_id: SKUS[0].id,
            code: SKUS[0].code,
            name: SKUS[0].product.name,
            variant: SKUS[0].variant,
            on_hand: 2,
            reorder_point: 10,
            urgency: "urgent",
          },
        ],
        pending_dispatch_manifests_count: 2,
        open_product_disputes_count: 0,
        unmatched_statement_lines_count: 5,
        reveals_at_cap: [],
        reversals_above_10k: [],
        unpaid_aged_invoices_count: 0,
        open_statement_disputes_count: 0,
        unreconciled_salons_count: 0,
        audit_chain_valid: true,
        freshness_timestamp: new Date().toLocaleTimeString(),
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Operational digest RPC (Manager digest)
  if (url.includes("/rest/v1/rpc/office_operational_digest")) {
    return {
      status: 200,
      body: JSON.stringify({
        date: new Date().toISOString().slice(0, 10),
        pending_dispatch_manifests_count: 2,
        open_product_disputes_count: 0,
        unmatched_statement_lines_count: 5,
        unpaid_aged_invoices_count: 0,
        critical_stock_skus: [
          {
            sku_id: SKUS[0].id,
            code: SKUS[0].code,
            name: SKUS[0].product.name,
            variant: SKUS[0].variant,
            on_hand: 2,
            reorder_point: 10,
            urgency: "urgent",
          },
        ],
        freshness_timestamp: new Date().toLocaleTimeString(),
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Bank reconciliation summaries RPC
  if (url.includes("/rest/v1/rpc/office_reconciliation_summary")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          import_id: RECON_IMPORT_ID,
          bank_account_name: "Meezan Bank - Main Collection",
          statement_period_start: "2026-11-01",
          statement_period_end: "2026-11-30",
          total_lines: 15,
          matched_lines: 10,
          unmatched_lines: 5,
          ignored_lines: 0,
          matched_amount_paisa: 25_000_000,
          unmatched_amount_paisa: 12_500_000,
          created_at: new Date().toISOString(),
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Bank statement lines RPC
  if (url.includes("/rest/v1/rpc/office_list_statement_lines")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          line_id: STATEMENT_LINE_ID,
          import_id: RECON_IMPORT_ID,
          line_number: 1,
          transaction_date: "2026-11-28",
          value_date: "2026-11-28",
          description: "IBFT FROM STAR SALON CLIFTON",
          reference_no: "FT2633211099",
          debit_paisa: 0,
          credit_paisa: 2_500_000,
          balance_paisa: 25_000_000,
          match_status: "unmatched",
          matched_payment_id: null,
          matched_deposit_id: null,
          match_note: null,
          matched_at: null,
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Candidate matching RPC (H-12 Maker != Checker test)
  if (url.includes("/rest/v1/rpc/office_find_reconciliation_candidates")) {
    return {
      status: 200,
      body: JSON.stringify({
        line_id: STATEMENT_LINE_ID,
        statement_amount_paisa: 2_500_000,
        statement_date: "2026-11-28",
        statement_reference: "FT2633211099",
        candidates: [
          {
            candidate_type: "payment",
            candidate_id: CANDIDATE_PAYMENT_ID,
            amount_paisa: 2_500_000,
            transaction_date: "2026-11-28",
            reference: "FT2633211099",
            entity_name: "Star Salon Clifton",
            recorder_name: "Kiran Owner",
            is_maker: true, // Triggers H-12 Maker != Checker block
            match_score: 95,
            score_reason: "Exact amount, reference, and date match",
          },
        ],
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Office audit events RPC
  if (url.includes("/rest/v1/rpc/office_audit_events")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          seq: 142,
          occurred_at: new Date().toISOString(),
          table_name: "sales_order",
          action: "UPDATE",
          row_id: ORDER_ID,
          actor_id: OWNER_USER_ID,
          actor_name: "Kiran Owner",
          actor_role: "owner",
          event_reason: "Approved customer collateral verified",
        },
        {
          seq: 141,
          occurred_at: new Date().toISOString(),
          table_name: "approval_request",
          action: "UPDATE",
          row_id: ADJUSTMENT_ID,
          actor_id: OWNER_USER_ID,
          actor_name: "Kiran Owner",
          actor_role: "owner",
          event_reason: "Approved by business owner after physical stock count.",
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Audit epoch seals list RPC
  if (url.includes("/rest/v1/rpc/office_list_audit_epoch_seals")) {
    return {
      status: 200,
      body: JSON.stringify([
        {
          id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
          epoch_date: "2026-11-29",
          start_seq: 1,
          end_seq: 140,
          event_count: 140,
          merkle_root: "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
          prev_seal_hash: null,
          seal_hash: "5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8",
          sealed_at: new Date().toISOString(),
          sealed_by_email: "owner@kiran.test",
        },
      ]),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Verify audit hash chain RPC
  if (url.includes("/rest/v1/rpc/office_verify_audit_hash_chain")) {
    return {
      status: 200,
      body: JSON.stringify({
        is_valid: true,
        checked_events_count: 142,
        start_seq: 1,
        end_seq: 142,
        broken_seq: null,
      }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Seal daily audit epoch RPC
  if (url.includes("/rest/v1/rpc/seal_daily_audit_epoch")) {
    return {
      status: 200,
      body: JSON.stringify({
        id: "cccccccc-cccc-cccc-cccc-cccccccccccc",
        epoch_date: new Date().toISOString().slice(0, 10),
        start_seq: 141,
        end_seq: 142,
        event_count: 2,
        merkle_root: "4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a",
        prev_seal_hash: "5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8",
        seal_hash: "ef2d127de37b942baad06145e54b0c619a1f22327b2ebbcfbec78f5564afe39d",
        already_sealed: false,
      }),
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

  // Default fallback
  return {
    status: 200,
    body: JSON.stringify([]),
    headers: { "Content-Type": "application/json" },
  };
}

function buildAuthCookie(userId: string, email: string, fullName: string, _role: string): string {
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

const ownerCookieVal = buildAuthCookie(OWNER_USER_ID, "owner@kiran.test", "Kiran Owner", "owner");
const managerCookieVal = buildAuthCookie(MANAGER_USER_ID, "manager@kiran.test", "Kiran Manager", "manager");

const cookieNames = [
  "sb-127-auth-token",
  "sb-127.0.0.1-auth-token",
  "sb-nwxidylbfeciungrqdkm-auth-token",
  "sb-e2e-placeholder-auth-token",
  "sb-localhost-auth-token",
];

async function setSessionUser(context: BrowserContext, role: "owner" | "manager") {
  activeRole = role;
  const cookieVal = role === "owner" ? ownerCookieVal : managerCookieVal;
  for (const name of cookieNames) {
    await context.addCookies([
      { name, value: cookieVal, domain: "127.0.0.1", path: "/" },
      { name, value: cookieVal, domain: "localhost", path: "/" },
    ]);
  }
}

test.beforeAll(async () => {
  // Match the configured Supabase URL so a running local stack on the default port is not disturbed.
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

    mockServer.listen(SUPABASE_PORT, "127.0.0.1", () => {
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

test("office sessions do not register devices in the rep app", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    serviceWorkers: "block",
  });
  try {
    await setSessionUser(context, "manager");
    const deviceRegistrations: Request[] = [];
    const page = await context.newPage();
    page.on("request", (request) => {
      if (request.url().includes("/rest/v1/rpc/register_device")) deviceRegistrations.push(request);
    });

    await page.goto("/app");
    await expect(page.locator('p[role="alert"]')).toHaveText(
      "This is an office login, not a rep's. The rep app does not register a phone for it.",
    );
    await expect(page.getByRole("link", { name: "Open the office portal" })).toHaveAttribute("href", "/office/login");
    expect(deviceRegistrations).toHaveLength(0);
  } finally {
    await context.close();
  }
});

test.describe
  .serial("Kiran DMS Owner & Manager Office E2E Suite", () => {
    test("Complete Owner & Manager workflow verification", async ({ browser }) => {
      test.setTimeout(120_000);

      const context = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        isMobile: false,
        hasTouch: false,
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

      // Start execution trace
      const __dirname = path.dirname(fileURLToPath(import.meta.url));
      const webRoot = path.resolve(__dirname, "..");
      const artifactsDir = path.resolve(webRoot, "artifacts/owner-manager");
      fs.mkdirSync(artifactsDir, { recursive: true });
      const tracePath = path.join(artifactsDir, "trace.zip");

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
        return url.origin === SUPABASE_URL.origin || url.pathname.includes("/rest/v1/") || url.pathname.includes("/auth/v1/");
      };
      await context.route(isSupabaseUrl, handleSupabaseRoute);

      // Initial session: Manager
      await setSessionUser(context, "manager");

      const page = await context.newPage();
      await page.route(isSupabaseUrl, handleSupabaseRoute);

      const saveScreenshot = async (filename: string) => {
        const targetPath = path.join(artifactsDir, filename);
        await page.screenshot({ path: targetPath, fullPage: true });
        expect(fs.existsSync(targetPath)).toBe(true);
        expect(fs.statSync(targetPath).size).toBeGreaterThan(1000);
      };

      // =========================================================================
      // STAGE 1: Manager Stock Operations & RBAC Verification (/office/stock)
      // =========================================================================
      await page.goto("/office/stock");
      await expect(page.getByRole("heading", { name: "Stock", level: 1 })).toBeVisible();

      // Verify Manager RBAC on rep bag value limit: "Change limit" button must be ABSENT
      const changeLimitButton = page.getByRole("button", { name: "Change limit" });
      await expect(changeLimitButton).toHaveCount(0);

      // Manager performs Goods In receipt (batch receipt into warehouse)
      const goodsInWarehouseSelect = page.locator("#goodsin-warehouse");
      await goodsInWarehouseSelect.selectOption(WAREHOUSE_ID);
      const goodsInSkuSelect = page.locator("#goodsin-sku-0");
      await goodsInSkuSelect.selectOption(SKUS[0].id);
      await page.locator("#goodsin-qty-0").fill("50");
      await page.locator("#goodsin-reason").fill("Supplier container shipment batch 101");
      // Goods in is refused until the manager confirms the counted quantities.
      await page.getByRole("button", { name: "Record goods in" }).click();
      await expect(page.getByText("Confirm these are the actual received quantities before recording goods in.")).toBeVisible();
      expect(goodsInUnits).toBe(0);
      await page.getByLabel("I confirm these are the actual received quantities.").check();
      await page.getByRole("button", { name: "Record goods in" }).click();

      // Verify Goods In notice
      await expect(page.getByText("Goods in recorded: the database returned 1 line(s) and 50 units received.")).toBeVisible();
      expect(goodsInUnits).toBe(50);

      // Manager proposes stock issue to rep bag
      const issueWarehouseSelect = page.locator("#issue-warehouse");
      await issueWarehouseSelect.selectOption(WAREHOUSE_ID);
      const issueBagSelect = page.locator("#issue-bag");
      await issueBagSelect.selectOption(REP_BAG_ID);
      const issueSkuSelect = page.locator("#issue-sku-0");
      await issueSkuSelect.selectOption(SKUS[0].id);
      await page.locator("#issue-qty-0").fill("5");
      await page.locator("#issue-note").fill("Morning route stock");
      await page.getByRole("button", { name: "Propose the issue" }).click();

      // Verify stock issue notice
      await expect(page.getByText("Stock issue proposed. Nothing moves until the rep confirms the same count.")).toBeVisible();
      expect(stockIssueProposed).toBe(true);

      // Manager submits opening stock adjustment request (requiring Owner approval)
      const openingWarehouseSelect = page.locator("#opening-warehouse");
      await openingWarehouseSelect.selectOption(WAREHOUSE_ID);
      const openingSkuSelect = page.locator("#opening-sku");
      await openingSkuSelect.selectOption(SKUS[0].id);
      await page.locator("#opening-qty").fill("10");
      await page.locator("#opening-reason").fill("Opening stock count for warehouse audit");

      // As Manager, the button is "Ask for approval"
      const askApprovalButton = page.getByRole("button", { name: "Ask for approval" });
      await expect(askApprovalButton).toBeVisible();
      await askApprovalButton.click();

      // Verify request submitted notice
      await expect(page.getByText("Opening stock requested; the owner approves it on Approvals.")).toBeVisible();

      // =========================================================================
      // STAGE 2: Manager Visits Approvals - Maker-Checker Enforcement (/office/approvals)
      // =========================================================================
      await page.goto("/office/approvals");
      await expect(page.getByRole("heading", { name: "Approvals", level: 1 })).toBeVisible();

      // Verify the pending adjustment is visible
      const approvalItem = page.locator('[data-testid="approval"]').first();
      await expect(approvalItem).toBeVisible();
      await expect(approvalItem).toContainText("+10 units");
      await expect(approvalItem).toContainText("asked by Kiran Manager");

      // Verify MakerNote enforcement: Manager cannot self-approve
      await expect(page.getByText("You asked for this; another office user decides it.")).toBeVisible();

      // Verify Approve and Refuse buttons are STRICTLY NOT visible for the maker
      await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Refuse" })).toHaveCount(0);

      // Verify Withdraw button is available to the maker
      await expect(page.getByRole("button", { name: "Withdraw" })).toBeVisible();

      // =========================================================================
      // STAGE 3: Session Switch to Owner & Dual-Custody Approval Decision
      // =========================================================================
      await setSessionUser(context, "owner");
      await page.goto("/office/approvals");
      await expect(page.getByRole("heading", { name: "Approvals", level: 1 })).toBeVisible();

      // Verify Owner now sees the Approve button (Maker != Checker passed)
      const approveButton = page.getByRole("button", { name: "Approve" });
      await expect(approveButton).toBeVisible();

      // Owner approves the adjustment
      await approveButton.click();
      await page.locator("#confirm-reason").fill("Approved by business owner after physical stock count.");
      await page.getByRole("button", { name: "Approve request" }).click();

      // Verify approval notice
      await expect(page.getByText("Approved the adjustment request. Post it on the Stock page.")).toBeVisible();

      // Capture visual deliverable 2: Maker-Checker approval workflow
      await saveScreenshot("maker-checker-approval-workflow.png");

      // =========================================================================
      // STAGE 4: Owner Posts Adjustment & Updates Rep Bag Limit (/office/stock)
      // =========================================================================
      await page.goto("/office/stock");
      await expect(page.getByRole("heading", { name: "Stock", level: 1 })).toBeVisible();

      // Verify approved adjustment is ready to post
      const postToStockButton = page.getByRole("button", { name: "Post to stock" });
      await expect(postToStockButton).toBeVisible();
      await postToStockButton.click();

      // Verify posted notice
      await expect(page.getByText(`Posted: 10 units of ${SKUS[0].code} at Main Central Warehouse.`)).toBeVisible();

      // Verify Owner RBAC: "Change limit" button IS now visible for Owner on Rep Bag
      const ownerChangeLimitButton = page.getByRole("button", { name: "Change limit" });
      await expect(ownerChangeLimitButton).toBeVisible();
      await ownerChangeLimitButton.click();

      // Owner updates Rep Bag Value Limit (A-08)
      const limitInput = page.getByLabel("New value limit (Rs)");
      await limitInput.fill("75000");
      const reasonInput = page.getByLabel("Why change the limit");
      await reasonInput.fill("Increased sales volume for South territory rep");
      await page.getByRole("button", { name: "Save limit" }).click();

      // Verify bag limit update notice
      await expect(page.getByText("The value limit of South Karachi Bag is now Rs 75,000.")).toBeVisible();

      // Capture visual deliverable 1: Owner bag limits and stock
      await saveScreenshot("owner-bag-limits-and-stock.png");

      // =========================================================================
      // STAGE 5: Order Review, Credit Limits & Franchise Groups (/office/orders, /office/salons/groups)
      // =========================================================================
      // View orders on /office/orders
      await page.goto("/office/orders");
      await expect(page.getByRole("heading", { name: "Orders", level: 1 })).toBeVisible();

      // Open the credit-held order
      await page.goto(`/office/orders/${ORDER_ID}`);
      await expect(page.getByRole("heading", { name: "Order for Star Salon Clifton", level: 1 })).toBeVisible();

      // Verify credit hold is reported
      await expect(page.locator('[data-testid="order-holds"]')).toContainText("credit: credit limit exceeded");

      // Owner releases credit hold
      const releaseHoldButton = page.getByRole("button", { name: "Release credit hold" });
      await expect(releaseHoldButton).toBeVisible();
      await releaseHoldButton.click();
      await page.locator("#confirm-reason").fill("Approved customer collateral verified");
      await page.getByRole("button", { name: "Release the credit hold" }).click();

      // Verify credit hold release notice
      await expect(page.getByText("Credit hold released; the order is confirmed.")).toBeVisible();

      // Navigate to Franchise Groups (/office/salons/groups)
      await page.goto("/office/salons/groups");
      await expect(page.getByRole("heading", { name: "Franchise Groups & Master Credit Limits", level: 1 })).toBeVisible();

      // Verify group row rendering
      const groupRow = page.locator("tr", { hasText: "Toni & Guy Group" });
      await expect(groupRow).toBeVisible();
      await expect(groupRow).toContainText("Rs 500,000");

      // Inspect sister branches in group drawer
      await groupRow.getByRole("button", { name: "Inspect Branches" }).click();
      await expect(page.getByRole("heading", { name: "Toni & Guy Group", level: 2 })).toBeVisible();
      await expect(page.getByText("Sister Branches in this Group (2)")).toBeVisible();
      await expect(page.getByText("Toni & Guy Clifton")).toBeVisible();
      await expect(page.getByText("Toni & Guy DHA Phase 5")).toBeVisible();

      // As Owner, update Master Credit Ceiling
      const updateLimitInput = page.getByPlaceholder("New Master Limit (Rs)");
      await updateLimitInput.fill("600000");
      await page.getByRole("button", { name: "Update Master Limit" }).click();

      // Verify updated limit notice
      await expect(page.getByText('Master credit limit for "Toni & Guy Group" updated to Rs 600,000.')).toBeVisible();

      // Capture visual deliverable 3: Franchise credit and orders
      await saveScreenshot("franchise-credit-and-orders.png");

      // =========================================================================
      // STAGE 6: Executive Digest HUD, Reconciliation H-12 Check & Merkle Audit
      // =========================================================================
      // 1. Executive Morning Tea Digest HUD (/office/digest)
      await page.goto("/office/digest");
      await expect(
        page.getByRole("heading", { name: "Morning Tea Executive Digest (صبح کی چائے ایگزیکٹو ڈائجسٹ)", level: 1 }),
      ).toBeVisible();

      await expect(
        page.getByText(
          "Confidential Owner Briefing · Live Cash Velocity, Receivables Aging, Inventory Scarcity, and Risk Watch.",
        ),
      ).toBeVisible();

      // Verify KPI Cards
      await expect(page.getByText("Rs 185,000")).toBeVisible(); // Today collections
      await expect(page.getByText("Rs 420,000")).toBeVisible(); // Total receivables owed
      await expect(page.getByText("PENDING COURIER MANIFESTS")).toBeVisible();

      // 2. Bank Statement Reconciliation & H-12 Maker-Checker check (/office/reconciliation)
      await page.goto("/office/reconciliation");
      await expect(page.getByRole("heading", { name: "Bank Reconciliation (بینک کھاتہ موازنہ)", level: 1 })).toBeVisible();

      // Find Match for unmatched line
      const findMatchButton = page.getByRole("button", { name: "Find Match" });
      await expect(findMatchButton).toBeVisible();
      await findMatchButton.click();

      // Verify H-12 Maker != Checker candidate block banner
      await expect(
        page.getByText(
          "Maker ≠ Checker (H-12): You recorded this transaction. Reconciling it requires another authorized user or owner.",
        ),
      ).toBeVisible();

      // Verify Match Blocked button is disabled
      const matchBlockedButton = page.getByRole("button", { name: "Match Blocked" });
      await expect(matchBlockedButton).toBeVisible();
      await expect(matchBlockedButton).toBeDisabled();

      // 3. Visual Merkle Audit Explorer (/office/audit)
      await page.goto("/office/audit");
      await expect(page.getByRole("heading", { name: "Audit & Merkle Ledger Explorer", level: 1 })).toBeVisible();

      // Run cryptographic verification
      const verifyChainButton = page.getByRole("button", { name: "Verify Cryptographic Integrity" });
      await expect(verifyChainButton).toBeVisible();
      await verifyChainButton.click();

      // Verify cryptographic audit ledger verified intact notice
      await expect(
        page.getByText("Cryptographic audit ledger verified intact! Checked 142 events from #1 to #142."),
      ).toBeVisible();

      // Seal Daily Epoch
      const sealEpochButton = page.getByRole("button", { name: "Seal Today's Audit Epoch" });
      await expect(sealEpochButton).toBeVisible();
      await sealEpochButton.click();

      // Verify epoch sealed notice
      await expect(page.getByText("Epoch sealed successfully")).toBeVisible();

      // Capture visual deliverable 4: Executive digest and Merkle audit
      await saveScreenshot("executive-digest-and-merkle-audit.png");

      // Stop Playwright tracing and save trace.zip
      const testResultsDir = path.resolve(webRoot, "test-results");
      fs.mkdirSync(testResultsDir, { recursive: true });
      const traceInResults = path.join(testResultsDir, "trace-owner-manager.zip");

      if (manualTracing) {
        await context.tracing.stop({ path: tracePath });
      } else {
        try {
          await context.tracing.stopChunk({ path: traceInResults });
          await context.tracing.startChunk();
        } catch {
          // If stopChunk fails, use existing trace
        }
      }

      if (!fs.existsSync(tracePath) && fs.existsSync(traceInResults)) {
        fs.copyFileSync(traceInResults, tracePath);
      }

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