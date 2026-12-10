"use client";

import Link from "next/link";
import { useState } from "react";
import { SurfaceHeader } from "@/components/surface-header";
import { Tooltip } from "@/components/tooltip";
import { supabaseBrowser } from "@/lib/supabase/browser";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmed = email.trim();
    if (!trimmed) {
      setError("Please enter your office email address.");
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError("Please enter a valid email address.");
      return;
    }

    setBusy(true);

    try {
      const redirectTo = `${window.location.origin}/auth/callback?next=/change-password`;
      const { error: resetErr } = await supabaseBrowser().auth.resetPasswordForEmail(trimmed, {
        redirectTo,
      });

      if (resetErr) {
        setError(resetErr.message || "Failed to send reset email. Please try again.");
      } else {
        setSubmitted(true);
      }
    } catch {
      setError("An unexpected error occurred. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SurfaceHeader />
      <main>
        <h1>Reset office password</h1>
        <p className="muted">
          Enter your registered email address. We will send a secure link to verify your identity and choose a new password.
        </p>

        {submitted ? (
          <div className="card" role="status" aria-live="polite">
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.75rem" }}>
              <span style={{ fontSize: "1.5rem" }} aria-hidden="true">
                ✉️
              </span>
              <h2 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 600 }}>Reset link sent</h2>
            </div>

            <Tooltip content="Check your inbox for the reset link" position="top">
              <p className="ok" style={{ fontWeight: 600, margin: "0.5rem 0", cursor: "help" }}>
                Check your inbox for the reset link
              </p>
            </Tooltip>

            <p className="muted" style={{ fontSize: "0.9rem", lineHeight: 1.5, margin: "0.75rem 0" }}>
              If an account exists for <strong>{email}</strong>, you will receive an email shortly containing a link to reset your
              password. Please check your spam folder if it does not arrive within a few minutes.
            </p>

            <div style={{ marginTop: "1.25rem", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              <Link href="/office/login" className="btn" style={{ textAlign: "center" }}>
                Return to office sign-in
              </Link>
              <button
                type="button"
                className="link"
                onClick={() => {
                  setSubmitted(false);
                  setError(null);
                }}
                style={{
                  background: "none",
                  border: 0,
                  color: "var(--accent)",
                  cursor: "pointer",
                  textDecoration: "underline",
                  fontSize: "0.85rem",
                  padding: "0.25rem",
                }}
              >
                Send another link or change email
              </button>
            </div>
          </div>
        ) : (
          <form className="card" onSubmit={submit} noValidate>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <label htmlFor="email">Office email</label>
              <Tooltip content="Enter the email associated with your Kiran DMS office account">
                <span
                  style={{
                    fontSize: "0.8rem",
                    color: "var(--muted)",
                    cursor: "help",
                    textDecoration: "underline dotted",
                  }}
                >
                  Help
                </span>
              </Tooltip>
            </div>
            <input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="manager@kiran.example"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />

            <Tooltip content="Send verified email password reset link" position="bottom" fullWidth>
              <button type="submit" disabled={busy}>
                {busy ? "Sending reset link…" : "Send reset link"}
              </button>
            </Tooltip>

            {error && (
              <p className="error" role="alert" style={{ marginTop: "0.75rem", fontSize: "0.9rem" }}>
                {error}
              </p>
            )}
          </form>
        )}

        <div style={{ textAlign: "center", marginTop: "1rem" }}>
          <Link
            href="/office/login"
            style={{
              fontSize: "0.875rem",
              color: "var(--accent)",
              textDecoration: "underline",
            }}
          >
            ← Back to office sign-in
          </Link>
        </div>
      </main>
    </>
  );
}
