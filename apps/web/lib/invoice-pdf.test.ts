import { afterEach, describe, expect, it, vi } from "vitest";
import type { InvoiceDocument } from "./documents";
import { createInvoicePdfLayout, renderInvoicePdf } from "./invoice-pdf";

const testInvoice = (overrides: Partial<InvoiceDocument> = {}): InvoiceDocument => ({
  version: 2,
  status: "issued",
  number: "INV-26-000123",
  financial_year: "2026-27",
  issued_at: "2026-11-22T09:30:00Z",
  issue_date: "2026-11-22",
  order_reference: "A1B2C3D4",
  company: {
    name_en: "[Test] Kiran Distribution",
    address: "[Test] 1 Example Road",
    city: "Karachi",
    phone: "+920000001234",
    email: "billing@example.test",
    website: "https://kiran.example.test",
    tax_registration: "[Test] NTN-0001",
    signatory_name: "[Test] Office Signatory",
    signatory_title: "Manager",
  },
  bank_accounts: [{ bank: "[Test] Example Bank", account_title: "[Test] Kiran Company", account_no: "TEST-0001" }],
  salon: { name: "[Test] Example Salon", address: "[Test] 2 Sample Street", area: "[Test] Sample Area" },
  customer: {
    reference: "C0FFEE01",
    name: "[Test] Example Salon",
    contact_person: "[Test] Salon Contact",
    telephone: "+920000005678",
    billing_address: "[Test] 2 Sample Street",
    area: "[Test] Sample Area",
  },
  sales_officer: "[Test] Sales Rep",
  delivery_person: "[Test] Delivery Rep",
  delivery: { delivered_at: "2026-11-22T09:20:00Z", received_by_name: "[Test] Salon Receiver", status: "full" },
  plan: { code: "INST2", name: "[Test] Two installments" },
  lines: [
    {
      line_no: 1,
      sku_code: "TEST-SKU-01",
      product: "[Dummy] Shampoo",
      variant: "[Dummy] 250 ml",
      description: "[Dummy] Shampoo special",
      uom: "250 ml",
      qty: 2,
      unit_price_paisa: 12345,
      discount_paisa: 500,
      line_total_paisa: 24190,
    },
  ],
  totals: { subtotal_paisa: 24690, discount_paisa: 500, total_paisa: 24190 },
  total_qty: 2,
  notes: "[Test] Deliver during business hours.",
  payment_instructions: "[Test] Use the company bank account shown below.",
  paid_paisa: 10000,
  outstanding_paisa: 14190,
  acknowledgement: {
    signature_id: "00000000-0000-4000-8000-000000000001",
    outcome: "signed",
    signatory_name: "[Test] Salon Receiver",
    signatory_designation: "Owner",
    signed_at: "2026-11-22T09:21:00Z",
    statement_version: 1,
    matches_delivery: true,
  },
  schedule: [{ no: 1, of: 2, due_on: "2026-11-22", pct: 50, amount_paisa: 12095 }],
  receipts: [{ number: "R-26-000001", issued_at: "2026-11-22T10:00:00Z", amount_paisa: 10000 }],
  notices: [{ code: "test_notice", en: "[Test] Official notice text." }],
  ...overrides,
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("invoice payment words", () => {
  it("prints Cash or Credit on the payment terms line", () => {
    expect(createInvoicePdfLayout(testInvoice()).invoiceMetadata).toContainEqual(["Payment terms", "Credit · 2 installments"]);
    expect(
      createInvoicePdfLayout(testInvoice({ plan: { code: "CASH", name: "Cash on delivery" } })).invoiceMetadata,
    ).toContainEqual(["Payment terms", "Cash"]);
  });
});

describe("renderInvoicePdf", () => {
  it("renders a PDF with an A4 page box", async () => {
    const pdf = await renderInvoicePdf(testInvoice());
    const source = pdf.toString("latin1");

    expect(source.startsWith("%PDF-")).toBe(true);
    expect(source).toMatch(/\/MediaBox\s+\[0 0 595(?:\.\d+)? 841(?:\.\d+)?\]/);
  });

  it("embeds supported inline logos without fetching remote logo URLs", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const inlineLogo =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/r3sAAAAASUVORK5CYII=";

    const inlinePdf = await renderInvoicePdf(testInvoice({ company: { ...testInvoice().company, logo_url: inlineLogo } }));
    const signedPdf = await renderInvoicePdf(testInvoice(), { signatureImage: inlineLogo });
    const remotePdf = await renderInvoicePdf(
      testInvoice({ company: { ...testInvoice().company, logo_url: "https://untrusted.example.test/logo.png" } }),
      { requestUrl: "https://kiran.example.test/api/invoices/00000000-0000-4000-8000-000000000000/pdf" },
    );

    expect(inlinePdf.toString("latin1")).toContain("/Subtype /Image");
    expect(signedPdf.toString("latin1")).toContain("/Subtype /Image");
    expect(remotePdf.toString("latin1")).not.toContain("untrusted.example.test");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("prints exact invoice, customer, item, total, payment and notice values from the document", async () => {
    const pdf = await renderInvoicePdf(testInvoice());
    const source = pdf.toString("latin1");
    const layout = createInvoicePdfLayout(testInvoice());

    expect(source.includes("INV-26-000123")).toBe(true);
    expect(layout.invoiceNumber).toBe("INV-26-000123");
    expect(layout.invoiceMetadata).toContainEqual(["Order reference", "A1B2C3D4"]);
    expect(layout.companyName).toBe("[Test] Kiran Distribution");
    expect(layout.companyDetails.some((detail) => detail.includes("billing@example.test"))).toBe(true);
    expect(layout.customerLines).toContain("Name: [Test] Example Salon");
    expect(layout.items[0]?.description).toContain("TEST-SKU-01");
    expect(layout.items[0]?.rate).toBe("Rs 123.45");
    expect(layout.totals).toContainEqual(["Total due", "Rs 241.9"]);
    expect(layout.receipts[0]).toContain("R-26-000001");
    expect(layout.acknowledgementText?.includes("[Test] Salon Receiver")).toBe(true);
    expect(layout.notices).toContain("[Test] Official notice text.");
  });

  it("moves long item tables to additional pages instead of drawing rows beyond A4", async () => {
    const base = testInvoice();
    const lines = Array.from({ length: 60 }, (_, index) => ({
      ...base.lines[0],
      line_no: index + 1,
      sku_code: `TEST-SKU-${String(index + 1).padStart(2, "0")}`,
    }));
    const pdf = await renderInvoicePdf(testInvoice({ lines }));
    const source = pdf.toString("latin1");
    const layout = createInvoicePdfLayout(testInvoice({ lines }));

    const pageCount = (source.match(/\/Type\s+\/Page\b/g) ?? []).length;
    expect(pageCount > 1).toBe(true);
    expect(layout.items.at(-1)?.description).toContain("TEST-SKU-60");
  });
});