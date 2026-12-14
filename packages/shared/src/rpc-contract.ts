import type {
  AccountantExportType,
  AcknowledgeDigestResult,
  AuditChainVerificationResult,
  AuditEpochSealRow,
  AuditEventRow,
  BankDepositRow,
  BankReconciliationSummary,
  BankStatementLineRow,
  BulkCatalogueImportResult,
  BulkCatalogueRow,
  CommissionStatementRow,
  CreateDispatchManifestResult,
  CreditNoteRow,
  CreditSuggestionRow,
  DemandOutcome,
  DemandReason,
  DemandSignalRow,
  DemandSource,
  DigestReviewRow,
  DispatchCourierCode,
  DispatchManifestDetail,
  DispatchManifestRow,
  DispatchNudgesResult,
  DispatchRemindersResult,
  FollowUpRow,
  Gate2EvaluationResult,
  GateSignoffRow,
  InventoryOrderChannel,
  InventorySalesReportRow,
  LiveRepVisitRow,
  LostDemandReport,
  NotificationQueueRow,
  OffboardReadiness,
  OnboardingProgressData,
  OpenInstallmentRow,
  OutboundMessageRow,
  OverdueEscalationBoardData,
  OwnerSignoffGate2Result,
  OwnerStockoutNotification,
  PaymentReceiptMessageResult,
  PipelineFunnelData,
  ProductDisputeLineReason,
  ProductDisputeResolutionResult,
  ProductDisputeRow,
  ProductDisputeSubmissionResult,
  ReadyDispatchOrderRow,
  ReceivableWriteoffRow,
  ReconciliationCandidateResult,
  RepCatalogueAvailabilityItem,
  RepScorecardData,
  RepVisitFollowupRow,
  RestockSuggestionRow,
  ReturnLineRow,
  ReturnRecordRow,
  SafetyStockHealthRow,
  SalonFollowUpRow,
  SalonGroupRow,
  SalonGroupSummary,
  SalonOrderStep,
  SalonOrderSubmissionResult,
  SalonStatementDetail,
  SalonStatementRow,
  SealDailyAuditEpochResult,
  Session,
  StockExpiryAlert,
  StorefrontProduct,
  TokenApprovalResult,
  UserCnicResult,
} from "./types";

export type RpcSpec<Args extends Record<string, unknown>, Result> = {
  args: Args;
  result: Result;
};

