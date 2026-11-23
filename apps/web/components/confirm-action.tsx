"use client";

import { useEffect, useRef, useState } from "react";
import { Loading } from "@/components/page-state";

// The shortest reason a required field accepts by default; a screen whose function asks for more
// passes reasonMinLength.
const DEFAULT_REASON_MIN_LENGTH = 3;

/**
 * A button that opens an inline confirmation with a reason field, then runs `onConfirm`.
 * The database decides; a refusal is shown here, never swallowed.
 *
 * Accessibility (audit F4): the trigger stays mounted, the reason field takes focus when the form
 * opens, Escape closes the form, and focus returns to the trigger when it closes. The input is tied
 * to its error with aria-describedby.
 */
export function ConfirmAction({
  label,
  confirmLabel,
  reasonLabel = "Reason",
  reasonRequired = true,
  reasonMinLength = DEFAULT_REASON_MIN_LENGTH,
  danger = false,
  onConfirm,
}: {
  label: string;
  confirmLabel?: string;
  reasonLabel?: string;
  reasonRequired?: boolean;
  /** Shortest reason accepted when a reason is required; match the database function's own minimum. */
  reasonMinLength?: number;
  danger?: boolean;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Focus the reason field when the form opens.
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Escape closes and puts focus back on the trigger; the trigger itself stays mounted.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `close` is defined in this render and only reads state setters.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const close = () => {
    setOpen(false);
    setError(null);
    setReason("");
    // Runs after the trigger is back in the tree.
    requestAnimationFrame(() => triggerRef.current?.focus());
  };

  if (!open) {
    return (
      <button
        type="button"
        ref={triggerRef}
        className={`inline${danger ? " danger" : ""}`}
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        {label}
      </button>
    );
  }

  const inputId = "confirm-reason";
  return (
    <form
      className="confirm"
      aria-label={confirmLabel ?? label}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await onConfirm(reason.trim());
          close();
        } catch (err) {
          setError((err as Error).message);
          inputRef.current?.focus();
        } finally {
          setBusy(false);
        }
      }}
    >
      <label htmlFor={inputId}>
        {reasonLabel}
        <input
          id={inputId}
          ref={inputRef}
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            if (error) setError(null);
          }}
          required={reasonRequired}
          minLength={reasonRequired ? reasonMinLength : undefined}
          maxLength={300}
          autoComplete="off"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${inputId}-error` : undefined}
        />
      </label>
      {error ? (
        <p className="error" role="alert" id={`${inputId}-error`}>
          {error}
        </p>
      ) : null}
      <div className="row">
        <button type="submit" className={`inline${danger ? " danger" : ""}`} disabled={busy}>
          {busy ? "Saving…" : (confirmLabel ?? label)}
        </button>
        <button type="button" className="inline link" onClick={close} disabled={busy}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Loading, error and empty states shared by every list. */
export function ListState({
  loading,
  error,
  empty,
  emptyText,
}: {
  loading: boolean;
  error: string | null;
  empty: boolean;
  emptyText: string;
}) {
  if (loading) return <Loading />;
  if (error)
    return (
      <p className="error" role="alert">
        {error}
      </p>
    );
  if (empty) return <p className="muted">{emptyText}</p>;
  return null;
}
