import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import PDFDocument from "pdfkit";
import { settlementLabel } from "./billing-path";
import { fullDay, type InvoiceDocument, ONLY_VALID_PROOF } from "./documents";
import { rupees } from "./money";

const MARGIN = 42;
const FOOTER_SPACE = 34;
const DARK = "#18212f";
const MUTED = "#536172";
const BORDER = "#c8d0d9";
const PALE = "#eef2f6";
const MAX_LOGO_BYTES = 500_000;

type ImageData = { bytes: Buffer; format: "png" | "jpeg" };
type TableColumn = { title: string; width: number; align?: "left" | "right" | "center" };

type InvoicePdfLayout = {
  invoiceNumber: string;
  companyName: string;
  companyDetails: string[];
  signatoryName: string | null;
  signatoryTitle: string | null;
  invoiceMetadata: Array<[string, string]>;
  customerLines: string[];
  items: Array<{
    qty: string;
    description: string;
    unit: string;
    expiry: string;
    rate: string;
    discount: string;
    net: string;
  }>;
  totals: Array<[string, string]>;
  totalQty: string | null;
  installments: string[][];
  notes: string | null;
  paymentInstructions: string | null;
  bankAccounts: string[];
  receipts: string[];
  acknowledgementText: string | null;
  acknowledgementDisclaimer: string | null;
  notices: string[];
};

export type InvoicePdfOptions = {
  signatureImage?: string | null;
  requestUrl?: string;
};

function text(value: string | null | undefined): string {
  return Array.from((value ?? "").replace(/\r\n?/g, "\n"), (character) => {
    const code = character.charCodeAt(0);
    return (code < 32 && character !== "\n" && character !== "\t") || code === 127 ? " " : character;
  })
    .join("")
    .trim();
}

function hasControlCharacters(value: string): boolean {
  return Array.from(value).some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127);
}

function imageFormat(bytes: Buffer): ImageData["format"] | null {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "png";
  if (
    bytes.length >= 4 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[bytes.length - 2] === 0xff &&
    bytes[bytes.length - 1] === 0xd9
  )
    return "jpeg";
  return null;
}

function parseDataImage(value: string): ImageData | null {
  const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(value);
  if (!match || match[2].length > Math.ceil((MAX_LOGO_BYTES * 4) / 3)) return null;
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length === 0 || bytes.length > MAX_LOGO_BYTES) return null;
  const format = imageFormat(bytes);
  return format && format === match[1].toLowerCase() ? { bytes, format } : null;
}

function localPath(value: string, requestUrl?: string): string | null {
  let pathname = value;
  if (/^[a-z][a-z\d+.-]*:/i.test(value)) {
    if (!requestUrl) return null;
    try {
      const base = new URL(requestUrl);
      const url = new URL(value);
      if ((url.protocol !== "http:" && url.protocol !== "https:") || url.origin !== base.origin || url.search || url.hash)
        return null;
      pathname = url.pathname;
    } catch {
      return null;
    }
  } else if (value.startsWith("//")) {
    return null;
  }

  if (pathname.includes("\\") || pathname.includes("?") || pathname.includes("#") || hasControlCharacters(pathname)) return null;
  const relativePath = pathname.startsWith("/") ? pathname.slice(1) : pathname;
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(relativePath);
  } catch {
    return null;
  }
  if (!decodedPath || decodedPath.split("/").some((part) => part === "." || part === "..")) return null;
  if (!/\.(png|jpe?g)$/i.test(decodedPath)) return null;
  return decodedPath;
}