export interface AppRpcMap {
  my_session: RpcSpec<Record<string, never>, Session | null>;
  rep_check_in: RpcSpec<
    { p_counted?: Array<{ sku_id: string; qty: number }>; p_lat?: number | null; p_lng?: number | null; p_at_client?: string },
    unknown
  >;
  rep_check_out: RpcSpec<{ p_at_client?: string }, unknown>;
  log_visit: RpcSpec<
    {
      p_client_id: string;
      p_salon_id: string;
      p_outcome: string;
      p_lat: number;
      p_lng: number;
      p_arrived_at_client: string;
      p_notes?: string | null;
      p_mock_location?: boolean;
      /** Who the rep spoke to, at most 120 characters (minimal scope M5). Part of the replay comparison. */
      p_contact_person?: string | null;
    },
    unknown
  >;
  add_salon_note: RpcSpec<{ p_client_id: string; p_salon_id: string; p_body: string; p_created_at_client: string }, unknown>;
  record_demand: RpcSpec<
    {
      p_client_id: string;
      p_sku_id?: string | null;
      p_product_group_id?: string | null;
      p_qty: number;
      p_reason: string;
      p_salon_id: string;
      p_captured_at_client: string;
    },
    unknown
  >;
  rep_create_card: RpcSpec<
    {
      p_client_id: string;
      p_salon_id: string;
      p_body: string;
      p_visit_id?: string | null;
      p_lines?: Array<{ sku_id: string; qty: number }> | null;
    },
    unknown
  >;
  rep_create_order: RpcSpec<
    {
      p_client_id: string;
      p_salon_id: string;
      p_lines: Array<{ sku_id: string; qty: number; unit_price_paisa?: number }>;
      p_visit_id?: string | null;
      p_notes?: string | null;
    },
    { order_id: string; order_number: string; total_paisa: number }
  >;
  office_close_order: RpcSpec<{ p_client_id: string; p_order_id: string; p_reason: string }, { id: string; status: string }>;
  office_record_bank_deposit: RpcSpec<
    {
      p_client_id: string;
      p_amount_paisa: number;
      p_bank_name: string;
      p_reference: string;
      p_deposited_on: string;
      p_note?: string | null;
    },
    { id: string; amount_paisa: number; bank_name: string; reference: string }
  >;
  office_bank_deposits: RpcSpec<Record<string, never>, BankDepositRow[]>;
  office_salon_open_installments: RpcSpec<{ p_salon_id: string }, OpenInstallmentRow[]>;
  owner_writeoff_receivable: RpcSpec<
    { p_client_id: string; p_installment_id: string; p_amount_paisa: number; p_reason: string },
    { id: string; number: string; amount_paisa: number }
  >;
  office_writeoffs: RpcSpec<Record<string, never>, ReceivableWriteoffRow[]>;
  office_bulk_import_catalogue: RpcSpec<
    { p_client_id: string; p_rows: BulkCatalogueRow[]; p_reason: string },
    BulkCatalogueImportResult
  >;
  office_audit_events: RpcSpec<{ p_limit?: number; p_table?: string | null; p_before_seq?: number | null }, AuditEventRow[]>;
  owner_offboard_readiness: RpcSpec<{ p_user_id: string }, OffboardReadiness>;
  owner_complete_offboard: RpcSpec<{ p_user_id: string; p_reason: string }, unknown>;
  office_receive_stock: RpcSpec<
    {
      p_client_id: string;
      p_location_id: string;
      p_lines: Array<{ sku_id: string; qty: number }>;
      p_source_alias: string;
      p_received_on: string;
      p_operational_note?: "quantity_verified" | "packaging_checked" | "storage_checked" | null;
    },
    { replay: boolean; conflict?: boolean; lines?: number; units?: number; client_id?: string }
  >;
  office_restock_suggestions: RpcSpec<{ p_cover_days?: number; p_history_days?: number }, RestockSuggestionRow[]>;
  office_record_stock_lot: RpcSpec<
    {
      p_client_id: string;
      p_sku_id: string;
      p_location_id: string;
      p_lot_code: string;
      p_qty: number;
      p_expires_on: string;
      p_note?: string | null;
    },
    { id: string; lot_code: string; expires_on: string }
  >;
  office_stock_expiry_alerts: RpcSpec<{ p_within_days?: number }, StockExpiryAlert[]>;

  // Visit follow-ups
  set_follow_up: RpcSpec<{ p_client_id: string; p_salon_id: string; p_due_on: string; p_note?: string | null }, SalonFollowUpRow>;
  reschedule_follow_up: RpcSpec<{ p_client_id: string; p_follow_up_id: string; p_due_on: string }, SalonFollowUpRow>;
  close_follow_up: RpcSpec<{ p_client_id: string; p_follow_up_id: string }, SalonFollowUpRow>;
  my_follow_ups: RpcSpec<Record<string, never>, FollowUpRow[]>;
  office_follow_ups: RpcSpec<{ p_on?: string | null }, FollowUpRow[]>;

  // Scorecards, Commission, Onboarding & Reports (P2-07)
  office_rep_scorecard: RpcSpec<{ p_rep_id: string; p_period?: string }, RepScorecardData>;
  office_generate_commission_statements: RpcSpec<
    { p_month: string; p_new_salon_bonus_paisa?: number },
    { period_month: string; generated_statements_count: number }
  >;
  office_get_commission_statements: RpcSpec<{ p_month?: string | null }, CommissionStatementRow[]>;
  rep_my_commission_statements: RpcSpec<Record<string, never>, CommissionStatementRow[]>;
  record_rep_onboarding_milestone: RpcSpec<
    { p_rep_id: string; p_milestone_code: string; p_evidence?: string | null },
    { id: string; rep_id: string; milestone_code: string; completed_at: string; evidence_summary: string | null }
  >;
  office_rep_onboarding_progress: RpcSpec<{ p_rep_id: string }, OnboardingProgressData>;
  rep_my_onboarding_status: RpcSpec<Record<string, never>, OnboardingProgressData>;
  office_live_rep_visits_today: RpcSpec<Record<string, never>, LiveRepVisitRow[]>;
  office_pipeline_funnel: RpcSpec<Record<string, never>, PipelineFunnelData>;
  office_accountant_export_pack: RpcSpec<
    { p_export_type: AccountantExportType; p_from?: string | null; p_to?: string | null },
    Array<Record<string, unknown>>
  >;

