"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Tooltip } from "@/components/tooltip";
import { supabaseBrowser } from "@/lib/supabase/browser";

// Owner / manager sign-in: email + password, then mandatory TOTP (SEC-02, doc 06 §3).
// There is no sign-up link: office accounts are created by the owner only (H-15).
function OfficeLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(() => searchParams.get("error"));
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabaseBrowser().auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) return setError("Sign-in failed. Check your email and password.");
    router.replace("/office/mfa");
  }

  return (
    <main>
      <h1>Office sign-in</h1>
      <p className="muted">Owner and manager accounts only.</p>
      <form className="card" onSubmit={submit}>
        <label htmlFor="email">Email</label>
        <input
          id="email"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: "0.5rem" }}>
          <label htmlFor="password" style={{ margin: 0, fontWeight: 600 }}>
            Password
          </label>
          <Tooltip content="Reset your password via verified email link" align="right">
            <Link
              href="/forgot-password"
              style={{ fontSize: "0.85rem", color: "var(--accent)", textDecoration: "underline", fontWeight: 600 }}
              title="Reset your password via verified email link"
            >
              Forgot password?
            </Link>
          </Tooltip>
        </div>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          minLength={12}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <button type="submit" disabled={busy}>
          {busy ? "Signing in…" : "Continue"}
        </button>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>
      <div
        className="card"
        style={{
          marginTop: "1.25rem",
          textAlign: "center",
          padding: "1.1rem 1rem",
        }}
      >
        <p style={{ margin: "0 0 0.35rem", fontWeight: 600, fontSize: "0.95rem" }}>
          Trouble signing in?
        </p>
        <p className="muted" style={{ margin: "0 0 0.75rem", fontSize: "0.85rem", lineHeight: 1.4 }}>
          Lost or forgotten your password? Authorized owners and managers can request a recovery link.
        </p>
        <Link
          href="/forgot-password"
          className="btn"
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            width: "auto",
            minWidth: "12rem",
            marginTop: 0,
            padding: "0.5rem 1.25rem",
            background: "transparent",
            color: "var(--accent)",
            border: "1.5px solid var(--accent)",
            fontWeight: 600,
            textDecoration: "none",
          }}
        >
          Reset Password
        </Link>
      </div>
    </main>
  );
}

export default function OfficeLogin() {
  return (
    <Suspense
      fallback={
        <main>
          <h1>Office sign-in</h1>
          <p className="muted">Owner and manager accounts only.</p>
        </main>
      }
    >
      <OfficeLoginForm />
    </Suspense>
  );
}
