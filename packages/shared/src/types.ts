export type Role = "owner" | "manager" | "rep";

export type UserStatus = "active" | "suspended" | "offboarded";

export type DeviceStatus = "pending" | "approved" | "revoked" | null;

export type Session = {
  full_name: string;
  role: Role;
  status: UserStatus;
  device_status: DeviceStatus;
};

export type SalonApprovalStatus = "pending" | "approved" | "rejected";

export type SalonStage =
  | "prospect"
  | "visited"
  | "trial"
  | "active_new"
  | "active_regular"
  | "at_risk"
  | "dormant"
  | "parked"
  | "blocked";

export type OrderStatus = "draft" | "confirmed" | "partially_delivered" | "delivered" | "closed" | "cancelled";

export type CardStatus = "open" | "converted" | "dismissed" | "cancelled";

export type BulkCatalogueRow = {
  group_name: string;
  default_cycle_days: number;
  brand_label: string;
  product_name: string;
  description: string | null;
  sku_code: string;
  variant: string;
  unit: string;
  size_value: number | null;
  units_per_carton: number | null;
  barcode: string | null;
  list_price_paisa: number | null;
};

export type StockReceiptRow = {
  sku_code: string;
  sku_id?: string;
  qty: number;
  lot_code?: string | null;
  expires_on?: string | null;
};

export type BulkCatalogueImportResult = {
  batch_id: string;
  row_count: number;
  groups_upserted: number;
  products_upserted: number;
  skus_upserted: number;
  prices_updated: number;
};

export type BankDepositRow = {
  deposit_id: string;
  amount_paisa: number;
  bank_name: string;
  reference: string;
  deposited_on: string;
  note: string | null;
  recorded_by_name: string;
  created_at: string;
};

export type OpenInstallmentRow = {
  installment_id: string;
  invoice_id: string;
  invoice_number: string;
  seq: number;
  of_count: number;
  due_on: string;
  amount_due_paisa: number;
  paid_paisa: number;
  remaining_paisa: number;
  status: string;
};

export type ReceivableWriteoffRow = {
  writeoff_id: string;
  number: string;
  salon_id: string;
  salon_name: string | null;
  invoice_number: string;
  installment_seq: number;
  amount_paisa: number;
  reason: string;
  approved_by_name: string | null;
  created_at: string;
};

export type AuditEventRow = {
  seq: number;
  occurred_at: string;
  table_name: string;
  action: string;
  row_id: string | null;
  actor_id: string | null;
  actor_name: string | null;
  actor_role: string | null;
  event_reason: string | null;
};

export type OffboardReadiness = {
  user_id: string;
  full_name: string;
  role: Role;
  status: UserStatus;
  rep_cash_paisa: number;
  rep_bag_units: number;
  pending_handovers: number;
  active_territories: number;
  approved_devices: number;
  open_rep_days: number;
  warnings: string[];
  can_offboard_cleanly: boolean;
};

export type StockExpiryAlert = {
  lot_id: string;
  sku_id: string;
  sku_code: string;
  product_name: string;
  variant: string;
  location_name: string;
  lot_code: string;
  qty: number;
  expires_on: string;
  days_remaining: number;
};

export type RestockSuggestionRow = {
  sku_id: string;
  code: string;
  on_hand: number;
  weekly_avg: number;
  open_demand: number;
  reorder_point: number;
  suggested_qty: number;
  reasoning: string;
};

export type StorefrontSku = {
  sku_id: string;
  code: string;
  variant: string;
  unit: string;
  size_value: number | null;
  list_price_paisa: number | null;
  in_stock: boolean;
};

export type StorefrontProduct = {
  product_id: string;
  slug: string;
  title: string;
  summary: string | null;
  body: string | null;
  brand_label: string;
  category_slug: string;
  category_title: string;
  image_path: string | null;
  skus: StorefrontSku[];
};