  // Monthly Statements & Reconciliation (P2-06)
  office_generate_salon_statements: RpcSpec<
    { p_month: string; p_salon_ids?: string[] | null },
    { period_month: string; generated_statements_count: number }
  >;
  office_get_salon_statements: RpcSpec<{ p_month?: string | null; p_salon_id?: string | null }, SalonStatementRow[]>;
  salon_get_statements: RpcSpec<Record<string, never>, SalonStatementRow[]>;
  salon_get_statement_detail: RpcSpec<{ p_statement_id: string }, SalonStatementDetail>;
  salon_dispute_statement: RpcSpec<{ p_client_id: string; p_statement_id: string; p_reason: string }, SalonStatementRow>;
  office_resolve_statement_dispute: RpcSpec<
    { p_client_id: string; p_statement_id: string; p_resolution_notes: string; p_mark_reconciled?: boolean },
    SalonStatementRow
  >;
  salon_balance_check: RpcSpec<
    { p_salon_id?: string | null },
    Array<{ salon_id: string; is_balanced: boolean; variance_paisa: number }>
  >;
  office_reconcile_all_statements: RpcSpec<{ p_as_of_date?: string | null }, { reconciled_count: number }>;
  office_run_anomaly_detectors: RpcSpec<
    { p_date?: string },
    Array<{ code: string; severity: string; message: string; count: number }>
  >;
  owner_digest: RpcSpec<{ p_on?: string }, Record<string, unknown>>;
  office_operational_digest: RpcSpec<{ p_on?: string }, Record<string, unknown>>;

  // Bank Reconciliation & Credit Rules (P2-03)
  office_import_bank_statement: RpcSpec<
    {
      p_client_id: string;
      p_bank_name: string;
      p_lines: Array<{ entry_date: string; description: string; reference?: string | null; amount_paisa: number }>;
    },
    { batch_id: string; inserted_lines_count: number; total_amount_paisa: number }
  >;
  office_match_statement_line: RpcSpec<{ p_statement_line_id: string; p_deposit_id: string }, { matched: boolean }>;
  office_unmatch_statement_line: RpcSpec<{ p_statement_line_id: string }, { unmatched: boolean }>;
  office_ignore_statement_line: RpcSpec<{ p_statement_line_id: string; p_reason?: string | null }, { ignored: boolean }>;
  office_list_statement_lines: RpcSpec<{ p_batch_id?: string | null; p_status?: string | null }, BankStatementLineRow[]>;
  office_reconciliation_summary: RpcSpec<Record<string, never>, BankReconciliationSummary>;
  office_find_reconciliation_candidates: RpcSpec<{ p_line_id: string }, ReconciliationCandidateResult>;
  office_overdue_escalation_board: RpcSpec<Record<string, never>, OverdueEscalationBoardData>;
  evaluate_overdue_escalations: RpcSpec<Record<string, never>, { processed_salons: number; updated_holds: number }>;
  evaluate_salon_credit_rule: RpcSpec<{ p_salon_id: string }, CreditSuggestionRow>;
  recalculate_all_credit_rules: RpcSpec<Record<string, never>, { evaluated_count: number; updated_suggestions: number }>;
  office_credit_suggestions: RpcSpec<Record<string, never>, CreditSuggestionRow[]>;

  // Returns, Quarantine & Direct Credit Notes (P2-04)
  office_record_return: RpcSpec<
    {
      p_client_id: string;
      p_salon_id: string;
      p_warehouse_id: string;
      p_reason: string;
      p_lines: Array<{ sku_id: string; qty: number; condition: string; lot_code?: string | null }>;
    },
    { return_id: string; return_no: string; lines_count: number }
  >;
  office_inspect_quarantine_return: RpcSpec<
    {
      p_client_id: string;
      p_return_id: string;
      p_inspection_notes: string;
      p_dispositions: Array<{ line_id: string; disposition: string }>;
    },
    { return_id: string; status: string }
  >;
  office_issue_direct_credit_note: RpcSpec<
    { p_client_id: string; p_salon_id: string; p_amount_paisa: number; p_reason: string; p_return_id?: string | null },
    CreditNoteRow
  >;
  office_list_returns: RpcSpec<{ p_status?: string | null }, ReturnRecordRow[]>;
  office_list_return_lines: RpcSpec<{ p_return_id: string }, ReturnLineRow[]>;
  office_list_credit_notes: RpcSpec<{ p_salon_id?: string | null }, CreditNoteRow[]>;
  credit_note_document: RpcSpec<{ p_credit_note_id: string }, Record<string, unknown>>;

