"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useNotice } from "@/components/notice";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useCodeResend } from "@/lib/use-code-resend";

// Rep sign-in: email + 6-digit one-time code (MJ decision L-0101; replaces phone + SMS OTP, which
// needs an SMS provider). The device gate still binds the rep to one approved phone (SEC-03).
// shouldCreateUser is false: every account is created by the owner (H-15).
export default function RepLogin() {
  const router = useRouter();
  const { notify } = useNotice();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { resend, cooldown, busy: resending, error: resendError } = useCodeResend(email.trim().toLowerCase());

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabaseBrowser().auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: false } });
    setBusy(false);
    if (error) return setError("Could not send the code. Check the email or ask your manager.");
    setSent(true);
    notify("Code sent. Check your inbox and spam folder.");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabaseBrowser().auth.verifyOtp({ email: email.trim().toLowerCase(), token: code, type: "email" });
    setBusy(false);
    if (error) return setError("Wrong or expired code. Send a new one if it has been a while.");
    notify("Signed in. Opening your day…", { persist: true });
    router.replace("/app");
    router.refresh();
  }

  async function signInWithGoogle() {
    setBusy(true);
    setError(null);
    const { error } = await supabaseBrowser().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback?surface=field` },
    });
    if (error) {
      setBusy(false);
      setError("Could not start Google sign-in. Check the connection or use the emailed code.");
    }
  }

  return (
    <main>
      <h1>Sign in</h1>
      {!sent ? (
        <>
          <form className="card" onSubmit={send}>
          <label htmlFor="email">Email</label>
          <input id="email" type="email" inputMode="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <button type="submit" disabled={busy}>{busy ? "Sending…" : "Send code"}</button>
          </form>
          <button type="button" className="link" disabled={busy} onClick={() => void signInWithGoogle()}>
            Continue with Google
          </button>
        </>
      ) : (
        <form className="card" onSubmit={verify}>
          <p>We emailed a 6-digit code to {email.trim()}.</p>
          <p className="muted">Check your inbox and spam folder for the 6-digit code. If it does not arrive, send a new one.</p>
          <label htmlFor="code">Code</label>
          <input id="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
          <button type="submit" disabled={busy}>{busy ? "Checking…" : "Sign in"}</button>
          {/*
            AUTH-16: a delayed or deleted email is not a dead end. One extra code per 30 seconds;
            shouldCreateUser stays false, so no account can be made from the sign-in page.
          */}
          <button
            type="button"
            className="link"
            disabled={busy || resending || cooldown > 0}
            onClick={() => void resend()}
          >
            {resending ? "Sending…" : cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
          </button>
          {resendError && (
            <p className="error" role="alert">
              {resendError}
            </p>
          )}
          <button type="button" className="link" disabled={busy} onClick={() => { setSent(false); setCode(""); setError(null); }}>Use a different email</button>
        </form>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </main>
  );
}