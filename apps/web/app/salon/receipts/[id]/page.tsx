"use client";
import { ArrowLeft, Printer } from "lucide-react";
import Link from "next/link";
import { use } from "react";
import { Loading } from "@/components/page-state";
import { ReceiptSheet } from "@/components/receipt-sheet";
import { useRpcRead } from "@/components/use-rpc-read";
import { isUuid, type ReceiptDocument } from "@/lib/documents";

export default function SalonReceiptView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return isUuid(id) ? <Receipt id={id} /> : <NotFound />;
}

const NotFound = () => (
  <main className="salon-main stack-sm">
    <div className="no-print">
      <Link href="/salon" className="k-header-back" style={{ marginBottom: 0 }}>
        <ArrowLeft size={16} aria-hidden="true" />
        Back to your account
      </Link>
    </div>
    <div className="k-panel stack-sm">
      <h1 style={{ margin: 0 }}>Receipt</h1>
      <div className="callout callout-danger" role="alert" style={{ margin: 0 }}>
        This receipt does not exist, or it is not yours.
      </div>
    </div>
  </main>
);

function Receipt({ id }: { id: string }) {
  const read = useRpcRead<ReceiptDocument | null>("salon_receipt_document", { p_receipt_id: id }, id);
  if (read.loading) {
    return (
      <main className="salon-main">
        <Loading />
      </main>
    );
  }
  if (read.error) {
    return (
      <main className="salon-main stack-sm">
        <div className="no-print">
          <Link href="/salon" className="k-header-back" style={{ marginBottom: 0 }}>
            <ArrowLeft size={16} aria-hidden="true" />
            Back to your account
          </Link>
        </div>
        <div className="callout callout-danger" role="alert">
          {read.error}
        </div>
      </main>
    );
  }
  if (!read.data) return <NotFound />;

  return (
    <main className="salon-main stack-sm">
      <article className="stack-sm">
        <div className="btn-row between no-print">
          <Link href="/salon" className="k-header-back" style={{ marginBottom: 0 }}>
            <ArrowLeft size={16} aria-hidden="true" />
            Back to your account
          </Link>
          <button type="button" className="btn-secondary btn-sm" onClick={() => window.print()}>
            <Printer size={15} aria-hidden="true" />
            Print or save as PDF
          </button>
        </div>
        <ReceiptSheet doc={read.data} />
      </article>
    </main>
  );
}