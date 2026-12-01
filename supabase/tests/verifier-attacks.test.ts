/**
 * Independent verifier attacks (ACTIVITY §7) on P1-01 / P0-06 / P0-08.
 * Written by the verifier, not the builder. Every test states the SECURE expectation:
 * a failing test here is a defect, not a broken test. Do not loosen these to make them pass.
 */
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  errorOf, fx, run, sqlstate, type Who,
  MANAGER, MANAGER_AAL1, OWNER, OWNER_AAL1, REP_A, REP_A_WRONG_DEVICE, REP_B, SUSPENDED,
} from "./helpers/db";

const APP_ROLES: Array<[string, Who]> = [
  ["anon", "anon"], ["service_role", "service_role"], ["repA", REP_A], ["repB", REP_B],
  ["repA_wrong_device", REP_A_WRONG_DEVICE], ["manager", MANAGER], ["managerAal1", MANAGER_AAL1],
  ["owner", OWNER], ["ownerAal1", OWNER_AAL1], ["suspended", SUSPENDED],
];

const verify = async () => (await run("postgres", "select * from control.verify_audit_chain()")).rows[0];

describe("§7.5 approvals: self-approval and tampering", () => {
  const request = async (who: Who, kind: string, checker = "manager") => {
    const { rows } = await run(who,
      `select (app.request_approval($1, $2::public.approval_kind, 'order', null, '{}', 'verifier probe', $3::public.app_role)).*`,
      [randomUUID(), kind, checker], { commit: true });
    return rows[0];
  };

  it("rep B cannot read rep A's approval requests (matrix test is vacuous without rows)", async () => {
    const a = await request(REP_A, "discount");
    const { rows } = await run(REP_B, "select id from control.approval_request where id = $1", [a.id]);
    expect(rows).toEqual([]);
    const own = await run(REP_A, "select id from control.approval_request where id = $1", [a.id]);
    expect(own.rows.length).toBe(1);
  });

  it("replaying someone else's client_id is refused and does not return their row", async () => {
    const cid = randomUUID();
    await run(REP_A, "select app.request_approval($1, 'discount', 'order', null, '{}', 'mine')", [cid], { commit: true });
    expect(await sqlstate(REP_B, "select app.request_approval($1, 'discount', 'order', null, '{}', 'steal')", [cid])).toBe("23505");
    expect(await sqlstate(MANAGER, "select app.request_approval($1, 'discount', 'order', null, '{}', 'steal')", [cid])).toBe("23505");
  });

  it("nobody approves their own request (manager, owner) and AAL1 cannot decide", async () => {
    const m = await request(MANAGER, "adjustment");
    expect(await errorOf(MANAGER, "select app.decide_approval($1, true, 'self ok')", [m.id])).toMatch(/maker cannot approve/);
    expect(await errorOf(MANAGER, "select app.decide_approval($1, false, 'self reject')", [m.id])).toMatch(/maker cannot approve/);
    const r = await request(REP_A, "discount");
    expect(await errorOf(MANAGER_AAL1, "select app.decide_approval($1, true, 'aal1 try')", [r.id])).toMatch(/AAL2/);
    expect(await errorOf(OWNER_AAL1, "select app.decide_approval($1, true, 'aal1 try')", [r.id])).toMatch(/AAL2/);
    expect(await errorOf(REP_A, "select app.decide_approval($1, true, 'rep self')", [r.id])).toMatch(/owner or manager only/);
  });

  it("a write-off may be decided by a manager or the owner; requesting with checker 'rep' is lifted to manager", async () => {
    const w = await request(OWNER, "write_off", "manager");
    expect(w.checker_role_required).toBe("manager");
    const decided = await run(MANAGER, "select (app.decide_approval($1, true, 'mgr approves')).status as status", [w.id], { commit: true });
    expect(decided.rows[0].status).toBe("approved");
    const x = await request(REP_A, "discount", "rep");
    expect(x.checker_role_required).toBe("manager");
  });

  it("checker_role_required cannot be lowered, and a decided row cannot be re-decided, even by postgres", async () => {
    const o = await request(MANAGER, "adjustment", "owner");
    expect(await errorOf("postgres",
      "update control.approval_request set checker_role_required = 'manager' where id = $1", [o.id])).toMatch(/immutable/);
    expect(await errorOf("postgres",
      "update control.approval_request set maker_id = $2 where id = $1", [o.id, fx.repA.id])).toMatch(/immutable/);
    await run(OWNER, "select app.decide_approval($1, false, 'owner rejects')", [o.id], { commit: true });
    expect(await errorOf("postgres",
      "update control.approval_request set status = 'approved', decision_reason = 'flip' where id = $1", [o.id])).toMatch(/already decided/);
    expect(await errorOf(OWNER, "select app.decide_approval($1, true, 'flip')", [o.id])).toMatch(/already decided/);
  });

  it("a decided request cannot be cancelled by its maker; nobody else can cancel", async () => {
    const r = await request(REP_A, "discount");
    expect(await errorOf(REP_B, "select app.cancel_approval($1, 'not mine')", [r.id])).toMatch(/only the maker/);
    expect(await errorOf(MANAGER, "select app.cancel_approval($1, 'not mine')", [r.id])).toMatch(/only the maker/);
    await run(MANAGER, "select app.decide_approval($1, true, 'approved')", [r.id], { commit: true });
    expect(await errorOf(REP_A, "select app.cancel_approval($1, 'undo')", [r.id])).toMatch(/already decided/);
  });

  it("no app role (incl. service_role) can write approval_request directly", async () => {
    for (const [, who] of APP_ROLES) {
      expect(await sqlstate(who, `insert into control.approval_request (client_id, kind, subject_type, maker_id, checker_role_required, reason)
        values (gen_random_uuid(), 'discount', 'order', '${fx.repA.id}', 'manager', 'direct')`)).toBe("42501");
    }
  });

  it("created_at is server time; a caller cannot backdate a request (§7.6)", async () => {
    const r = await request(REP_A, "discount");
    const { rows } = await run("postgres", "select abs(extract(epoch from (now() - created_at))) < 120 fresh from control.approval_request where id = $1", [r.id]);
    expect(rows[0].fresh).toBe(true);
  });
});

