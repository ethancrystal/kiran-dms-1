"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { QrCodeView } from "@/components/qr-code-view";
import { ONLY_VALID_PROOF } from "@/lib/documents";
import { rupees } from "@/lib/money";
import { buildReceiptVerificationUrl, buildReceiptWhatsAppShareUrl, type ReceiptQrData } from "@/lib/receipt-qr";

export interface CashReceiptQrModalProps {
  receipt: { id: string; number: string };
  amountPaisa: number | bigint;
  salonName?: string | null;
  issuedAt?: string;
  onClose: () => void;
  viewReceiptHref?: string;
}

export function CashReceiptQrModal({
  receipt,
  amountPaisa,
  salonName,
  issuedAt: initialIssuedAt,
  onClose,
  viewReceiptHref,
}: CashReceiptQrModalProps) {
  const [issuedAt] = useState(() => initialIssuedAt || new Date().toISOString());
  const [verificationUrl, setVerificationUrl] = useState<string | null>(null);
  const [whatsAppUrl, setWhatsAppUrl] = useState<string | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    let active = true;

    async function generate() {
      const data: ReceiptQrData = {
        receiptNumber: receipt.number,
        amountPaisa,
        issuedAt,
        salonName,
        paymentMethod: "cash",
      };

      try {
        const origin = typeof window !== "undefined" ? window.location.origin : "https://kiran.co";
        const url = await buildReceiptVerificationUrl(data, origin);
        if (active) {
          setVerificationUrl(url);
          setWhatsAppUrl(buildReceiptWhatsAppShareUrl(data, url));
        }
      } catch (err) {
        console.error("Failed to generate verification URL for receipt", err);
      }
    }

    void generate();

    return () => {
      active = false;
    };
  }, [receipt.number, amountPaisa, issuedAt, salonName]);

  useEffect(() => {
    closeBtnRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cash-qr-title"
      data-testid="cash-receipt-qr-modal"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "rgba(0, 0, 0, 0.7)",
        padding: "1rem",
        backdropFilter: "blur(2px)",
      }}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss receipt dialog"
        style={{
          position: "absolute",
          inset: 0,
          background: "transparent",
          border: "none",
          padding: 0,
          margin: 0,
          cursor: "default",
        }}
      />
      <div
        className="card"
        style={{
          maxWidth: "24rem",
          width: "100%",
          maxHeight: "92vh",
          overflowY: "auto",
          padding: "1.25rem",
          margin: 0,
          boxShadow: "var(--shadow-lg)",
          border: "2px solid var(--ok)",
          position: "relative",
          zIndex: 1,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "0.5rem" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
              <span style={{ fontSize: "1.2rem" }}>✅</span>
              <strong id="cash-qr-title" style={{ fontSize: "1.1rem", color: "var(--ok)" }}>
                Payment Recorded
              </strong>
            </div>
            <div className="muted" style={{ fontSize: "0.85rem" }}>
              Receipt #{receipt.number}
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="link"
            onClick={onClose}
            aria-label="Close modal"
            style={{
              padding: "0.25rem 0.5rem",
              fontSize: "1.25rem",
              lineHeight: 1,
              cursor: "pointer",
            }}
          >
            ✕
          </button>
        </div>

        <div
          style={{
            backgroundColor: "var(--bg)",
            borderRadius: "var(--radius-s)",
            padding: "0.75rem",
            margin: "0.75rem 0",
            textAlign: "center",
          }}
        >
          <div className="muted" style={{ fontSize: "0.8rem", textTransform: "uppercase" }}>
            Cash Amount Received
          </div>
          <div style={{ fontSize: "1.8rem", fontWeight: "bold", color: "var(--fg)", margin: "0.15rem 0" }}>
            {rupees(amountPaisa)}
          </div>
          {salonName && <div style={{ fontSize: "0.9rem", fontWeight: 500, color: "var(--muted)" }}>{salonName}</div>}
        </div>

        <div style={{ textAlign: "center", margin: "1rem 0" }}>
          <p style={{ fontSize: "0.85rem", fontWeight: 600, margin: "0 0 0.5rem", color: "var(--fg)" }}>
            Show this QR code to the Salon Owner
          </p>
          <p className="muted" style={{ fontSize: "0.8rem", margin: "0 0 0.75rem", direction: "rtl" }}>
            سیلون مالک کو یہ کیو آر کوڈ اسکین کروائیں تاکہ رسید فوری تصدیق ہو سکے
          </p>

          <div
            style={{
              display: "inline-block",
              background: "#ffffff",
              padding: "0.5rem",
              borderRadius: "8px",
              boxShadow: "0 1px 3px rgba(0,0,0,0.15)",
              border: "1px solid var(--border)",
              maxWidth: "100%",
            }}
          >
            {verificationUrl ? (
              <div data-testid="cash-receipt-qr-svg" style={{ display: "flex", justifyContent: "center", alignItems: "center" }}>
                <QrCodeView value={verificationUrl} size={210} />
              </div>
            ) : (
              <div style={{ width: 210, height: 210, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <span className="muted" style={{ fontSize: "0.85rem" }}>
                  Generating QR…
                </span>
              </div>
            )}
          </div>

          <p className="muted" style={{ fontSize: "0.75rem", marginTop: "0.5rem" }}>
            Scan with any phone camera to verify official seal
          </p>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem", marginTop: "1rem" }}>
          {whatsAppUrl && (
            <a
              href={whatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn"
              data-testid="whatsapp-receipt-share-btn"
              style={{
                backgroundColor: "#25D366",
                color: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "0.5rem",
                textDecoration: "none",
                fontWeight: 600,
                padding: "0.75rem",
                borderRadius: "var(--radius-s)",
                margin: 0,
              }}
            >
              <span style={{ fontSize: "1.1rem" }}>💬</span>
              <span>Share Receipt on WhatsApp</span>
            </a>
          )}

          {viewReceiptHref && (
            <Link
              href={viewReceiptHref}
              className="btn"
              style={{
                background: "none",
                color: "var(--accent)",
                border: "1px solid var(--border)",
                boxShadow: "none",
                padding: "0.6rem",
                margin: 0,
              }}
            >
              View Printable Receipt Sheet
            </Link>
          )}

          <button
            type="button"
            className="btn"
            onClick={onClose}
            style={{
              padding: "0.6rem",
              margin: 0,
              backgroundColor: "var(--fg)",
              color: "var(--bg)",
            }}
          >
            Done (واپس جائیں)
          </button>
        </div>

        <div
          style={{
            marginTop: "1rem",
            padding: "0.5rem 0.75rem",
            backgroundColor: "rgba(6, 118, 71, 0.06)",
            borderRadius: "var(--radius-s)",
            fontSize: "0.75rem",
            textAlign: "center",
            color: "var(--muted)",
          }}
        >
          {ONLY_VALID_PROOF}
        </div>
      </div>
    </div>
  );
}
