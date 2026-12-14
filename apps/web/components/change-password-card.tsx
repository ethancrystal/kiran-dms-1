"use client";
import { useState } from "react";
import { evaluatePassword, PasswordStrength } from "@/components/password-strength";
import { Tooltip } from "@/components/tooltip";
import { supabaseBrowser } from "@/lib/supabase/browser";

export function ChangePasswordCard({ onDone }: { onDone?: (message: string) => Promise<void> | void }) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const evaluation = evaluatePassword(password);
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;
  const canSubmit = evaluation.isValid && passwordsMatch && !busy;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setBusy(true);
    setError(null);
    try {
      const { error: updateError } = await supabaseBrowser().auth.updateUser({ password });
      if (updateError) {
        setError(updateError.message || "Failed to update password.");
        return;
      }
      setPassword("");
      setConfirmPassword("");
      setSuccess(true);
      await onDone?.("Password updated successfully.");
    } catch (err) {
      setError((err as Error).message || "An unexpected error occurred while updating your password.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="card"
      aria-labelledby="change-password-h"
      data-testid="settings-change-password-card"
      onSubmit={handleSubmit}
    >
      <div className="btn-row between">
        <h2 id="change-password-h" style={{ margin: 0 }}>
          Change Password
        </h2>
        <Tooltip
          content="Passwords must be at least 12 characters and include uppercase, lowercase, numbers, and symbols."
          position="left"
        >
          <span
            className="muted small"
            data-testid="settings-password-criteria-info"
            style={{ cursor: "help", textDecoration: "underline dotted" }}
          >
            Password criteria ⓘ
          </span>
        </Tooltip>
      </div>
      <p className="muted">Update your account login password. Requires 12+ characters and complexity criteria.</p>

      {success && (
        <div style={{ marginBottom: "1rem" }}>
          <Tooltip content="Your new password is now in effect for all future sign-ins." position="top">
            <span
              className="badge active badge-ok"
              data-testid="settings-password-updated-badge"
              style={{ cursor: "help", padding: "0.3rem 0.65rem", fontSize: "0.85rem" }}
            >
              ✓ Password updated successfully
            </span>
          </Tooltip>
        </div>
      )}

      <div>
        <label htmlFor="settings-new-password">New password</label>
        <input
          id="settings-new-password"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setSuccess(false);
          }}
          disabled={busy}
          placeholder="At least 12 characters"
        />
      </div>

      <div>
        <label htmlFor="settings-confirm-password">Confirm new password</label>
        <input
          id="settings-confirm-password"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
          value={confirmPassword}
          onChange={(e) => {
            setConfirmPassword(e.target.value);
            setSuccess(false);
          }}
          disabled={busy}
          placeholder="Re-enter your new password"
        />
      </div>

      <PasswordStrength password={password} confirmPassword={confirmPassword} />

      <Tooltip
        content={
          !evaluation.isValid
            ? "Meet all 5 password requirements above to enable saving."
            : !passwordsMatch
              ? "New password and confirmation must match."
              : "Click to update your password."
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
  );
}