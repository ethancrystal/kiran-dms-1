"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ONLY_VALID_PROOF } from "@/lib/documents";
import { rupees } from "@/lib/money";
import { verifyReceiptSignature } from "@/lib/receipt-qr";

function VerifyReceiptContent() {
  const searchParams = useSearchParams();
  const num = searchParams.get("num");
  const amt = searchParams.get("amt");
  const dt = searchParams.get("dt");
  const sig = searchParams.get("sig");
  const salonName = searchParams.get("sn");

  const [verificationState, setVerificationState] = useState<"checking" | "valid" | "invalid">("checking");

  useEffect(() => {
    let active = true;

    async function checkSignature() {
      if (!num || !amt || !dt || !sig) {
        if (active) setVerificationState("invalid");
        return;
      }

      try {
        const amountPaisa = BigInt(amt);
        const valid = await verifyReceiptSignature(
          {
            receiptNumber: num,
            amountPaisa,
            issuedAt: dt,
          },
          sig,
        );

        if (active) {
          setVerificationState(valid ? "valid" : "invalid");
        }
      } catch {
        if (active) setVerificationState("invalid");
      }
    }

    void checkSignature();

    return () => {
      active = false;
    };
  }, [num, amt, dt, sig]);

  const formattedAmount = amt ? rupees(Number(amt)) : "—";
  const formattedDate = dt
    ? new Date(dt).toLocaleString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

  return (
    <main style={{ maxWidth: "32rem", margin: "0 auto", padding: "1.5rem 1rem 3rem" }}>
      <header style={{ textAlign: "center", marginBottom: "1.5rem" }}>
        <h1 style={{ fontSize: "1.5rem", margin: "0 0 0.25rem" }}>Kiran Company</h1>
        <p className="muted" style={{ margin: 0, fontSize: "0.95rem" }}>
          کرن کمپنی · Official Payment Verification
        </p>
      </header>

      {verificationState === "checking" && (
        <div className="card" style={{ textAlign: "center", padding: "2rem" }}>
          <p className="muted">Verifying digital receipt signature…</p>
        </div>
      )}

      {verificationState === "valid" && (
        <div
          className="card"
          data-testid="receipt-verified-badge"
          style={{
            border: "2px solid var(--ok)",
            borderRadius: "var(--radius)",
            padding: "1.25rem",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.75rem",
              marginBottom: "1rem",
              borderBottom: "1px solid var(--border)",
              paddingBottom: "0.75rem",
            }}
          >
            <span style={{ fontSize: "2rem", lineHeight: 1 }}>✅</span>
            <div>
              <strong style={{ color: "var(--ok)", fontSize: "1.1rem", display: "block" }}>Authentic Digital Receipt</strong>
              <span className="muted" style={{ fontSize: "0.85rem" }}>
                تصدیق شدہ ڈیجیٹل کیش رسید
              </span>
            </div>
          </div>

          <div
            style={{
              backgroundColor: "var(--bg)",
              borderRadius: "var(--radius-s)",
              padding: "1rem",
              marginBottom: "1rem",
              textAlign: "center",
            }}
          >
            <div className="muted" style={{ fontSize: "0.85rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Amount Paid
            </div>
            <div style={{ fontSize: "1.8rem", fontWeight: "bold", color: "var(--fg)", margin: "0.25rem 0" }}>
              {formattedAmount}
            </div>
            <div className="muted" style={{ fontSize: "0.9rem" }}>
              Receipt #{num}
            </div>
          </div>

          <dl style={{ margin: "1rem 0" }}>
            <dt>Date & Time</dt>
            <dd>{formattedDate}</dd>

            {salonName && (
              <>
                <dt>Salon</dt>
                <dd>
                  <strong>{salonName}</strong>
                </dd>
              </>
            )}

            <dt>Payment Method</dt>
            <dd>Cash on Beat</dd>

            <dt>Security Seal</dt>
            <dd>
              <code style={{ fontSize: "0.85rem" }}>{sig}</code>
            </dd>
          </dl>

          <div
            style={{
              marginTop: "1.25rem",
              padding: "0.85rem",
              backgroundColor: "rgba(6, 118, 71, 0.08)",
              borderRadius: "var(--radius-s)",
              fontSize: "0.85rem",
              lineHeight: 1.4,
            }}
          >
            <p style={{ margin: "0 0 0.5rem", fontWeight: 600, color: "var(--ok)" }}>{ONLY_VALID_PROOF}</p>
            <p style={{ margin: 0, color: "var(--muted)", direction: "rtl", textAlign: "right" }}>
              کرن کمپنی: نظام کی ڈیجیٹل رسید ہی ادائیگی کا واحد تصدیق شدہ ثبوت ہے۔ زبانی یا کچی پرچی تسلیم نہیں کی جائے گی۔
            </p>
          </div>
        </div>
      )}

      {verificationState === "invalid" && (
        <div
          className="card"
          data-testid="receipt-invalid-badge"
          style={{
            border: "2px solid var(--danger)",
            borderRadius: "var(--radius)",
            padding: "1.25rem",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.75rem",
              marginBottom: "1rem",
              borderBottom: "1px solid var(--border)",
              paddingBottom: "0.75rem",
            }}
          >
            <span style={{ fontSize: "2rem", lineHeight: 1 }}>❌</span>
            <div>
              <strong style={{ color: "var(--danger)", fontSize: "1.1rem", display: "block" }}>
                Unverified or Altered Receipt
              </strong>
              <span className="muted" style={{ fontSize: "0.85rem" }}>
                غیر مصدقہ یا تبدیل شدہ رسید
              </span>
            </div>
          </div>

          <p className="error" style={{ fontSize: "0.95rem" }}>
            This receipt signature does not match our records or the parameters have been modified.
          </p>

          <p className="muted" style={{ fontSize: "0.9rem", lineHeight: 1.5 }}>
            اگر آپ کو یہ رسید موصول ہوئی ہے تو براہ کرم رقم دینے سے پہلے کرن کمپنی ہیڈ آفس سے تصدیق کر لیں۔
          </p>
        </div>
      )}

      <div style={{ marginTop: "1.5rem", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
        <Link className="btn" href="/salon/login" style={{ textAlign: "center" }}>
          Log in to Salon Portal
        </Link>
        <Link
          href="/"
          className="btn"
          style={{
            background: "none",
            color: "var(--accent)",
            border: "1px solid var(--border)",
            boxShadow: "none",
          }}
        >
          Return to Kiran Home
        </Link>
      </div>
    </main>
  );
}

export default function VerifyReceiptPage() {
  return (
    <Suspense
      fallback={
        <main style={{ maxWidth: "32rem", margin: "0 auto", padding: "2rem 1rem", textAlign: "center" }}>
          <p className="muted">Loading verification…</p>
        </main>
      }
    >
      <VerifyReceiptContent />
    </Suspense>
  );
}