describe("§7.6 replay of an offline mutation", () => {
  it("replaying request_approval and decide_approval yields one effect each", async () => {
    const cid = randomUUID();
    const sql = "select (app.request_approval($1, 'payment_reversal', 'payment', null, '{}', 'replay')).id";
    const a = (await run(REP_A, sql, [cid], { commit: true })).rows[0].id;
    const b = (await run(REP_A, sql, [cid], { commit: true })).rows[0].id;
    expect(a).toBe(b);
    const before = Number((await verify()).checked);
    await run(MANAGER, "select app.decide_approval($1, true, 'ok replay')", [a], { commit: true });
    await run(MANAGER, "select app.decide_approval($1, true, 'ok replay')", [a], { commit: true });
    const after = Number((await verify()).checked);
    expect(after - before).toBe(1); // one UPDATE audited, the replay wrote nothing
    expect(await errorOf(MANAGER, "select app.decide_approval($1, false, 'opposite')", [a])).toMatch(/already decided/);
  });
});

describe("device binding (SEC-03, doc 04 invariant 7)", () => {
  it("an office user cannot approve their own device", async () => {
    const fp = `dev-${randomUUID()}`;
    const d = await run(MANAGER, "select (app.register_device($1)).id", [fp], { commit: true });
    expect(await errorOf(MANAGER, "select app.approve_device($1, 'self')", [d.rows[0].id])).toMatch(/your own device/);
    const fo = `dev-${randomUUID()}`;
    const o = await run(OWNER, "select (app.register_device($1)).id", [fo], { commit: true });
    expect(await errorOf(OWNER, "select app.approve_device($1, 'self')", [o.rows[0].id])).toMatch(/your own device/);
  });

  it("a rep cannot approve or revoke another rep's device; a suspended rep cannot register", async () => {
    const { rows } = await run("postgres", "select id from public.device where user_id = $1 and status = 'approved'", [fx.repB.id]);
    expect(await errorOf(REP_A, "select app.revoke_device($1, 'grief')", [rows[0].id])).toMatch(/device owner or the office/);
    expect(await errorOf(REP_A, "select app.approve_device($1, 'x')", [rows[0].id])).toMatch(/owner or manager only/);
    expect(await errorOf(SUSPENDED, "select app.register_device($1)", [`dev-${randomUUID()}`])).toMatch(/no active user profile/);
  });

  it("DEFECT CHECK: a rep on an unapproved device must not be able to read the approved device fingerprint", async () => {
    // The fingerprint (x-kiran-device, a localStorage UUID) is the only proof of device.
    const { rows } = await run(REP_A_WRONG_DEVICE,
      "select device_fingerprint from public.device where status = 'approved'");
    expect(rows.map((r) => r.device_fingerprint)).not.toContain(fx.repA.device);
  });

  it("DEFECT CHECK: reading the fingerprint and replaying it as the header must not pass the device gate", async () => {
    // Step 1: from the unapproved phone, read the approved fingerprint through RLS.
    const leaked = (await run(REP_A_WRONG_DEVICE,
      "select device_fingerprint from public.device where status = 'approved' limit 1")).rows[0]?.device_fingerprint ?? null;
    // Step 2: same session, header set to the leaked value: the gate should still refuse.
    const err = await errorOf({ as: "repA", device: leaked },
      "select app.request_approval(gen_random_uuid(), 'discount', 'order', null, '{}', 'from stolen session')");
    // err === null means the stolen-session write SUCCEEDED from the unapproved phone.
    expect(err ?? "SUCCEEDED: request_approval accepted with the leaked fingerprint").toMatch(/device is not approved/);
    expect(leaked).toBeNull();
  });

  it("DEFECT CHECK: rep sessions from an unapproved device are rejected for reads too (doc 04 inv. 7)", async () => {
    const n = async (sql: string) => (await run(REP_A_WRONG_DEVICE, sql)).rows[0].n as number;
    expect({
      user_profile: await n("select count(*)::int n from public.user_profile"),
      device: await n("select count(*)::int n from public.device"),
      app_config: await n("select count(*)::int n from public.app_config"),
    }).toEqual({ user_profile: 0, device: 0, app_config: 0 });
  });
});

