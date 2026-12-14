import { BulkCatalogueRowSchema, BulkStockReceiptRowSchema } from "@kiran/shared";
import ExcelJS from "exceljs";
import { after, type NextRequest, NextResponse } from "next/server";
import { flushPosthogLogs, posthogLog, SeverityNumber } from "@/instrumentation";
import { supabaseServer } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 2000;

function cellText(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "object" && "text" in val && typeof val.text === "string") return val.text.trim();
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).trim();
}

function normalizeHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function parseCsvLines(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

export async function POST(request: NextRequest) {
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const { data: aalData } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aalData?.currentLevel !== "aal2") {
    return NextResponse.json({ error: "AAL2 authentication required for office bulk imports." }, { status: 403 });
  }

  const { data: sess } = await sb.schema("app").rpc("my_session");
  const role = (sess as { role?: string; status?: string } | null)?.role;
  const status = (sess as { status?: string } | null)?.status;
  if (status !== "active" || (role !== "owner" && role !== "manager")) {
    return NextResponse.json({ error: "Only an active owner or manager may parse bulk imports." }, { status: 403 });
  }

  const mode = request.nextUrl.searchParams.get("mode") === "stock_receipt" ? "stock_receipt" : "catalogue";
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Attach a .xlsx or .csv file under the 'file' field." }, { status: 400 });
  }
  if (file.size === 0 || file.size > MAX_BYTES) {
    return NextResponse.json({ error: "File must be between 1 byte and 5 MB." }, { status: 400 });
  }

  const lowerName = file.name.toLowerCase();
  const buf = Buffer.from(await file.arrayBuffer());
  let rawGrid: string[][] = [];

  if (lowerName.endsWith(".csv")) {
    rawGrid = parseCsvLines(buf.toString("utf8"));
  } else if (lowerName.endsWith(".xlsx")) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const sheet = wb.worksheets[0];
    if (!sheet) return NextResponse.json({ error: "Workbook contains no worksheet." }, { status: 400 });
    sheet.eachRow((r) => {
      const cells: string[] = [];
      for (let c = 1; c <= r.cellCount; c++) {
        cells.push(cellText(r.getCell(c).value));
      }
      if (cells.some((c) => c.length > 0)) rawGrid.push(cells);
    });
  } else {
    return NextResponse.json({ error: "Unsupported file format. Upload .xlsx or .csv." }, { status: 400 });
  }

  if (rawGrid.length < 2) {
    return NextResponse.json({ error: "File must include a header row and at least one data row." }, { status: 400 });
  }
  if (rawGrid.length - 1 > MAX_ROWS) {
    return NextResponse.json({ error: `Maximum ${MAX_ROWS} rows per upload.` }, { status: 400 });
  }

  const headers = rawGrid[0].map(normalizeHeader);
  const errors: Array<{ row: number; message: string }> = [];
  const validRows: Array<Record<string, unknown>> = [];

  for (let i = 1; i < rawGrid.length; i++) {
    const line = rawGrid[i];
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = line[idx] ?? "";
    });

    if (mode === "catalogue") {
      const rupeesVal = obj.list_price_pkr || obj.list_price || obj.price_rs || obj.price || "";
      const paisaVal = rupeesVal && !Number.isNaN(Number(rupeesVal)) ? Math.round(Number(rupeesVal) * 100) : null;
      const candidate = {
        group_name: obj.group_name || obj.group || obj.category || "General",
        default_cycle_days: obj.default_cycle_days ? Number(obj.default_cycle_days) : 30,
        brand_label: obj.brand_label || obj.brand || "Kiran",
        product_name: obj.product_name || obj.product || obj.name || "",
        description: obj.description || null,
        sku_code: obj.sku_code || obj.sku || obj.code || "",
        variant: obj.variant || "Standard",
        unit: (obj.unit || "ml").toLowerCase(),
        size_value: obj.size_value ? Number(obj.size_value) : null,
        units_per_carton: obj.units_per_carton ? Number(obj.units_per_carton) : null,
        barcode: obj.barcode || null,
        list_price_paisa: paisaVal,
      };
      const parsed = BulkCatalogueRowSchema.safeParse(candidate);
      if (!parsed.success) {
        errors.push({
          row: i + 1,
          message: parsed.error.issues.map((iss) => `${iss.path.join(".")}: ${iss.message}`).join("; "),
        });
      } else {
        validRows.push(parsed.data);
      }
    } else {
      const candidate = {
        sku_code: obj.sku_code || obj.sku || obj.code || "",
        qty: Number(obj.qty || obj.quantity || 0),
        lot_code: obj.lot_code || obj.lot || null,
        expires_on: obj.expires_on || obj.expiry || null,
      };
      const parsed = BulkStockReceiptRowSchema.safeParse(candidate);
      if (!parsed.success) {
        errors.push({
          row: i + 1,
          message: parsed.error.issues.map((iss) => `${iss.path.join(".")}: ${iss.message}`).join("; "),
        });
      } else {
        validRows.push(parsed.data);
      }
    }
  }

  posthogLog?.emit({
    body: "bulk_import_parsed",
    severityNumber: SeverityNumber.INFO,
    attributes: {
      import_mode: mode,
      valid_row_count: validRows.length,
      invalid_row_count: errors.length,
    },
  });
  after(flushPosthogLogs);

  return NextResponse.json({ mode, rows: validRows, errors });
}