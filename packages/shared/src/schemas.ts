import { z } from "zod";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const UuidSchema = z.string().regex(UUID_REGEX, "Must be a valid UUID.");

export const PositivePaisaSchema = z.number().int().positive().max(1_000_000_000_00);

export const UnitSchema = z.enum(["ml", "l", "g", "kg", "pack", "piece"]);

export const BulkCatalogueRowSchema = z.object({
  group_name: z.string().trim().min(2).max(60),
  default_cycle_days: z.number().int().min(1).max(365).default(30),
  brand_label: z.string().trim().min(1).max(60),
  product_name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).nullable().optional().default(null),
  sku_code: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .transform((s) => s.toUpperCase()),
  variant: z.string().trim().min(1).max(80),
  unit: UnitSchema.default("ml"),
  size_value: z.number().positive().nullable().optional().default(null),
  units_per_carton: z.number().int().positive().nullable().optional().default(null),
  barcode: z.string().trim().max(64).nullable().optional().default(null),
  list_price_paisa: z.number().int().positive().max(1_000_000_000).nullable().optional().default(null),
});

export const BulkStockReceiptRowSchema = z.object({
  sku_code: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .transform((s) => s.toUpperCase()),
  qty: z.number().int().min(1).max(100_000),
  lot_code: z.string().trim().max(40).nullable().optional().default(null),
  expires_on: z.string().regex(ISO_DATE, "Use YYYY-MM-DD").nullable().optional().default(null),
});

export const BankDepositSchema = z.object({
  amount_paisa: PositivePaisaSchema,
  bank_name: z.string().trim().min(2).max(120),
  reference: z.string().trim().min(2).max(120),
  deposited_on: z.string().regex(ISO_DATE, "Enter deposit date as YYYY-MM-DD."),
  note: z.string().trim().max(300).nullable().optional().default(null),
});

export const ReceivableWriteoffSchema = z.object({
  installment_id: UuidSchema,
  amount_paisa: PositivePaisaSchema,
  reason: z.string().trim().min(5).max(300),
});

export const StockLotSchema = z.object({
  sku_id: UuidSchema,
  location_id: UuidSchema,
  lot_code: z.string().trim().min(2).max(40),
  qty: z.number().int().min(1).max(100_000),
  expires_on: z.string().regex(ISO_DATE, "Use YYYY-MM-DD for expiry date."),
  note: z.string().trim().max(300).nullable().optional().default(null),
});

export const OrderNoteSchema = z.object({
  salon_id: UuidSchema,
  body: z.string().trim().min(1).max(2000),
  lines: z
    .array(
      z.object({
        sku_id: UuidSchema,
        qty: z.number().int().min(1).max(10_000),
      }),
    )
    .max(50)
    .nullable(),
});

export const CloseOrderSchema = z.object({
  order_id: UuidSchema,
  reason: z.string().trim().min(5).max(300),
});
