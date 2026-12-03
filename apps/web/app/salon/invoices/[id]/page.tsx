"use client";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import { InvoiceSheet } from "@/components/invoice-sheet";
import { Loading } from "@/components/page-state";
import { BilingualTooltip } from "@/components/salon/bilingual-tooltip";
import { type InvoiceLineDisputable, SalonProductDisputeModal } from "@/components/salon/salon-product-dispute-modal";
import { type InvoiceDocument, isUuid } from "@/lib/documents";
import { rpc } from "@/lib/rpc";

const SEVENTY_TWO_HOURS_MS = 72 * 60 * 60 * 1000;

// One of the salon's own invoices, printable (P1-31, D-49). app.salon_invoice_document answers null for an invoice that
// is not this salon's, so another salon's id shows the same message as an id that does not exist. The signature picture is
// never sent to a salon; the sheet shows who signed and when.
export default function SalonInvoice({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [doc, setDoc] = useState<InvoiceDocument | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [disputeModalOpen, setDisputeModalOpen] = useState(false);
  const [disputeSuccessNotice, setDisputeSuccessNotice] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      if (!isUuid(id)) {
        setDoc(null);
        return;
      }
      try {
        setDoc(await rpc<InvoiceDocument | null>("salon_invoice_document", { p_invoice_id: id }));
      } catch (e) {
        setError((e as Error).message);
      }
    };
    void load();
  }, [id]);

  const invoiceTime = doc?.issued_at || doc?.issue_date ? new Date(doc.issued_at || doc.issue_date || "").getTime() : NaN;
  const isEligibleForDispute = !Number.isNaN(invoiceTime) && Date.now() - invoiceTime <= SEVENTY_TWO_HOURS_MS;

  const disputableLines: InvoiceLineDisputable[] = (doc?.lines ?? []).map((l) => ({
    line_id: String(l.line_no),
    sku_id: l.sku_id ?? "",
    sku_code: l.sku_code,
    product_name: l.product,
    variant: l.variant ?? "",
    invoiced_qty: l.qty,
    unit_price_paisa: l.unit_price_paisa,
  }));

  return (
    <main>
      <p className="row no-print spread items-center">
        <Link href="/salon">← Back to your account</Link>
        {doc && (
          <div className="flex items-center space-x-2">
            {isEligibleForDispute && (
              <button
                type="button"
                className="inline btn bg-red-600 text-white hover:bg-red-700 text-xs font-semibold px-3 py-1.5 rounded"
                onClick={() => setDisputeModalOpen(true)}
              >
                <BilingualTooltip
                  en="Report Damaged / Missing Item"
                  ur="سامان کے نقص کی اطلاع"
                  urRoman="Kharab ya kam saman ki report"
                />
              </button>
            )}
            <a className="btn inline" href={`/api/invoices/${id}/pdf`} download>
              Download PDF
            </a>
            <button type="button" className="inline" onClick={() => window.print()}>
              Print or save as PDF
            </button>
          </div>
        )}
      </p>

      {disputeSuccessNotice && (
        <div className="p-3 mb-4 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-800" role="status">
          {disputeSuccessNotice}
        </div>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {doc === undefined && !error && <Loading />}
      {doc === null && (
        <p className="error" role="alert">
          This invoice does not exist, or it is not yours.
        </p>
      )}
      {doc && <InvoiceSheet doc={doc} />}

      {doc && disputeModalOpen && (
        <SalonProductDisputeModal
          invoiceId={id}
          invoiceNumber={doc.number}
          invoiceDate={doc.issued_at || doc.issue_date || new Date().toISOString()}
          lines={disputableLines}
          isOpen={disputeModalOpen}
          onClose={() => setDisputeModalOpen(false)}
          onSuccess={() => {
            setDisputeSuccessNotice(
              "Product dispute submitted successfully. The office will review your dated photographic evidence.",
            );
          }}
        />
      )}
    </main>
  );
}