  // Safe Stock & Restock Suggestions (P2-05)
  office_set_sku_safety_policy: RpcSpec<
    { p_sku_id: string; p_safety_stock: number; p_lead_time_days: number },
    { sku_id: string; safety_stock: number; lead_time_days: number }
  >;
  office_compute_safety_stock_and_reorder: RpcSpec<{ p_sku_id?: string | null }, { computed_count: number }>;
  office_stock_health: RpcSpec<{ p_history_days?: number }, SafetyStockHealthRow[]>;
  rep_catalogue_availability: RpcSpec<Record<string, never>, RepCatalogueAvailabilityItem[]>;

  // Salon Order Review & Tokenized Approval Flow (Stage 1 to 4)
  salon_submit_order_request: RpcSpec<
    { p_client_id: string; p_lines: Array<{ sku_id: string; qty: number }>; p_note?: string | null },
    SalonOrderSubmissionResult
  >;
  owner_approve_order_via_token: RpcSpec<
    { p_client_id: string; p_raw_token: string; p_plan?: string; p_rep_id?: string | null },
    TokenApprovalResult
  >;
  salon_order_lifecycle_steps: RpcSpec<{ p_order_id: string }, SalonOrderStep[]>;
  get_pending_notifications: RpcSpec<{ p_batch_size?: number }, NotificationQueueRow[]>;
  mark_notification_sent: RpcSpec<{ p_notification_id: string; p_error?: string | null }, void>;
  enqueue_due_rep_followups: RpcSpec<Record<string, never>, number>;

  // Product Dispute & Rep Visit Follow-up
  salon_submit_product_dispute: RpcSpec<
    {
      p_client_id: string;
      p_invoice_id: string;
      p_lines: Array<{
        sku_id: string;
        qty: number;
        reason?: ProductDisputeLineReason;
        notes?: string | null;
      }>;
      p_photo_urls: string[];
      p_reason: string;
    },
    ProductDisputeSubmissionResult
  >;
  office_resolve_product_dispute: RpcSpec<
    {
      p_client_id: string;
      p_dispute_id: string;
      p_action: "approve_credit" | "reject" | "investigate";
      p_resolution_note: string;
      p_credit_amount_paisa?: number | null;
    },
    ProductDisputeResolutionResult
  >;
  salon_list_product_disputes: RpcSpec<Record<string, never>, ProductDisputeRow[]>;
  office_list_product_disputes: RpcSpec<{ p_status?: string | null }, ProductDisputeRow[]>;
  rep_schedule_visit_followup: RpcSpec<
    {
      p_client_id: string;
      p_visit_id?: string | null;
      p_salon_id: string;
      p_due_at: string;
      p_notes?: string | null;
    },
    RepVisitFollowupRow
  >;
  rep_list_scheduled_followups: RpcSpec<{ p_status?: string | null }, RepVisitFollowupRow[]>;
  rep_complete_followup: RpcSpec<
    {
      p_client_id: string;
      p_followup_id: string;
      p_outcome_notes?: string | null;
    },
    RepVisitFollowupRow
  >;