async function loadPublicImage(value: string, requestUrl?: string): Promise<ImageData | null> {
  const relativePath = localPath(value, requestUrl);
  if (!relativePath) return null;

  const roots = [path.resolve(process.cwd(), "public"), path.resolve(process.cwd(), "apps", "web", "public")];
  for (const root of roots) {
    try {
      const realRoot = await realpath(root);
      if (!(await stat(realRoot)).isDirectory()) continue;
      const candidate = path.resolve(realRoot, relativePath);
      const realCandidate = await realpath(candidate);
      const fromRoot = path.relative(realRoot, realCandidate);
      if (!fromRoot || fromRoot === ".." || fromRoot.startsWith(`..${path.sep}`) || path.isAbsolute(fromRoot)) continue;
      const file = await stat(realCandidate);
      if (!file.isFile() || file.size > MAX_LOGO_BYTES) continue;
      const bytes = await readFile(realCandidate);
      const format = imageFormat(bytes);
      if (format) return { bytes, format };
    } catch {
      // Missing or unreadable local logos are omitted; logo references never cause a network request.
    }
  }
  return null;
}

async function loadLogo(company: InvoiceDocument["company"], requestUrl?: string): Promise<ImageData | null> {
  for (const value of [company.logo_url, company.logo_path]) {
    if (!value) continue;
    if (value.startsWith("data:")) {
      const inline = parseDataImage(value);
      if (inline) return inline;
      continue;
    }
    const local = await loadPublicImage(value, requestUrl);
    if (local) return local;
  }
  return null;
}

export function createInvoicePdfLayout(doc: InvoiceDocument): InvoicePdfLayout {
  const customer = doc.customer ?? {
    reference: null,
    name: doc.salon?.name ?? null,
    contact_person: null,
    telephone: null,
    billing_address: doc.salon?.address ?? null,
    area: doc.salon?.area ?? null,
  };
  const signedAcknowledgement = doc.acknowledgement?.outcome === "signed";
  return {
    invoiceNumber: text(doc.number),
    companyName: text(doc.company.name_en) || "Company name not set",
    companyDetails: [
      doc.company.address,
      doc.company.city,
      [doc.company.phone, doc.company.email].filter(Boolean).join(" · "),
      doc.company.website,
      doc.company.tax_registration ? `Tax registration: ${doc.company.tax_registration}` : null,
    ]
      .filter((detail): detail is string => Boolean(detail))
      .map(text),
    signatoryName: doc.company.signatory_name ? text(doc.company.signatory_name) : null,
    signatoryTitle: doc.company.signatory_title ? text(doc.company.signatory_title) : null,
    invoiceMetadata: [
      ["Invoice date", formatDate(doc.issue_date ?? doc.issued_at)],
      ["Order reference", doc.order_reference ?? ""],
      ["Payment terms", settlementLabel(doc.plan?.code) || doc.plan?.name || ""],
    ].filter((entry): entry is [string, string] => Boolean(entry[1])),
    customerLines: [
      customer.name ? `Name: ${customer.name}` : null,
      customer.reference ? `Customer ID: ${customer.reference}` : null,
      customer.contact_person ? `Contact: ${customer.contact_person}` : null,
      customer.telephone ? `Telephone: ${customer.telephone}` : null,
      customer.billing_address ? `Billing address: ${customer.billing_address}` : null,
      customer.area ? `Area: ${customer.area}` : null,
      doc.sales_officer ? `Sales officer: ${doc.sales_officer}` : null,
      doc.delivery_person ? `Delivered by: ${doc.delivery_person}` : null,
      doc.delivery?.received_by_name ? `Received by: ${doc.delivery.received_by_name}` : null,
    ]
      .filter((line): line is string => Boolean(line))
      .map(text),
    items: doc.lines.map((line) => ({
      qty: String(line.qty),
      description: `${line.description ?? `${line.product}${line.variant ? ` ${line.variant}` : ""}`}\n${line.sku_code}`,
      unit: line.uom ?? "",
      expiry: line.expiry ?? "",
      rate: rupees(line.unit_price_paisa),
      discount: rupees(line.discount_paisa ?? 0),
      net: rupees(line.line_total_paisa),
    })),
    totals: [
      ["Subtotal", rupees(doc.totals.subtotal_paisa)],
      ["Discount", rupees(doc.totals.discount_paisa)],
      ["Total due", rupees(doc.totals.total_paisa)],
      ...(typeof doc.paid_paisa === "number" ? [["Paid so far", rupees(doc.paid_paisa)] as [string, string]] : []),
      ...(typeof doc.outstanding_paisa === "number" ? [["Still to pay", rupees(doc.outstanding_paisa)] as [string, string]] : []),
    ],
    totalQty: typeof doc.total_qty === "number" ? String(doc.total_qty) : null,
    installments: doc.schedule.map((item) => [
      `${item.no} of ${item.of}`,
      formatDate(item.due_on),
      `${item.pct}%`,
      rupees(item.amount_paisa),
    ]),
    notes: doc.notes ? text(doc.notes) : null,
    paymentInstructions: doc.payment_instructions ? text(doc.payment_instructions) : null,
    bankAccounts: doc.bank_accounts.map((account) =>
      [account.bank, account.account_title, account.account_no].filter(Boolean).join(" · "),
    ),
    receipts: doc.receipts.map(
      (receipt) => `${receipt.number} · ${formatDate(receipt.issued_at)} · ${rupees(receipt.amount_paisa)}`,
    ),
    acknowledgementText: doc.acknowledgement
      ? signedAcknowledgement
        ? [
            doc.acknowledgement.signatory_name,
            doc.acknowledgement.signatory_designation,
            formatTimestamp(doc.acknowledgement.signed_at),
          ]
            .filter(Boolean)
            .join(" · ")
        : `Acknowledgement: ${doc.acknowledgement.outcome}`
      : null,
    acknowledgementDisclaimer: signedAcknowledgement
      ? "The salon's signature is an electronic record of receipt, not a legally qualified electronic signature."
      : null,
    notices: [ONLY_VALID_PROOF, ...doc.notices.map((notice) => notice.en)].map(text),
  };
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return fullDay(value);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return text(value);
  return new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeZone: "Asia/Karachi" }).format(date);
}

function formatTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return text(value);
  return new Intl.DateTimeFormat("en-PK", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Karachi",
  }).format(date);
}

function drawText(
  pdf: PDFKit.PDFDocument,
  value: string,
  x: number,
  y: number,
  width: number,
  size = 9,
  font: "Helvetica" | "Helvetica-Bold" = "Helvetica",
  color = DARK,
  align: "left" | "right" | "center" = "left",
): number {
  const content = text(value);
  if (!content) return 0;
  pdf.font(font).fontSize(size).fillColor(color);
  const height = pdf.heightOfString(content, { width, lineGap: 1 });
  pdf.text(content, x, y, { width, align, lineGap: 1 });
  return height;
}

function drawRule(pdf: PDFKit.PDFDocument, y: number): void {
  pdf
    .save()
    .strokeColor(BORDER)
    .lineWidth(0.7)
    .moveTo(MARGIN, y)
    .lineTo(pdf.page.width - MARGIN, y)
    .stroke()
    .restore();
}

function drawCell(
  pdf: PDFKit.PDFDocument,
  value: string,
  x: number,
  y: number,
  width: number,
  height: number,
  align: TableColumn["align"] = "left",
  bold = false,
): void {
  pdf
    .font(bold ? "Helvetica-Bold" : "Helvetica")
    .fontSize(8)
    .fillColor(DARK);
  pdf.text(text(value), x + 4, y + 4, { width: Math.max(1, width - 8), height: Math.max(1, height - 8), align });
}