export type SalonCatalogueItem = {
  product_id: string;
  brand_label: string;
  product_name: string;
  description: string | null;
  image_path: string | null;
  group_name: string;
  sku_id: string;
  code: string;
  variant: string;
  unit: string;
  size_value: number | null;
  price_paisa: number;
  own_price: boolean;
  in_stock: boolean;
};

export type RepCatalogueAvailabilityItem = {
  sku_id: string;
  code: string;
  variant: string;
  unit: string;
  size_value: number | null;
  brand_label: string;
  product_name: string;
  group_name: string;
  line_name: string | null;
  is_kit: boolean;
  treatment_step: number | null;
  list_price_paisa: number;
  in_stock: boolean;
};

export type RepScorecardData = {
  rep_id: string;
  rep_name: string;
  period: string;
  start_date: string;
  end_date: string;
  visits_count: number;
  unique_salons_visited: number;
  orders_count: number;
  booked_paisa: number;
  delivered_orders_count: number;
  delivered_paisa: number;
  strike_rate_pct: number;
  collections_count: number;
  collected_paisa: number;
  new_salons_activated: number;
};

export type CommissionStatementRow = {
  id: string;
  statement_no: string;
  rep_id?: string;
  rep_name?: string;
  period_month: string;
  invoiced_sales_paisa: number;
  base_commission_paisa: number;
  new_salons_activated: number;
  new_salon_bonus_paisa: number;
  total_earned_paisa: number;
  commission_paid_paisa: number;
  net_payable_paisa: number;
  generated_at: string;
};

export type OnboardingMilestoneItem = {
  code: string;
  title: string;
  completed: boolean;
  completed_at: string | null;
  completed_by: string | null;
  evidence: string | null;
};

export type OnboardingProgressData = {
  rep_id: string;
  total_milestones: number;
  completed_milestones: number;
  progress_pct: number;
  milestones: OnboardingMilestoneItem[];
};

export type LiveRepVisitRow = {
  visit_id: string;
  rep_id: string;
  rep_name: string;
  salon_id: string;
  salon_name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  arrived_at: string;
  outcome: string;
  notes: string | null;
  has_order: boolean;
  order_total_paisa: number;
  has_payment: boolean;
  payment_amount_paisa: number;
};

export type FunnelStageItem = {
  stage: string;
  label: string;
  count: number;
};

export type PipelineFunnelData = {
  total_salons: number;
  stages: FunnelStageItem[];
  conversion_rate_pct: number;
};

export type AccountantExportType = "sales_register" | "receipts_register" | "aged_receivables" | "inventory_valuation";

export type SalonStatementRow = {
  id: string;
  statement_no: string;
  salon_id?: string;
  salon_name?: string;
  period_month: string;
  opening_balance_paisa: number;
  invoiced_paisa: number;
  paid_paisa: number;
  closing_balance_paisa: number;
  status: "issued" | "disputed" | "resolved" | "reconciled";
  dispute_reason?: string | null;
  resolution_notes?: string | null;
  generated_at: string;
};

export type SalonStatementDetail = {
  statement: SalonStatementRow;
  invoices: Array<{
    id: string;
    number: string;
    issued_at: string;
    total_paisa: number;
    paid_paisa: number;
  }>;
  payments: Array<{
    id: string;
    receipt_no: string;
    recorded_at: string;
    amount_paisa: number;
    method: string;
  }>;
};

export type BankStatementLineRow = {
  id: string;
  batch_id: string;
  bank_name: string;
  entry_date: string;
  description: string;
  reference: string | null;
  amount_paisa: number;
  match_status: "unmatched" | "matched" | "ignored";
  matched_deposit_id: string | null;
  matched_at: string | null;
  matched_by: string | null;
  dedup_hash?: string | null;
  suggested_payment_id?: string | null;
  suggested_deposit_id?: string | null;
  confidence_score?: number | null;
  match_reason?: string | null;
};