  // Lost Demand & Shortfall Engine (DEM-01 to DEM-03)
  record_order_shortfall: RpcSpec<
    {
      p_client_id: string;
      p_order_id: string;
      p_sku_id: string;
      p_requested_qty: number;
      p_fulfilled_qty: number;
      p_reason?: DemandReason;
      p_outcome?: DemandOutcome;
      p_captured_at_client?: string | null;
    },
    unknown
  >;
  record_delivery_shortfall: RpcSpec<
    {
      p_client_id: string;
      p_delivery_id: string;
      p_sku_id: string;
      p_ordered_qty: number;
      p_delivered_qty: number;
      p_reason?: DemandReason;
      p_outcome?: DemandOutcome;
      p_captured_at_client?: string | null;
    },
    unknown
  >;
  record_bag_load_shortfall: RpcSpec<
    {
      p_client_id: string;
      p_stock_issue_id: string;
      p_sku_id: string;
      p_needed_qty: number;
      p_issued_qty: number;
      p_reason?: DemandReason;
    },
    unknown
  >;
  office_lost_demand_report: RpcSpec<
    {
      p_from?: string | null;
      p_to?: string | null;
      p_product_group_id?: string | null;
      p_territory_id?: string | null;
    },
    LostDemandReport
  >;
  office_list_demand_signals: RpcSpec<
    {
      p_limit?: number;
      p_offset?: number;
      p_reason?: DemandReason | null;
      p_source?: DemandSource | null;
      p_sku_id?: string | null;
      p_salon_id?: string | null;
    },
    DemandSignalRow[]
  >;
  check_stock_request: RpcSpec<
    {
      p_client_id: string;
      p_sku_id: string;
      p_qty: number;
      p_channel: InventoryOrderChannel;
      p_salon_id?: string | null;
    },
    { available: boolean; message?: string }
  >;
  owner_unread_stockout_count: RpcSpec<Record<string, never>, number>;
  owner_stockout_notifications: RpcSpec<{ p_limit?: number }, OwnerStockoutNotification[]>;
  owner_mark_stockout_read: RpcSpec<{ p_notification_id: string }, boolean>;
  office_inventory_sales_report: RpcSpec<
    {
      p_from: string;
      p_to: string;
      p_channel?: InventoryOrderChannel | null;
      p_rep_id?: string | null;
    },
    InventorySalesReportRow[]
  >;
  office_ready_dispatch_orders: RpcSpec<Record<string, never>, ReadyDispatchOrderRow[]>;
  office_create_dispatch_manifest: RpcSpec<
    {
      p_courier_code: DispatchCourierCode;
      p_order_ids: string[];
      p_driver_name?: string | null;
      p_driver_phone?: string | null;
      p_driver_cnic_last4?: string | null;
      p_box_counts?: number[] | null;
      p_weights_grams?: number[] | null;
      p_consignment_id?: string | null;
    },
    CreateDispatchManifestResult
  >;
  office_seal_dispatch_manifest: RpcSpec<
    { p_manifest_id: string },
    { id: string; manifest_number: string; status: string; sealed_at: string }
  >;
  office_handover_dispatch_manifest: RpcSpec<
    {
      p_manifest_id: string;
      p_consignment_id?: string | null;
      p_driver_name?: string | null;
      p_driver_phone?: string | null;
      p_driver_cnic_last4?: string | null;
      p_client_id?: string | null;
    },
    { id: string; manifest_number: string; status: string; handed_over_at: string }
  >;
  office_list_dispatch_manifests: RpcSpec<{ p_limit?: number }, DispatchManifestRow[]>;
  office_get_dispatch_manifest: RpcSpec<{ p_manifest_id: string }, DispatchManifestDetail | null>;

  // Slice 3.2: Audit Epoch Seals & Cryptographic Chain Verification
  seal_daily_audit_epoch: RpcSpec<{ p_date?: string }, SealDailyAuditEpochResult>;
  office_list_audit_epoch_seals: RpcSpec<Record<string, never>, AuditEpochSealRow[]>;
  office_verify_audit_hash_chain: RpcSpec<
    { p_start_seq?: number | null; p_end_seq?: number | null },
    AuditChainVerificationResult
  >;