describe("§7.2 vault: no path for a rep or an un-granted manager", () => {
  it("supplier_vault is unreachable for every app role; vault_api exposes only the three vault RPCs", async () => {
    for (const [, who] of APP_ROLES) {
      expect(await sqlstate(who, "select count(*) from supplier_vault.anything")).toBe("42501");
    }
    const { rows } = await run("postgres",
      "select p.proname f from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'vault_api' order by 1");
    // P1-05 first slice replaced the "no functions yet" placeholder with the pinned surface, so a
    // function added to vault_api without a review fails here.
    expect(rows.map((r) => r.f)).toEqual(["supplier_grant_set", "supplier_list", "supplier_upsert"]);
    for (const who of ["anon", "service_role"] as const) {
      expect(await sqlstate(who, "select * from vault_api.supplier_list('verifier')")).toBe("42501");
    }
  });

  it("has_vault_grant is false for reps, AAL1 office, suspended, and a manager right after revoke", async () => {
    for (const who of [REP_A, REP_A_WRONG_DEVICE, MANAGER_AAL1, OWNER_AAL1, SUSPENDED]) {
      expect((await run(who, "select app.has_vault_grant() g")).rows[0].g).toBe(false);
    }
    const r = await run("postgres", `
      select set_config('request.jwt.claims', '${JSON.stringify({ sub: fx.owner.id, role: "authenticated", aal: "aal2" })}', true);
      set local role authenticated;
      select app.owner_set_vault_grant('${fx.manager.id}', false, 'verifier revoke');
      select set_config('request.jwt.claims', '${JSON.stringify({ sub: fx.manager.id, role: "authenticated", aal: "aal2" })}', true);
      select app.has_vault_grant() g;`) as unknown as Array<{ rows: Array<{ g: boolean }> }>;
    expect(r[r.length - 1].rows[0].g).toBe(false);
  });

  it("a manager cannot grant themselves the vault or escalate role", async () => {
    expect(await errorOf(MANAGER, "select app.owner_set_vault_grant($1, true, 'self grant')", [fx.manager.id])).toMatch(/owner only/);
    expect(await errorOf(MANAGER, "select app.owner_set_role($1, 'owner', 'self promote')", [fx.manager.id])).toMatch(/owner only/);
    expect(await errorOf(OWNER_AAL1, "select app.owner_set_role($1, 'owner', 'aal1 promote')", [fx.manager.id])).toMatch(/AAL2/);
    expect(await errorOf(OWNER_AAL1, "select app.owner_set_vault_grant($1, false, 'aal1')", [fx.manager.id])).toMatch(/AAL2/);
    expect(await errorOf(MANAGER, "select app.owner_set_status($1, 'active', 'unsuspend')", [fx.suspendedRep.id])).toMatch(/owner only/);
  });
});

describe("§7.3 append-only and direct writes as every app role", () => {
  const TABLES: Array<[string, string]> = [
    ["public.user_profile", "full_name"], ["public.device", "label"], ["public.app_config", "note"],
    ["control.approval_request", "reason"], ["control.audit_event", "purpose"],
    ["control.audit_chain_head", "last_hash"], ["control.doc_counter", "last_no"],
  ];
  it("INSERT/UPDATE/DELETE/TRUNCATE refused for every app role on every table", async () => {
    for (const [, who] of APP_ROLES) {
      for (const [t, col] of TABLES) {
        expect(await sqlstate(who, `update ${t} set ${col} = ${col}`)).toBe("42501");
        expect(await sqlstate(who, `delete from ${t}`)).toBe("42501");
        expect(await sqlstate(who, `truncate ${t}`)).toBe("42501");
      }
    }
  });

  it("service_role cannot forge an audit row or move the chain head", async () => {
    expect(await sqlstate("service_role", `insert into control.audit_event (seq, occurred_at, action, table_name, prev_hash, hash)
      values (999999, now(), 'INSERT', 'x', repeat('0', 64), repeat('1', 64))`)).toBe("42501");
    expect(await sqlstate("service_role", "update control.audit_chain_head set last_seq = 0")).toBe("42501");
  });
});

