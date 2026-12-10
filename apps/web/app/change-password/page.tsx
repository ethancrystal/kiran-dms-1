"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { evaluatePassword, PasswordStrength } from "@/components/password-strength";
import { SurfaceHeader } from "@/components/surface-header";
import { Tooltip } from "@/components/tooltip";
import { supabaseBrowser } from "@/lib/supabase/browser";

export default function ChangePasswordPage() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const evaluation = evaluatePassword(password);
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;
  const canSubmit = evaluation.isValid && passwordsMatch && !busy;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;

    setBusy(true);
    setError(null);

    try {
      const { error: updateError } = await supabaseBrowser().auth.updateUser({ password });
      if (updateError) {
        setError(updateError.message || "Failed to update password. Please check your reset link or session.");
        return;
      }
      setSuccess(true);
    } catch (err) {
      setError((err as Error).message || "An unexpected error occurred while updating your password.");
    } finally {
      setBusy(false);
    }
  }

  if (success) {
    return (
      <>
        <SurfaceHeader />
        <main>
          <h1>Change Password</h1>
          <div className="card" role="status" data-testid="change-password-success-card">
            <h2
              style={{
                color: "var(--ok, #067647)",
                margin: "0 0 0.5rem 0",
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
              }}
            >
              ✓ Password Updated
            </h2>
            <p>Your password has been successfully updated. You can now use your new password to sign in.</p>

            <div style={{ margin: "1rem 0" }}>
              <Tooltip content="Your credentials have been securely saved and verified." position="top">
                <span
                  className="badge active"
                  data-testid="password-saved-confirmation-badge"
                  style={{ cursor: "help", padding: "0.3rem 0.65rem", fontSize: "0.85rem" }}
                >
                  ✓ Credentials Active
                </span>
              </Tooltip>
            </div>

            <Link href="/office/login" className="btn" style={{ display: "block", textDecoration: "none", textAlign: "center" }}>
              Return to Office Sign-in
            </Link>
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      <SurfaceHeader />
      <main>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap" }}>
          <h1>Change Password</h1>
          <Tooltip
            content="Kiran DMS requires strong credentials: at least 12 characters, uppercase, lowercase, numbers, and symbols."
            position="left"
          >
            <span
              className="muted"
              data-testid="security-requirements-info"
              style={{ cursor: "help", fontSize: "0.85rem", textDecoration: "underline dotted" }}
            >
              Security requirements ⓘ
            </span>
          </Tooltip>
        </div>

        <p className="muted">Set a secure password for your Kiran DMS account.</p>

        <form className="card" onSubmit={handleSubmit}>
          <label htmlFor="new-password">New password</label>
          <input
            id="new-password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={busy}
            placeholder="At least 12 characters"
          />

          <label htmlFor="confirm-password">Confirm new password</label>
          <input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            disabled={busy}
            placeholder="Re-enter your new password"
          />

          <PasswordStrength password={password} confirmPassword={confirmPassword} />

          <Tooltip
            content={
              !evaluation.isValid
                ? "Fulfill all 5 password criteria above before submitting."
                : !passwordsMatch
                  ? "Passwords must match before submitting."
                  : "Click to submit your updated password."
            }
            fullWidth
            position="top"
          >
            <button type="submit" disabled={!canSubmit}>
              {busy ? "Updating password…" : "Update Password"}
            </button>
          </Tooltip>

          {error && (
            <p className="error" role="alert" style={{ marginTop: "0.75rem" }}>
              {error}
            </p>
          )}
        </form>
      </main>
    </>
  );
}