  // Slice 3.3: Multi-Branch Franchise Master Credit Limits
  owner_create_salon_group: RpcSpec<
    { p_name: string; p_master_credit_limit_paisa?: number },
    { id: string; name: string; master_credit_limit_paisa: number; group_status: string; created_at: string }
  >;
  owner_set_salon_group_credit: RpcSpec<
    { p_group_id: string; p_master_credit_limit_paisa: number },
    { id: string; name: string; master_credit_limit_paisa: number; group_status: string; updated_at: string }
  >;
  office_assign_salon_group: RpcSpec<
    { p_salon_id: string; p_group_id?: string | null },
    { salon_id: string; salon_name: string; salon_group_id: string | null }
  >;
  office_get_salon_group_summary: RpcSpec<{ p_group_id: string }, SalonGroupSummary>;
  office_list_salon_groups: RpcSpec<Record<string, never>, SalonGroupRow[]>;
  // WhatsApp Receipts, Reminders & Message Log (P2-08, MSG-01, MSG-02, MSG-04, VLT-07)
  owner_set_user_cnic: RpcSpec<{ p_user_id: string; p_cnic: string }, UserCnicResult>;
  owner_get_user_cnic: RpcSpec<{ p_user_id: string }, UserCnicResult>;
  office_queue_outbound_message: RpcSpec<
    {
      p_salon_id: string | null;
      p_recipient_phone: string;
      p_channel: string;
      p_message_type: string;
      p_rendered_text: string;
      p_template_code?: string | null;
      p_payload?: Record<string, unknown>;
    },
    OutboundMessageRow
  >;
  office_generate_payment_receipt_message: RpcSpec<
    { p_payment_id: string; p_channel?: string; p_auto_queue?: boolean },
    PaymentReceiptMessageResult
  >;
  office_dispatch_installment_reminders: RpcSpec<{ p_days_ahead?: number; p_limit?: number }, DispatchRemindersResult>;
  office_dispatch_reorder_nudges: RpcSpec<{ p_limit?: number }, DispatchNudgesResult>;
  office_get_salon_message_history: RpcSpec<{ p_salon_id: string; p_limit?: number }, OutboundMessageRow[]>;
  office_list_recent_messages: RpcSpec<
    { p_limit?: number; p_channel?: string | null; p_status?: string | null; p_message_type?: string | null },
    OutboundMessageRow[]
  >;
  salon_my_message_history: RpcSpec<{ p_limit?: number }, OutboundMessageRow[]>;
  salon_set_whatsapp_opt_in: RpcSpec<{ p_opt_in: boolean }, { salon_id: string; whatsapp_opt_in: boolean }>;

  // Gate 2 Growth Engine Metrics Validation & Telemetry (P2-01..P2-10, FLD-01..FLD-05, CTL-10, CTL-14, Gate 2)
  owner_acknowledge_digest: RpcSpec<
    { p_review_date: string; p_findings_count: number; p_summary?: Record<string, unknown> },
    AcknowledgeDigestResult
  >;
  office_evaluate_gate2_metrics: RpcSpec<{ p_as_of_date?: string }, Gate2EvaluationResult>;
  owner_signoff_gate2: RpcSpec<{ p_notes: string }, OwnerSignoffGate2Result>;
  office_get_digest_review_history: RpcSpec<{ p_limit?: number }, DigestReviewRow[]>;
  office_get_gate_signoffs: RpcSpec<{ p_gate_code?: string }, GateSignoffRow[]>;

  // App-schema read/utility RPCs called directly by the surfaces (not through the
  // legacy wrappers): the contract previously omitted these, so typed callers saw
  // them as untyped.
  salon_me: RpcSpec<Record<string, never>, unknown>;
  register_device: RpcSpec<{ p_fingerprint: string; p_platform?: string | null; p_label?: string | null }, unknown>;
  office_overview_counts: RpcSpec<Record<string, never>, unknown>;
  office_overview_rows: RpcSpec<{ p_scope?: string }, unknown>;
  office_pending_approvals: RpcSpec<{ p_limit?: number }, unknown>;
  office_pending_stock: RpcSpec<{ p_limit?: number }, unknown>;
  office_cash_cap_reps: RpcSpec<{ p_limit?: number }, unknown>;
  office_signature_image: RpcSpec<{ p_order_id: string }, unknown>;
  owner_due_reminders: RpcSpec<{ p_limit?: number }, unknown>;
  owner_record_due_reminders: RpcSpec<{ p_limit?: number }, unknown>;
  invoice_document: RpcSpec<{ p_order_id: string; p_kind?: string }, unknown>;
  salon_invoice_document: RpcSpec<{ p_invoice_id: string; p_kind?: string }, unknown>;
}

export type { FollowUpRow, SalonFollowUpRow } from "./types";

export interface StorefrontRpcMap {
  catalogue: RpcSpec<Record<string, never>, StorefrontProduct[]>;
  product: RpcSpec<{ p_slug: string }, StorefrontProduct | null>;
}