export type ReconciliationCandidateRow = {
  candidate_type: "payment" | "deposit";
  candidate_id: string;
  amount_paisa: number;
  transaction_date: string;
  reference: string | null;
  entity_name: string;
  recorder_name: string | null;
  is_maker: boolean;
  match_score: number;
  score_reason: string;
};

export type ReconciliationCandidateResult = {
  line_id: string;
  statement_amount_paisa: number;
  statement_date: string;
  statement_reference: string | null;
  candidates: ReconciliationCandidateRow[];
};

export type BankReconciliationSummary = {
  total_statement_lines: number;
  matched_lines_count: number;
  unmatched_lines_count: number;
  ignored_lines_count: number;
  total_statement_paisa: number;
  matched_paisa: number;
  unmatched_paisa: number;
  ledger_unmatched_deposits_count: number;
  ledger_unmatched_paisa: number;
  reconciliation_variance_paisa: number;
};

export type OverdueEscalationBoardData = {
  overdue_salons_count: number;
  total_overdue_paisa: number;
  critical_count: number;
  escalated_count: number;
  items: Array<{
    salon_id: string;
    salon_name: string;
    area_name: string | null;
    oldest_overdue_days: number;
    total_overdue_paisa: number;
    open_installments_count: number;
    credit_hold: boolean;
    rep_name: string | null;
  }>;
};

export type CreditSuggestionRow = {
  salon_id: string;
  salon_name: string;
  current_credit_limit_paisa: number;
  suggested_credit_limit_paisa: number;
  score: number;
  reason: string;
  action: "increase" | "decrease" | "hold" | "suspend";
};

export type ReturnRecordRow = {
  id: string;
  return_no: string;
  salon_id: string;
  salon_name: string;
  warehouse_id: string;
  warehouse_name: string;
  reason: string;
  status: "quarantined" | "inspected" | "restocked" | "scrapped";
  inspection_notes: string | null;
  created_at: string;
  lines_count: number;
  total_units: number;
};

export type ReturnLineRow = {
  id: string;
  return_id: string;
  sku_id: string;
  sku_code: string;
  product_name: string;
  variant: string;
  qty: number;
  condition: "good" | "damaged" | "expired" | "wrong_item";
  lot_code: string | null;
  disposition: "restock" | "scrap" | "pending";
};

export type CreditNoteRow = {
  id: string;
  credit_note_no: string;
  salon_id: string;
  salon_name: string;
  return_id: string | null;
  amount_paisa: number;
  reason: string;
  issued_at: string;
  issued_by_name: string;
};

export type SafetyStockHealthRow = {
  sku_id: string;
  code: string;
  product_name: string;
  variant: string;
  on_hand: number;
  safety_stock: number;
  reorder_point: number;
  status: "healthy" | "low_stock" | "stock_out" | "overstocked";
  lead_time_days: number;
  daily_demand_avg: number;
};

/** One follow-up row as the write functions return it. due_on and closed_on are Karachi calendar days. */
export type SalonFollowUpRow = {
  id: string;
  client_id: string;
  salon_id: string;
  set_by: string;
  due_on: string;
  note: string | null;
  closed_on: string | null;
  created_at: string;
  updated_at: string;
};

/** One open follow-up as the two read functions return it (salon_name and area_name are null for an unnamed salon or area). */
export type FollowUpRow = {
  id: string;
  salon_id: string;
  salon_name: string | null;
  area_name: string | null;
  due_on: string;
  note: string | null;
  set_by: string;
  created_at: string;
  updated_at: string;
};

export type SalonOrderStage = "in_review" | "in_progress" | "in_transit" | "delivered" | "cancelled";

export type SalonOrderSubmissionResult = {
  request_id: string;
  status: "in_review";
  version: number;
  created_at: string;
  message: string;
  estimate_paisa: number;
};

export type TokenApprovalResult = {
  order_id: string;
  status: "in_progress";
  message: string;
};

export type SalonOrderStep = {
  step_key: SalonOrderStage;
  label: string;
  label_ur: string;
  label_roman: string;
  status: "completed" | "current" | "pending" | "failed";
  timestamp: string | null;
};

