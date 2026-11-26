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
  is_low_stock: boolean;
};
