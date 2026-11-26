"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useNotice } from "@/components/notice";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useCodeResend } from "@/lib/use-code-resend";

const CODE_LENGTH = 6;
const DIGITS = "0123456789";
/** What the code box keeps of a paste: "12 34-56" → "123456". */
const digitsOnly = (text: string) => [...text].filter((c) => DIGITS.includes(c)).join("");

// Salon sign-in for an account that already exists: email + 6-digit code. shouldCreateUser is false:
// a salon's login is created only by its invitation link (D-39, /invite) or its own sign-up (/salon/signup).
export default function SalonLogin() {
  const router = useRouter();
  const { notify } = useNotice();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const address = () => email.trim().toLowerCase();
  const { resend, cooldown, busy: resending, error: resendError } = useCodeResend(address());

  return (
    <main>
      <h1>Salon sign-in</h1>
      {!sent ? (
        <form
          className="card"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            const { error: refused } = await supabaseBrowser().auth.signInWithOtp({
              email: address(),
              options: { shouldCreateUser: false },
            });
            setBusy(false);
            if (refused) return setError("Could not send the code. Check the email or ask the office.");
            setSent(true);
            notify("Code sent. Check your inbox and spam folder.");
          }}
        >
          <label htmlFor="email">Email</label>
          <input
            id="email"
            placeholder="you@salon.example"
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <button type="submit" disabled={busy}>
            {busy ? "Sending…" : "Send code"}
          </button>
        </form>
      ) : (
        <form
          className="card"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            const { error: refused } = await supabaseBrowser().auth.verifyOtp({ email: address(), token: code, type: "email" });
            setBusy(false);
            if (refused) return setError("Wrong or expired code. Send a new one if it has been a while.");
            notify("Signed in. Opening your salon…", { persist: true });
            router.replace("/salon");
            router.refresh();
          }}
        >
          <p>We emailed a 6-digit code to {email.trim()}.</p>
          <p className="muted">Check your inbox and spam folder for the 6-digit code. If it does not arrive, send a new one.</p>
          <label htmlFor="code">Code</label>
          <input
            id="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            minLength={CODE_LENGTH}
            maxLength={CODE_LENGTH}
            required
            value={code}
            onChange={(e) => setCode(digitsOnly(e.target.value))}
          />
          <button type="submit" disabled={busy}>
            {busy ? "Checking…" : "Sign in"}
          </button>
          {/* AUTH-16: a delayed code is not a dead end; one extra code per 30 seconds. */}
          <button type="button" className="link" disabled={busy || resending || cooldown > 0} onClick={() => void resend()}>
            {resending ? "Sending…" : cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
          </button>
          {resendError && (
            <p className="error" role="alert">
              {resendError}
            </p>
          )}
          {/* AUTH-16: a mistyped address is not a dead end; the rep sign-in and the invitation page do the same. */}
          <button
            type="button"
            className="link"
            disabled={busy}
            onClick={() => {
              setSent(false);
              setCode("");
              setError(null);
            }}
          >
            Use a different email
          </button>
        </form>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!sent && (
        <p className="muted">
          New salon?{" "}
          <Link className="link-action" href="/salon/signup">
            Sign up
          </Link>
        </p>
      )}
    </main>
  );
}