export type NotificationQueueRow = {
  id: string;
  event_kind: string;
  recipient_role: string;
  recipient_email: string;
  subject: string;
  body_text: string;
  metadata: Record<string, unknown>;
  sent_at: string | null;
  retry_count: number;
  last_error: string | null;
  created_at: string;
};

export type ProductDisputeStatus = "submitted" | "under_review" | "credit_approved" | "rejected" | "investigation";

export type ProductDisputeLineReason =
  | "damaged_on_delivery"
  | "expired_stock"
  | "wrong_item_sent"
  | "quality_defect"
  | "short_delivered"
  | "other";

export type ProductDisputeLineRow = {
  id: string;
  dispute_id: string;
  line_no: number;
  sku_id: string;
  sku_code?: string;
  product_name?: string;
  variant?: string;
  disputed_qty: number;
  unit_price_paisa: number;
  line_total_paisa: number;
  reason: ProductDisputeLineReason;
  notes: string | null;
  created_at: string;
};

export type ProductDisputeRow = {
  id: string;
  dispute_number: string;
  client_id: string;
  salon_id: string;
  salon_name?: string;
  invoice_id: string;
  invoice_number?: string;
  status: ProductDisputeStatus;
  reason: string;
  photo_urls: string[];
  total_disputed_paisa: number;
  total_credited_paisa: number;
  credit_note_id: string | null;
  credit_note_number?: string | null;
  disputed_by: string;
  disputed_by_email?: string;
  resolved_by: string | null;
  resolved_by_name?: string | null;
  resolution_note: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
  lines?: ProductDisputeLineRow[];
};

export type RepVisitFollowupStatus = "scheduled" | "completed" | "cancelled";