describe("internal functions are not callable by app roles", () => {
  const CALLS = [
    "select app.next_doc_number('INV')",
    "select app.bootstrap_owner(gen_random_uuid(), 'x x')",
    "select app.set_purpose('forged')",
    "select app.assert_owner()",
    "select app.assert_office()",
    "select app.assert_actor_ready()",
    "select app.raise_denied('x')",
    "select app.fiscal_year(current_date)",
    "select * from control.verify_audit_chain()",
    "select control.audit_canonical(1, now(), null, null, null, 'INSERT', 't', null, null, null, null, null, null)",
    // Migration 20261105130100 (slice 4, P1-21, D-32): the one finalising path, internal.
    "select app.finalise_delivery(gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), null, 'x y', 1, 1, false, null, null, gen_random_uuid(), 'rep')",
    // Migration 20261105130100 (D-32): the rep's direct delivery has no grant left (its body refuses too).
    "select app.rep_deliver(gen_random_uuid(), gen_random_uuid(), 'x y', 1, 1)",
    // Migration 20261105140000 (slice 5, P1-22, D-38): the commission helpers are internal.
    "select app.commission_rate_for(gen_random_uuid(), gen_random_uuid())",
    "select app.commission_statement(gen_random_uuid(), current_date, current_date)",
    "select app.commission_earned_paisa(gen_random_uuid(), null, null)",
    "select app.commission_paid_paisa(gen_random_uuid(), null, null)",
    "select app.assert_commission_range(current_date, current_date)",
    // Migration 20261201000000: build_order is internal, only called by vetted RPCs.
    "select app.build_order(gen_random_uuid(), gen_random_uuid(), 'CASH'::public.plan_code, 'warehouse'::public.delivery_mode, '[]'::jsonb, 'salon_portal'::public.order_channel)",
  ];
  it.each(CALLS)("%s → 42501 for every app role", async (sql) => {
    for (const [, who] of APP_ROLES) expect(await sqlstate(who, sql)).toBe("42501");
  });

  it("app.build_order refuses direct execution with 42501 for all application roles (owner, manager, rep, salon, anon)", async () => {
    const buildOrderSql = "select app.build_order(gen_random_uuid(), gen_random_uuid(), 'CASH'::public.plan_code, 'warehouse'::public.delivery_mode, '[]'::jsonb, 'salon_portal'::public.order_channel)";
    for (const [, who] of APP_ROLES) {
      expect(await sqlstate(who, buildOrderSql)).toBe("42501");
    }
    const salonSub = randomUUID();
    const salonCode = await (async () => {
      try {
        await run("postgres", `
          select set_config('request.jwt.claims', '${JSON.stringify({ sub: salonSub, role: "authenticated", aal: "aal1" })}', true);
          set local role authenticated;
          ${buildOrderSql};
        `);
        return null;
      } catch (e: unknown) {
        return (e as { code?: string }).code ?? "unknown";
      }
    })();
    expect(salonCode).toBe("42501");
  });

  it("every function in app/control/vault_api/storefront pins search_path (definer or not)", async () => {
    const { rows } = await run("postgres", `
      select n.nspname || '.' || p.proname f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('app', 'control', 'vault_api', 'storefront')
        and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`);
    expect(rows).toEqual([]);
  });

  it("the only functions authenticated may execute are the documented RLS helpers + RPCs", async () => {
    const { rows } = await run("postgres", `
      select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('app', 'control', 'vault_api', 'public')
        and has_function_privilege('authenticated', p.oid, 'execute') order by 1`);
    expect(rows.map((r) => r.proname)).toEqual([
      "add_salon_note", "approve_device", "auto_generate_daily_route", "calculate_salon_cycle_estimate", "cancel_approval", "cancel_order", "close_follow_up", "create_order", "create_salon", "credit_note_document",
      "decide_approval", "delivery_ack_text", "due_list", "duplicate_phones", "evaluate_overdue_escalations", "evaluate_salon_credit_rule", "evaluate_salon_group_credit", "get_pending_notifications", "has_vault_grant", "invitation_preview", "invoice_document",
      "is_aal2", "is_office", "is_owner", "is_rep", "karachi_today", "log_visit", "low_stock", "mark_notification_sent", "may_read_product_images", "my_areas", "my_bag", "my_bag_id", "my_cards", "my_cash_position", "my_collections", "my_commission", "my_day", "my_follow_ups", "my_handovers", "my_issue_skus",
      "my_month_orders", "my_orders", "my_pending_issues", "my_route", "my_salon", "my_salons", "my_session", "my_signature_status", "my_submissions", "my_territory_ids",
      "my_territory_order", "my_territory_orders", "office_accountant_export_pack", "office_add_investment", "office_adjustment_checker", "office_approve_delivery", "office_assign_salon_group", "office_assign_salon_rep",
      "office_assign_territory", "office_attach_signature", "office_audit_events", "office_bank_deposits", "office_bulk_import_catalogue", "office_cancel_stock_issue", "office_cash_cap_reps", "office_cash_position", "office_catalogue",
      "office_close_order", "office_commission", "office_commission_reps", "office_compute_safety_stock_and_reorder", "office_count_handover", "office_create_dispatch_manifest", "office_create_investor", "office_create_location", "office_create_order",
      "office_credit_suggestions", "office_decide_profit", "office_decide_salon", "office_decide_signup", "office_deliver", "office_delivery_signature", "office_dismiss_card", "office_end_territory", "office_evaluate_order_credit", "office_find_reconciliation_candidates", "office_follow_ups",
      "office_force_close_rep_day", "office_generate_commission_statements", "office_generate_salon_statements", "office_get_commission_statements", "office_get_dispatch_manifest", "office_get_salon_group_summary", "office_get_salon_statements", "office_handover_dispatch_manifest", "office_handovers", "office_ignore_statement_line", "office_import_bank_statement", "office_inactive_rep_cash", "office_inspect_quarantine_return", "office_investor_investments", "office_investor_month", "office_investor_statement", "office_investors",
      "office_invitations", "office_invite", "office_invoice_preview", "office_invoices", "office_issue_direct_credit_note", "office_issue_order_invoice", "office_list_audit_epoch_seals", "office_list_credit_notes", "office_list_demand_signals", "office_list_dispatch_manifests", "office_list_product_disputes", "office_list_return_lines", "office_list_returns", "office_list_salon_groups", "office_list_statement_lines", "office_live_rep_visits_today", "office_lost_demand_report", "office_match_statement_line", "office_open_cards", "office_operational_digest", "office_order_signature", "office_order_steps", "office_order_timeline",
      "office_orders", "office_overdue_escalation_board", "office_override_stage", "office_overview_counts", "office_overview_rows", "office_pending_approvals", "office_pending_deliveries",
      "office_pending_salons", "office_pending_signups", "office_pending_stock", "office_pipeline_funnel", "office_post_adjustment", "office_propose_stock_issue", "office_raise_limit", "office_ready_dispatch_orders", "office_receipts",
      "office_receivables_ageing", "office_receive_stock", "office_reconcile_all_statements", "office_reconciliation_summary", "office_record_bank_deposit", "office_record_cash", "office_record_commission_payment", "office_record_payment", "office_record_payout", "office_record_return", "office_record_stock_lot", "office_refused_approvals",
      "office_reject_delivery", "office_release_credit_hold", "office_reminder_log", "office_rep_cash_position", "office_rep_detail", "office_rep_month", "office_rep_onboarding_progress", "office_rep_scorecard", "office_resolve_pending", "office_resolve_product_dispute", "office_resolve_statement_dispute",
      "office_restock_suggestions", "office_reverse_commission_payment", "office_reverse_investor_entry", "office_reverse_payment", "office_revoke_invitation", "office_run_anomaly_detectors", "office_salon_open_installments", "office_salon_payments",
      "office_salon_prices", "office_salon_timeline", "office_save_invoice_draft", "office_seal_dispatch_manifest", "office_set_area_route_days", "office_set_blocked", "office_set_commission_rate", "office_set_last_purchase",
      "office_set_member_status", "office_set_primary_contact", "office_set_reorder_point", "office_set_route", "office_set_salon_price", "office_set_sku_price", "office_set_sku_safety_policy",
      "office_set_storefront_published",
      "office_signature_image", "office_stock_expiry_alerts", "office_stock_health", "office_storefront_sheet", "office_unmatch_statement_line", "office_update_investor", "office_upsert_area", "office_upsert_product", "office_upsert_product_group", "office_upsert_sku",
      "office_upsert_storefront_category", "office_upsert_storefront_product",
      "office_upsert_territory", "office_verify_audit_hash_chain", "office_withdraw_handover", "office_writeoffs", "order_payment_state", "order_remaining", "owner_adjust_stock", "owner_approve_order_via_token", "owner_complete_offboard", "owner_create_salon_group", "owner_create_user", "owner_digest", "owner_due_reminders", "owner_offboard_readiness", "owner_record_due_reminders", "owner_set_bag_limit", "owner_set_config",
      "owner_set_credit", "owner_set_role", "owner_set_salon_group_credit", "owner_set_sku_price", "owner_set_status", "owner_set_vault_grant", "owner_settle_handover", "owner_writeoff_receivable", "preview_daily_route", "recalculate_all_credit_rules", "recalculate_cycle_estimates", "receipt_document",
      "recheck_order", "record_bag_load_shortfall", "record_count", "record_delivery_shortfall", "record_demand", "record_order_shortfall", "record_rep_onboarding_milestone", "redeem_invitation", "register_device", "rep_add_stop", "rep_attach_signature", "rep_cancel_card", "rep_catalogue_availability",
      "rep_check_in", "rep_check_out", "rep_complete_followup", "rep_confirm_stock_issue", "rep_create_card", "rep_create_order", "rep_device_ok", "rep_edit_card", "rep_list_scheduled_followups", "rep_my_commission_statements", "rep_my_onboarding_status", "rep_park_salon", "rep_record_payment",
      "rep_reorder_route", "rep_respond_handover", "rep_schedule_visit_followup", "rep_submit_delivery", "request_approval", "request_device_id", "reschedule_follow_up", "reveal_phone", "revoke_device", "salon_apply", "salon_balance", "salon_balance_check",
      "salon_cancel_request", "salon_catalogue", "salon_credit_status", "salon_dispute_statement", "salon_edit_request", "salon_get_statement_detail", "salon_get_statements", "salon_installments", "salon_invoice_document", "salon_list_product_disputes", "salon_login_status",
      "salon_me", "salon_my_account", "salon_my_invoices", "salon_my_orders", "salon_my_requests", "salon_notes", "salon_order_lifecycle_steps", "salon_order_steps", "salon_stages", "salon_submit_order_request", "salon_submit_product_dispute", "salon_submit_request", "salon_visits",
      "seal_daily_audit_epoch", "self_ok", "set_follow_up", "stock_on_hand", "storefront_image_published", "supplier_grant_set", "supplier_list", "supplier_upsert", "update_salon", "user_role",
      "warehouse_availability",
      // supplier_list, supplier_upsert and supplier_grant_set: migration 20261121150000 (P1-05 first
      // slice). The first two require the vault grant and AAL2 (app.has_vault_grant); the third is
      // owner-only (app.assert_owner), because a vault grant is governance (H-15). Their tables live in
      // supplier_vault, which no application role may reach (doc 07 section 5.1).
      // office_upsert_storefront_category, office_upsert_storefront_product, office_set_storefront_published and
      // office_storefront_sheet (owner or manager at AAL2, app.assert_office); storefront_image_published (a yes or no
      // the storage delete policy asks, about a picture a public page already names): migration 20261111010000 (P1-33).
      // The two public catalogue reads (storefront.catalogue(), storefront.product(text), D-52: fixed public columns,
      // also the only functions anon may execute) moved from app to the storefront schema in 20261122010000 (B-62),
      // so they are no longer app functions and not in this list. Their helpers storefront_seen,
      // storefront_record, storefront_hash, storefront_duplicate and storefront_shade_available stay revoked.
      // office_audit_events (owner only), office_bank_deposits / office_record_bank_deposit (PAY-c, CTL-04),
      // office_bulk_import_catalogue (H-08), office_close_order (B-45), office_salon_open_installments,
      // office_writeoffs / owner_writeoff_receivable (M10, owner or manager, AAL2),
      // owner_offboard_readiness / owner_complete_offboard, owner_due_reminders / owner_record_due_reminders:
      // migration 20261122020000. office_record_stock_lot and office_stock_expiry_alerts are the Phase 2/3
      // stock-lot pair of the same migration; the reviewer rejected that section under H-22, and its removal is
      // MJ's decision before merge (docs/log/2026-11-23-gemini-port.md).
      // office_invoice_preview, office_save_invoice_draft, office_delivery_signature, office_signature_image (logs each
      // opening), office_attach_signature and office_order_signature (the office's acknowledgement for a delivery it
      // makes itself; owner or manager at AAL2); rep_attach_signature, my_signature_status,
      // delivery_ack_text (a rep on an approved phone); salon_my_invoices, salon_invoice_document (a salon member, own
      // invoices only): migration 20261105220000 (P1-31, D-49); MJ standing approval L-0144. Their helpers
      // delivery_ack_statement, submission_lines_hash, delivery_lines_hash, invoice_document_live and invoice_payments_overlay have no grant.
      // my_session, self_ok: added by migration 0004 (L-0026). Inventory RPCs and the my_bag_id RLS
      // helper: migration 0008 (P1-04); list change approved by MJ (L-0130, H-23). Territory and salon
      // RPCs and the my_territory_ids RLS helper: migration 0009 (P1-02a); MJ approval L-0144.
      // Rep day and visit RPCs: migration 0010 (P1-02 part b); MJ standing approval L-0144.
      // Due-list and route RPCs: migration 0011 (P1-16); MJ standing approval L-0144.
      // Credit and order RPCs: migration 0012 (P1-06 part a); MJ standing approval L-0144.
      // Delivery RPCs: migration 0013 (P1-06 part b); MJ standing approval L-0144.
      // Invoice document read: migration 0014 (P1-06 part c); MJ standing approval L-0144.
      // Money-in and receipt/cash reads: migration 0021 (P1-07 part a); test and permission boundary recorded in ACTIVITY C-033/B-37.
      // Receivables ageing read: migration 0022 (P1-07, PAY-07); MJ standing approval L-0144.
      // Handover count, answer and reads: migration 0023 (P1-07, PAY-05, CTL-03); MJ standing approval L-0144.
      // Office cash collection: migration 0024 (P1-07, PAY-02; MJ resolved B-37, L-0362); standing approval L-0144.
      // One salon for the rep edit form: migration 0016 (slice 3, C-014); MJ standing approval L-0144.
      // Invitations, member status, salon decisions and assignment, salon_me: migration 20261105100000
      // (slice 1, P1-18; D-39, decision file 2026-11-05-mj-reps-salons-orders); MJ standing approval L-0144.
      // office_catalogue, office_set_sku_price, office_set_salon_price, office_salon_prices and the
      // may_read_product_images storage-policy helper: migration 20261105110000 (slice 2, P1-19; D-37,
      // D-39); MJ standing approval L-0144.
      // Investor ledger (investors, investments, profit decisions, payouts, reversals, reads): migration
      // 20261105120000 (slice 3, P1-20; D-40, decision file 2026-11-05-mj-reps-salons-orders); MJ standing approval L-0144.
      // office_create_order: migration 0025 (D-30 PR A); MJ standing approval L-0144.
      // order cards: migration 0025 (D-30 PR A); MJ standing approval L-0144.
      // rep_edit_card, rep_cancel_card and the salon portal (salon_submit_request, salon_edit_request,
      // salon_cancel_request, salon_catalogue, salon_my_requests, salon_my_orders, salon_my_account):
      // migration 20261105150000 (slice 6, P1-23; D-34, D-41); MJ standing approval L-0144.
      // my_territory_orders, office_orders: migration 0025 (D-30 PR A); MJ standing approval L-0144.
      // office_salon_timeline, office_order_timeline (owner or manager at AAL2; allow-listed audit fields,
      // the raw log stays owner-only): migration 20261105160000 (slice 7, P1-24; doc 06 section 2,
      // H-15); MJ standing approval L-0144. Its helpers timeline_actor and timeline_label have no grant.
      // my_submissions, rep_submit_delivery: migration 20261105130100 (slice 4, P1-21, D-32 PR B); MJ standing approval L-0144.
      // office_approve_delivery, office_pending_deliveries: migration 20261105130100 (D-32 PR B); MJ standing approval L-0144.
      // office_pending_stock, office_reject_delivery, office_resolve_pending: migration 20261105130100 (D-32 PR B); MJ standing approval L-0144.
      // my_commission, office_commission, office_commission_reps, office_record_commission_payment,
      // office_reverse_commission_payment, office_set_commission_rate: migration 20261105140000 (slice 5,
      // P1-22, D-38); MJ standing approval L-0144.
      // office_overview_counts, office_overview_rows, office_investor_month, office_rep_month (owner or manager
      // at AAL2) and my_month_orders (a rep, own orders only): read-only, migration 20261105180000 (slice 9,
      // P1-26; doc 16, D-38, D-40); MJ standing approval L-0144. Their helpers karachi_month, overview_month,
      // order_placed_by and rep_month_orders have no grant.
      // office_pending_approvals (owner or manager at AAL2; allow-listed fields of pending discount and adjustment
      // requests, never the raw payload): migration 20261105170000 (slice 8, P1-25); MJ standing approval L-0144.
      // owner_adjust_stock (owner only, D-45), office_adjustment_checker (owner or manager, a read for audit H2), office_refused_approvals (owner or manager, the second reader's refused requests), office_reverse_payment and office_salon_payments (owner or manager,
      // D-48), office_cash_cap_reps (owner or manager, D-47), owner_settle_handover (owner only, D-46) and
      // office_withdraw_handover (owner or manager): migration 20261105230000 (P1-30, decision file
      // 2026-11-05-mj-audit-decisions); MJ standing approval L-0144. Their helpers rep_session_ok,
      // adjustment_needs_owner, owner_post_adjustment and order_undelivered_paisa have no grant.
      // office_inactive_rep_cash (owner or manager at AAL2; suspended or offboarded reps who still hold cash; a
      // read, nothing moves): migration 20261106020000 (audit M7, plan C2); MJ standing approval L-0144.
      // my_territory_order, my_collections (a rep, own scope, at most 50 rows) and salon_login_status (a salon
      // login with an emailed-code session, its own account status only): migration 20261105230000 part 2
      // (P1-30, audit REP-03, REP-09, AUTH-09); MJ standing approval L-0144.
      // office_rep_detail, office_invoices, office_receipts (owner or manager at AAL2; allow-listed fields, masked
      // phone, no GPS, fingerprint, cost or vault data): read-only, migration 20261105190000 (slice 10, P1-28); MJ standing approval L-0144.
      // rep_deliver: removed by migration 20261105130100 (D-32 PR B: a rep's delivery is a submission the office approves).
      // office_order_steps, salon_order_steps and office_reminder_log (P1-38, D-60, migration 20261111020000):
      // the office reads at AAL2; a salon member reads only its own order and gets no actor name. Helpers
      // order_step_registry, order_steps_projected, reminder_config_int, reminder_enabled, reminder_body and
      // assert_service_role have no grant.
      // Visit contact person and follow-ups (minimal scope M5, plan 2026-11-27 section 4): log_visit gains
      // p_contact_person; set_follow_up, reschedule_follow_up and close_follow_up (a rep on the approved
      // phone, an open day and a salon it holds, or the office at AAL2); my_follow_ups (a rep, salons it
      // holds, at most 50 rows) and office_follow_ups (owner or manager at AAL2): migration 20261127110000.
      // Their helpers assert_follow_up_actor and follow_up_replayed have no grant.
    ]);
    const sr = await run("postgres", `
      select n.nspname || '.' || p.proname f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('app', 'control', 'vault_api') and has_function_privilege('service_role', p.oid, 'execute')
      order by 1`);
    // The reminder job is the only service-role execute (H-18). Both functions still refuse a JWT that is not
    // service_role. The reminder log itself has no grant.
    expect(sr.rows.map((r) => r.f)).toEqual([
      "app.approval_reminders_due",
      "app.office_find_reconciliation_candidates",
      "app.record_approval_reminders",
    ]);
  });
});