export async function renderInvoicePdf(doc: InvoiceDocument, options: InvoicePdfOptions = {}): Promise<Buffer> {
  const layout = createInvoicePdfLayout(doc);
  const logo = await loadLogo(doc.company, options.requestUrl);
  const signature = options.signatureImage ? parseDataImage(options.signatureImage) : null;
  if (options.signatureImage && !signature) throw new Error("The supplied acknowledgement image is not a supported PNG or JPEG.");

  return new Promise<Buffer>((resolve, reject) => {
    const pdf = new PDFDocument({
      size: "A4",
      margin: 0,
      compress: false,
      bufferPages: true,
      info: {
        Title: `Invoice ${layout.invoiceNumber}`,
        Author: layout.companyName,
      },
    });
    const chunks: Buffer[] = [];
    pdf.on("data", (chunk: Buffer | Uint8Array) => chunks.push(Buffer.from(chunk)));
    pdf.once("error", reject);
    pdf.once("end", () => resolve(Buffer.concat(chunks)));

    try {
      let y = 40;
      const width = pdf.page.width - MARGIN * 2;
      const bodyBottom = () => pdf.page.height - MARGIN - FOOTER_SPACE;
      const addContinuationPage = () => {
        pdf.addPage({ size: "A4", margin: 0 });
        y = MARGIN;
        drawText(pdf, `Invoice ${doc.number} — continued`, MARGIN, y, width, 11, "Helvetica-Bold");
        y += 20;
        drawRule(pdf, y);
        y += 12;
      };
      const ensureSpace = (height: number) => {
        if (y + height > bodyBottom()) addContinuationPage();
      };
      const section = (title: string) => {
        ensureSpace(28);
        y += 4;
        drawText(pdf, title, MARGIN, y, width, 11, "Helvetica-Bold");
        y += 17;
      };
      const paragraph = (value: string, fontSize = 9) => {
        for (const part of text(value).split("\n")) {
          if (!part) {
            y += 4;
            continue;
          }
          pdf.font("Helvetica").fontSize(fontSize);
          const height = pdf.heightOfString(part, { width, lineGap: 2 });
          ensureSpace(height + 6);
          y += drawText(pdf, part, MARGIN, y, width, fontSize, "Helvetica", MUTED) + 6;
        }
      };
      const simpleTable = (columns: TableColumn[], rows: string[][]) => {
        const tableWidth = columns.reduce((sum, column) => sum + column.width, 0);
        const drawHeader = () => {
          ensureSpace(25);
          pdf.save().fillColor(PALE).rect(MARGIN, y, tableWidth, 24).fill().restore();
          let x = MARGIN;
          for (const column of columns) {
            drawCell(pdf, column.title, x, y, column.width, 24, column.align, true);
            x += column.width;
          }
          y += 24;
        };
        drawHeader();
        for (const row of rows) {
          pdf.font("Helvetica").fontSize(8);
          const cellHeights = row.map((value, index) =>
            pdf.heightOfString(text(value), {
              width: columns[index].width - 8,
              lineGap: 1,
            }),
          );
          const rowHeight = Math.max(24, ...cellHeights.map((height) => height + 10));
          if (y + rowHeight > bodyBottom()) {
            addContinuationPage();
            drawHeader();
          }
          pdf.save().strokeColor(BORDER).lineWidth(0.5).rect(MARGIN, y, tableWidth, rowHeight).stroke().restore();
          let x = MARGIN;
          for (let index = 0; index < columns.length; index += 1) {
            drawCell(pdf, row[index] ?? "", x, y, columns[index].width, rowHeight, columns[index].align);
            if (index > 0)
              pdf
                .save()
                .strokeColor(BORDER)
                .lineWidth(0.4)
                .moveTo(x, y)
                .lineTo(x, y + rowHeight)
                .stroke()
                .restore();
            x += columns[index].width;
          }
          y += rowHeight;
        }
      };

      const companyX = logo ? MARGIN + 72 : MARGIN;
      const companyWidth = pdf.page.width * 0.51 - companyX;
      if (logo) pdf.image(logo.bytes, MARGIN, y, { fit: [60, 54] });

      let companyY = y;
      companyY += drawText(pdf, layout.companyName, companyX, companyY, companyWidth, 16, "Helvetica-Bold") + 5;
      for (const detail of layout.companyDetails) {
        companyY += drawText(pdf, detail, companyX, companyY, companyWidth, 8, "Helvetica", MUTED) + 2;
      }

      const titleX = pdf.page.width - MARGIN - 190;
      const titleWidth = 190;
      let titleY = y;
      titleY += drawText(pdf, "INVOICE", titleX, titleY, titleWidth, 19, "Helvetica-Bold") + 4;
      titleY += drawText(pdf, layout.invoiceNumber, titleX, titleY, titleWidth, 11, "Helvetica-Bold") + 5;
      for (const [label, value] of layout.invoiceMetadata) {
        titleY += drawText(pdf, `${label}: ${value}`, titleX, titleY, titleWidth, 8, "Helvetica", MUTED) + 3;
      }
      y = Math.max(companyY, titleY) + 10;
      drawRule(pdf, y);
      y += 13;

      section("Customer");
      for (const line of layout.customerLines) {
        ensureSpace(16);
        y += drawText(pdf, line, MARGIN, y, width, 8) + 3;
      }
      y += 7;

      const hasExpiry = doc.lines.some((line) => Boolean(line.expiry));
      const columns: TableColumn[] = hasExpiry
        ? [
            { title: "Qty", width: 31, align: "right" },
            { title: "Description / SKU", width: 174 },
            { title: "Unit", width: 44 },
            { title: "Expiry", width: 49 },
            { title: "Rate", width: 62, align: "right" },
            { title: "Discount", width: 66, align: "right" },
            { title: "Net", width: 83, align: "right" },
          ]
        : [
            { title: "Qty", width: 34, align: "right" },
            { title: "Description / SKU", width: 218 },
            { title: "Unit", width: 46 },
            { title: "Rate", width: 71, align: "right" },
            { title: "Discount", width: 67, align: "right" },
            { title: "Net", width: 73, align: "right" },
          ];
      const tableWidth = columns.reduce((sum, column) => sum + column.width, 0);
      const drawItemsHeader = () => {
        ensureSpace(25);
        pdf.save().fillColor(PALE).rect(MARGIN, y, tableWidth, 24).fill().restore();
        let x = MARGIN;
        for (const column of columns) {
          drawCell(pdf, column.title, x, y, column.width, 24, column.align, true);
          x += column.width;
        }
        y += 24;
      };
      section("Items");
      drawItemsHeader();
      for (const line of layout.items) {
        const cells = [
          line.qty,
          line.description,
          line.unit,
          ...(hasExpiry ? [line.expiry] : []),
          line.rate,
          line.discount,
          line.net,
        ];
        pdf.font("Helvetica").fontSize(8);
        const descriptionHeight = pdf.heightOfString(text(line.description), {
          width: columns[1].width - 8,
          lineGap: 1,
        });
        const rowHeight = Math.max(24, descriptionHeight + 10);
        if (y + rowHeight > bodyBottom()) {
          addContinuationPage();
          drawItemsHeader();
        }
        pdf.save().strokeColor(BORDER).lineWidth(0.5).rect(MARGIN, y, tableWidth, rowHeight).stroke().restore();
        let x = MARGIN;
        for (let index = 0; index < columns.length; index += 1) {
          drawCell(pdf, cells[index] ?? "", x, y, columns[index].width, rowHeight, columns[index].align);
          if (index > 0)
            pdf
              .save()
              .strokeColor(BORDER)
              .lineWidth(0.4)
              .moveTo(x, y)
              .lineTo(x, y + rowHeight)
              .stroke()
              .restore();
          x += columns[index].width;
        }
        y += rowHeight;
      }

      section("Totals");
      const totalsX = pdf.page.width - MARGIN - 210;
      for (const [label, amount] of layout.totals) {
        ensureSpace(18);
        const isTotal = label === "Total due";
        if (isTotal)
          pdf
            .save()
            .fillColor(PALE)
            .rect(totalsX, y - 2, 210, 18)
            .fill()
            .restore();
        drawText(pdf, label, totalsX + 4, y, 132, 8, isTotal ? "Helvetica-Bold" : "Helvetica");
        drawText(pdf, amount, totalsX + 138, y, 68, 8, "Helvetica-Bold", DARK, "right");
        y += 17;
      }
      if (layout.totalQty) {
        ensureSpace(16);
        drawText(pdf, `Total quantity: ${layout.totalQty}`, MARGIN, y, width, 8, "Helvetica", MUTED);
        y += 15;
      }

      if (layout.installments.length > 0) {
        section("Installments");
        simpleTable(
          [
            { title: "Installment", width: 115 },
            { title: "Due date", width: 130 },
            { title: "Share", width: 100, align: "right" },
            { title: "Amount", width: 130, align: "right" },
          ],
          layout.installments,
        );
      }

      if (layout.notes) {
        section("Notes");
        paragraph(layout.notes);
      }
      if (layout.paymentInstructions) {
        section("Payment instructions");
        paragraph(layout.paymentInstructions);
      }
      if (layout.bankAccounts.length > 0) {
        section("Company bank accounts");
        for (const account of layout.bankAccounts) {
          paragraph(account);
        }
      }
      if (layout.receipts.length > 0) {
        section("Payments recorded");
        for (const receipt of layout.receipts) {
          paragraph(receipt);
        }
      }

      const acknowledgement = doc.acknowledgement;
      if (acknowledgement || layout.signatoryName || signature) {
        ensureSpace(105);
        y += 8;
        drawRule(pdf, y);
        y += 10;
        const columnWidth = (width - 24) / 2;
        drawText(pdf, "Authorized company representative", MARGIN, y, columnWidth, 8, "Helvetica-Bold");
        drawText(pdf, "Receiving salon representative", MARGIN + columnWidth + 24, y, columnWidth, 8, "Helvetica-Bold");
        y += 15;
        if (layout.signatoryName) {
          drawText(pdf, layout.signatoryName, MARGIN, y, columnWidth, 9);
          if (layout.signatoryTitle) drawText(pdf, layout.signatoryTitle, MARGIN, y + 12, columnWidth, 8, "Helvetica", MUTED);
        }
        if (signature) pdf.image(signature.bytes, MARGIN + columnWidth + 24, y - 2, { fit: [columnWidth, 45] });
        else
          pdf
            .save()
            .strokeColor(BORDER)
            .lineWidth(0.7)
            .moveTo(MARGIN + columnWidth + 24, y + 22)
            .lineTo(pdf.page.width - MARGIN, y + 22)
            .stroke()
            .restore();
        y += 48;
        if (acknowledgement) {
          y +=
            drawText(pdf, layout.acknowledgementText ?? "", MARGIN + columnWidth + 24, y, columnWidth, 8, "Helvetica", MUTED) + 4;
          if (layout.acknowledgementDisclaimer) {
            y += drawText(pdf, layout.acknowledgementDisclaimer, MARGIN, y, width, 7, "Helvetica", MUTED) + 4;
          }
        }
      }

      if (layout.notices.length > 0) {
        section("Important");
        for (const notice of layout.notices) paragraph(notice, 8);
      }

      const pages = pdf.bufferedPageRange();
      for (let index = pages.start; index < pages.start + pages.count; index += 1) {
        pdf.switchToPage(index);
        drawText(
          pdf,
          `Page ${index + 1} of ${pages.count}`,
          MARGIN,
          pdf.page.height - 24,
          width,
          8,
          "Helvetica",
          MUTED,
          "center",
        );
      }
      pdf.end();
    } catch (error) {
      pdf.destroy(error instanceof Error ? error : new Error("Could not render invoice PDF."));
    }
  });
}