export type RepVisitFollowupRow = {
  id: string;
  client_id: string;
  visit_id: string | null;
  salon_id: string;
  salon_name?: string;
  rep_id: string;
  rep_name?: string;
  followup_due_at: string;
  status: RepVisitFollowupStatus;
  context_notes: string | null;
  outcome_notes: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ProductDisputeSubmissionResult = {
  dispute_id: string;
  dispute_number: string;
  status: ProductDisputeStatus;
  total_disputed_paisa: number;
  lines_count: number;
  message: string;
};

export type ProductDisputeResolutionResult = {
  dispute_id: string;
  status: ProductDisputeStatus;
  credit_note_id: string | null;
  credit_note_number: string | null;
  total_credited_paisa: number;
  resolution_note: string | null;
  message: string;
};

// Lost Demand & Shortfall Intelligence (DEM-01 to DEM-03)
export type DemandReason = "not_in_bag" | "out_of_stock" | "not_in_catalogue" | "price" | "supply_short" | "other";

export type DemandSource =
  | "visit_tap"
  | "order_shortfall"
  | "delivery_shortfall"
  | "bag_load_shortfall"
  | "agent_purchase_shortfall"
  | "catalogue_attempt";

export type DemandOutcome = "lost" | "backordered" | "substituted";

export type DemandSignalRow = {
  id: string;
  client_id: string;
  sku_id: string | null;
  sku_code: string | null;
  variant: string | null;
  product_name: string | null;
  product_group_name: string | null;
  qty: number;
  reason: DemandReason;
  source: DemandSource;
  outcome: DemandOutcome;
  salon_id: string | null;
  salon_name: string | null;
  territory_name: string | null;
  captured_by_name: string;
  captured_at_client: string | null;
  created_at: string;
};

export type InventoryOrderChannel = "rep_visit" | "salon_portal" | "office";

export type OwnerStockoutNotification = {
  notification_id: string;
  demand_id: string;
  sku_id: string;
  sku_code: string;
  product_name: string;
  brand_label: string;
  product_group: string;
  requested_qty: number;
  channel: InventoryOrderChannel;
  salon_id: string | null;
  salon_name: string | null;
  actor_id: string;
  actor_name: string;
  outcome: DemandOutcome;
  created_at: string;
  read_at: string | null;
};

export type InventorySalesReportRow = {
  sku_id: string;
  sku_code: string;
  product_name: string;
  brand_label: string;
  product_group: string;
  channel: InventoryOrderChannel | null;
  rep_id: string | null;
  rep_name: string | null;
  delivered_units: number;
  opening_units: number;
  movement_net_units: number;
  expected_closing_units: number;
  physical_at_period_end_units: number;
  receipts_units: number;
  returns_to_warehouse_units: number;
  adjustments_in_units: number;
  adjustments_out_units: number;
  damaged_writeoff_units: number;
  current_physical_units: number;
  current_reserved_units: number;
  reserved_at_period_end_units: number;
  current_available_to_promise: number;
};

export type LostDemandReasonBreakdown = {
  reason: DemandReason;
  signal_count: number;
  lost_units: number;
  est_lost_paisa: number;
};

export type LostDemandSourceBreakdown = {
  source: DemandSource;
  signal_count: number;
  lost_units: number;
  est_lost_paisa: number;
};

export type LostDemandTopSku = {
  sku_id: string;
  sku_code: string;
  variant: string;
  product_name: string;
  product_group_name: string;
  list_price_paisa: number;
  signal_count: number;
  lost_units: number;
  est_lost_paisa: number;
};

export type LostDemandTerritoryBreakdown = {
  territory_id: string;
  territory_name: string;
  signal_count: number;
  lost_units: number;
  est_lost_paisa: number;
};

export type LostDemandWeeklyTrend = {
  week_start: string;
  signal_count: number;
  lost_units: number;
  est_lost_paisa: number;
};

export type LostDemandReport = {
  period_start: string;
  period_end: string;
  total_signals: number;
  total_lost_units: number;
  total_estimated_lost_paisa: number;
  by_reason: LostDemandReasonBreakdown[];
  by_source: LostDemandSourceBreakdown[];
  top_skus: LostDemandTopSku[];
  by_territory: LostDemandTerritoryBreakdown[];
  weekly_trend: LostDemandWeeklyTrend[];
};

export type DispatchCourierCode = "TCS" | "LEOPARDS" | "TRAX" | "OWN_VAN";

export type DispatchManifestStatus = "draft" | "sealed" | "handed_over" | "in_transit" | "reconciled";

export type ReadyDispatchOrderRow = {
  id: string;
  order_number: string;
  salon_id: string;
  salon_name: string;
  salon_address: string | null;
  salon_phone: string | null;
  total_paisa: number;
  item_count: number;
  created_at: string;
  estimated_weight_kg?: number;
};

export type DispatchManifestRow = {
  id: string;
  manifest_number: string;
  courier_code: DispatchCourierCode;
  courier_consignment_id: string | null;
  courier_driver_name: string | null;
  courier_driver_phone: string | null;
  courier_driver_cnic_last4: string | null;
  status: DispatchManifestStatus;
  total_orders: number;
  total_weight_grams: number;
  total_value_paisa: number;
  sealed_at: string | null;
  handed_over_at: string | null;
  manifest_sha256: string | null;
  created_at: string;
};

export type DispatchManifestOrderLine = {
  order_id: string;
  order_number: string;
  salon_name: string;
  salon_address: string | null;
  salon_phone: string | null;
  box_count: number;
  weight_grams: number;
  order_total_paisa: number;
  status: string;
};

export type DispatchManifestDetail = DispatchManifestRow & {
  orders: DispatchManifestOrderLine[];
};

export type CreateDispatchManifestResult = {
  id: string;
  manifest_number: string;
  courier_code: DispatchCourierCode;
  total_orders: number;
  total_weight_grams: number;
  total_value_paisa: number;
  manifest_sha256: string;
  status: string;
};

// Slice 3.4: Executive Morning Digest HUD
export type CriticalStockSku = {
  sku_id: string;
  sku_code: string;
  product_name: string;
  variant: string;
  brand: string;
  current_stock: number;
};

export type ReceivablesAging = {
  current_paisa: number;
  overdue_1_15_days_paisa: number;
  overdue_16_30_days_paisa: number;
  overdue_31_plus_days_paisa: number;
  total_receivables_paisa: number;
};

export type ExecutiveDigestData = {
  date: string;
  today_cash_collected_paisa: number;
  yesterday_cash_collected_paisa: number;
  receivables_aging: ReceivablesAging;
  critical_stock_skus: CriticalStockSku[];
  pending_dispatch_manifests_count: number;
  open_product_disputes_count: number;
  unmatched_statement_lines_count: number;
  reveals_at_cap: Array<{ actor_id: string; rep_name: string; count: number }>;
  reversals_above_10k: Array<{ payment_id: string; amount_paisa: number; reversed_by: string; reason: string }>;
  unpaid_aged_invoices_count: number;
  open_statement_disputes_count: number;
  unreconciled_salons_count: number;
  audit_chain_valid: boolean;
  freshness_timestamp: string;
};

export type OperationalDigestData = {
  date: string;
  pending_dispatch_manifests_count: number;
  open_product_disputes_count: number;
  unmatched_statement_lines_count: number;
  unpaid_aged_invoices_count: number;
  critical_stock_skus: CriticalStockSku[];
  freshness_timestamp: string;
};

// Slice 3.2: Visual Merkle Audit Explorer & Daily Epoch Seals
export type AuditEpochSealRow = {
  id: string;
  epoch_date: string;
  start_seq: number;
  end_seq: number;
  event_count: number;
  merkle_root: string;
  prev_seal_hash: string | null;
  seal_hash: string;
  sealed_at: string;
  sealed_by_email?: string | null;
};

export type AuditChainVerificationResult = {
  is_valid: boolean;
  checked_events_count: number;
  start_seq: number | null;
  end_seq: number | null;
  broken_seq: number | null;
};

export type SealDailyAuditEpochResult = {
  id?: string;
  epoch_date?: string;
  start_seq?: number;
  end_seq?: number;
  event_count?: number;
  merkle_root?: string;
  prev_seal_hash?: string | null;
  seal_hash?: string;
  already_sealed?: boolean;
  error?: string;
  message?: string;
};

// Slice 3.3: Multi-Branch Franchise Master Credit Limits
export type SalonGroupRow = {
  id: string;
  name: string;
  master_credit_limit_paisa: number;
  group_status: "active" | "contagion_warning" | "quarantined" | "suspended";
  branch_count: number;
  total_exposure_paisa: number;
  available_headroom_paisa: number;
  created_at: string;
};

export type SalonGroupBranch = {
  salon_id: string;
  salon_name: string;
  area: string | null;
  stage: string;
  plan_eligibility: string | null;
  individual_credit_limit_paisa: number;
  exposure_paisa: number;
  oldest_overdue_days: number;
};

export type SalonGroupSummary = {
  group_id: string;
  name: string;
  master_credit_limit_paisa: number;
  total_exposure_paisa: number;
  available_headroom_paisa: number;
  max_overdue_days: number;
  group_status: "active" | "contagion_warning" | "quarantined" | "suspended";
  is_quarantined: boolean;
  quarantine_reason: string | null;
  branches: SalonGroupBranch[];
};

export type MessageChannel = "whatsapp" | "sms";
export type MessageType =
  | "payment_receipt"
  | "installment_reminder"
  | "reorder_nudge"
  | "statement_notice"
  | "system_alert"
  | "custom";
export type MessageStatus = "queued" | "sent" | "delivered" | "failed" | "cancelled";

export type OutboundMessageRow = {
  id: string;
  salon_id: string | null;
  salon_name?: string | null;
  recipient_phone: string;
  channel: MessageChannel;
  message_type: MessageType;
  template_code: string | null;
  payload_json?: Record<string, unknown>;
  rendered_text: string;
  status: MessageStatus;
  error_text: string | null;
  sent_at: string | null;
  created_at: string;
  created_by_name?: string | null;
};

export type PaymentReceiptMessageResult = {
  message_id: string | null;
  payment_id: string;
  receipt_no: string;
  salon_id: string;
  salon_name: string;
  recipient_phone: string;
  channel: MessageChannel;
  opt_in: boolean;
  amount_paisa: number;
  amount_pkr: number;
  remaining_baqaya_paisa: number;
  remaining_baqaya_pkr: number;
  rendered_text: string;
  queued: boolean;
};

export type InstallmentReminderItem = {
  message_id: string;
  salon_id: string;
  salon_name: string;
  recipient_phone: string;
  due_soon_paisa: number;
  due_soon_pkr: number;
  total_baqaya_paisa: number;
  earliest_due_date: string;
};

export type DispatchRemindersResult = {
  dispatched_count: number;
  cutoff_date: string;
  reminders: InstallmentReminderItem[];
};

export type ReorderNudgeItem = {
  message_id: string;
  salon_id: string;
  salon_name: string;
  recipient_phone: string;
  last_order_at: string | null;
};

export type DispatchNudgesResult = {
  dispatched_count: number;
  nudges: ReorderNudgeItem[];
};

export type UserCnicResult = {
  user_id: string;
  has_cnic: boolean;
  cnic_decrypted?: string | null;
  cnic_masked?: string | null;
};

// Gate 2 Growth Engine Metrics Validation & Telemetry (P2-01..P2-10, FLD-01..FLD-05, CTL-10, CTL-14, Gate 2)
export type Gate2CriteriaActiveReps = {
  count: number;
  target: number;
  passed: boolean;
  details: string;
};

export type Gate2CriteriaRouteCycles = {
  active: boolean;
  routes_7d_count: number;
  passed: boolean;
  details: string;
};

export type Gate2CriteriaReorderFollowthrough = {
  rate: number;
  target: number;
  salons_due: number;
  salons_ordered: number;
  passed: boolean;
  details: string;
};

export type Gate2CriteriaReceivablesAging = {
  rolling_weeks: number[];
  current_ratio: number;
  target_ratio: number;
  slope: number;
  passed: boolean;
  details: string;
};

export type Gate2CriteriaDailyDigest = {
  consecutive_reviewed_days: number;
  target_days: number;
  passed: boolean;
  details: string;
};

export type Gate2CriteriaMap = {
  active_reps: Gate2CriteriaActiveReps;
  route_cycles: Gate2CriteriaRouteCycles;
  reorder_followthrough: Gate2CriteriaReorderFollowthrough;
  receivables_aging: Gate2CriteriaReceivablesAging;
  daily_digest: Gate2CriteriaDailyDigest;
};

export type Gate2EvaluationResult = {
  passed: boolean;
  as_of_date: string;
  summary: string;
  criteria: Gate2CriteriaMap;
};

export type AcknowledgeDigestResult = {
  success: boolean;
  review_id: string;
  acknowledged_at: string;
};

export type OwnerSignoffGate2Result = {
  success: boolean;
  signoff_id: string;
  passed: boolean;
  evaluated_at: string;
};

export type DigestReviewRow = {
  id: string;
  review_date: string;
  reviewer_id: string;
  reviewer_name?: string | null;
  findings_count: number;
  anomaly_summary: Record<string, unknown>;
  acknowledged_at: string;
  prev_hash_value: string;
  hash_value: string;
};

export type GateSignoffRow = {
  id: string;
  gate_code: "GATE_1" | "GATE_2" | "GATE_3";
  evaluated_at: string;
  signed_by: string;
  signed_by_name?: string | null;
  criteria_results: Gate2EvaluationResult | Record<string, unknown>;
  passed: boolean;
  notes: string;
  prev_hash_value: string;
  hash_value: string;
};