describe("spoofing and suspended users", () => {
  it("aal claimed in a header does not count; only the JWT claim does", async () => {
    const r = await run("postgres", `
      select set_config('request.jwt.claims', '${JSON.stringify({ sub: fx.owner.id, role: "authenticated", aal: "aal1" })}', true),
             set_config('request.headers', '${JSON.stringify({ aal: "aal2", "x-aal": "aal2" })}', true);
      set local role authenticated;
      select app.is_owner() o;`) as unknown as Array<{ rows: Array<{ o: boolean }> }>;
    expect(r[r.length - 1].rows[0].o).toBe(false);
  });

  it("a suspended user cannot act through any RPC", async () => {
    for (const sql of [
      "select app.request_approval(gen_random_uuid(), 'discount', 'order', null, '{}', 'try')",
      "select app.register_device('dev-suspended-0000000001')",
      `select app.revoke_device((select id from public.device where user_id = '${fx.suspendedRep.id}' limit 1), 'x y z')`,
    ]) expect(await errorOf(SUSPENDED, sql)).toMatch(/no active user profile/);
  });

  it("governance config values are invisible to reps and AAL1 office users", async () => {
    for (const who of [REP_A, REP_B, MANAGER_AAL1, OWNER_AAL1]) {
      const { rows } = await run(who, "select key from public.app_config where key like 'approval.%' or key like 'credit.%' or key like 'cash.%' or key in ('collections.escalation_days', 'pipeline.timers')");
      expect(rows).toEqual([]);
    }
  });
});

describe("audit chain after the attacks", () => {
  it("still verifies end to end", async () => {
    const v = await verify();
    expect(v.ok).toBe(true);
  });

  it("an appended row forged by postgres with a wrong hash is detected", async () => {
    const r = await run("postgres", `
      insert into control.audit_event (seq, occurred_at, action, table_name, prev_hash, hash)
      select last_seq + 1, now(), 'INSERT', 'public.forged', last_hash, repeat('a', 64) from control.audit_chain_head;
      update control.audit_chain_head set last_seq = last_seq + 1, last_hash = repeat('a', 64);
      select ok from control.verify_audit_chain();`) as unknown as Array<{ rows: Array<{ ok: boolean }> }>;
    expect(r[r.length - 1].rows[0].ok).toBe(false);
  });
});
