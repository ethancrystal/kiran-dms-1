"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";

type Factor = { id: string; factor_type: string; status: string; created_at: string };

// /office/account (owner and manager). The layout already requires an AAL2 office session; this
// panel shows the actual session strength and TOTP factors from Supabase, and lets the same person
// change their own password. Nothing here grants a power: every office write is still checked by
// the app.* function and RLS.

export function AccountPanel({ email, name, role }: { email: string; name: string; role: string }) {
  const [aal, setAal] = useState<string | null>(null);
  const [factors, setFactors] = useState<Factor[]>([]);
  const [loading, setLoading] = useState(true);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const {
        data: { session },
      } = await supabaseBrowser().auth.getSession();
      if (alive) setAal(session?.aal ?? null);
      const { data, error: factorError } = await supabaseBrowser().auth.mfa.listFactors();
      if (alive && !factorError) setFactors(data?.factors ?? []);
      if (alive) setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (password.length < 12) throw new Error("Use at least 12 characters.");
      const { error } = await supabaseBrowser().auth.updateUser({ password });
      if (error) throw error;
      setPassword("");
      setNotice("Password updated.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const totp = factors.filter((f) => f.factor_type === "totp");
  const aal2 = aal === "aal2";

  return (
    <>
      <section className="card" aria-labelledby="account-profile-h">
        <h2 id="account-profile-h">Profile</h2>
        <p>
          <strong>{name || email}</strong>
        </p>
        <p className="muted">
          {email} · {role}
        </p>
      </section>

      <section className="card" aria-labelledby="account-security-h">
        <h2 id="account-security-h">Security</h2>
        <p>
          Session strength:{" "}
          <strong>{aal2 ? "AAL2 (TOTP verified)" : aal === "aal1" ? "AAL1 (not yet verified)" : "Unknown"}</strong>
        </p>
        <p className="muted">TOTP factors: {loading ? "loading…" : totp.length === 0 ? "none" : `${totp.length} enrolled`}</p>
        {!loading && totp.length === 0 && (
          <p className="error" role="alert">
            Enrol a TOTP authenticator before using the office.
          </p>
        )}
        <p>
          <a className="inline" href="/office/mfa">
            Manage two-factor authentication
          </a>
        </p>
      </section>

      <form className="card" aria-labelledby="account-password-h" onSubmit={changePassword}>
        <h2 id="account-password-h">Password</h2>
        <label htmlFor="account-password">New password (at least 12 characters)</label>
        <input
          id="account-password"
          type="password"
          value={password}
          autoComplete="new-password"
          minLength={12}
          required
          disabled={busy}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="muted" role="status">
            {notice}
          </p>
        )}
        <button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Update password"}
        </button>
      </form>
    </>
  );
}
