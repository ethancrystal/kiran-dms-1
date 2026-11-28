import type {
  AuditEventRow,
  BankDepositRow,
  BulkCatalogueImportResult,
  BulkCatalogueRow,
  OffboardReadiness,
  OpenInstallmentRow,
  ReceivableWriteoffRow,
  RestockSuggestionRow,
  Session,
  StockExpiryAlert,
  StorefrontProduct,
} from "./types";

export type RpcSpec<Args extends Record<string, unknown>, Result> = {
  args: Args;
  result: Result;
};

export interface AppRpcMap {
  my_session: RpcSpec<Record<string, never>, Session | null>;
  rep_check_in: RpcSpec<
    { p_counted: Array<{ sku_id: string; qty: number }>; p_lat: number | null; p_lng: number | null; p_at_client: string },
    unknown
  >;
  rep_check_out: RpcSpec<{ p_at_client: string }, unknown>;
  log_visit: RpcSpec<
    {
      p_client_id: string;
      p_salon_id: string;
      p_outcome: string;
      p_lat: number;
      p_lng: number;
      p_arrived_at_client: string;
      p_notes: string | null;
      p_mock_location: boolean;
      /** Who the rep spoke to, at most 120 characters (minimal scope M5). Part of the replay comparison. */
      p_contact_person: string | null;
    },
    unknown
  >;
  add_salon_note: RpcSpec<{ p_client_id: string; p_salon_id: string; p_body: string; p_created_at_client: string }, unknown>;
  record_demand: RpcSpec<
    {
      p_client_id: string;
      p_sku_id: string | null;
      p_product_group_id: string | null;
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
      p_visit_id: string | null;
      p_lines: Array<{ sku_id: string; qty: number }> | null;
    },
    unknown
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
    { p_client_id: string; p_location_id: string; p_lines: Array<{ sku_id: string; qty: number }>; p_reason: string },
    { replay: boolean; lines?: number; units?: number; client_id?: string }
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
  // Visit follow-ups (minimal scope M5, migration 20261127110000). A rep on the approved phone, on an open day, for a
  // salon it holds; the office (owner or manager at AAL2) for any salon. Each write is idempotent on p_client_id.
  set_follow_up: RpcSpec<{ p_client_id: string; p_salon_id: string; p_due_on: string; p_note?: string | null }, SalonFollowUpRow>;
  reschedule_follow_up: RpcSpec<{ p_client_id: string; p_follow_up_id: string; p_due_on: string }, SalonFollowUpRow>;
  close_follow_up: RpcSpec<{ p_client_id: string; p_follow_up_id: string }, SalonFollowUpRow>;
  /** The calling rep's open follow-ups for the salons it holds, earliest first, at most 50 rows. */
  my_follow_ups: RpcSpec<Record<string, never>, FollowUpRow[]>;
  /** The office's open follow-ups: all, or with p_on those due on or before that day. At most 50 rows. */
  office_follow_ups: RpcSpec<{ p_on?: string | null }, FollowUpRow[]>;
}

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

export interface StorefrontRpcMap {
  catalogue: RpcSpec<Record<string, never>, StorefrontProduct[]>;
  product: RpcSpec<{ p_slug: string }, StorefrontProduct | null>;
}
