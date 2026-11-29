"use client";

import Link from "next/link";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";
import { Loading } from "@/components/page-state";

export type ButtonVariant = "primary" | "secondary" | "danger" | "link" | "inline";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  busy?: boolean;
  busyLabel?: string;
  children: ReactNode;
}

/**
 * Mobile-first accessible button for Rep PWA and forms (F3).
 * Always renders an explicit type attribute (defaulting to "button" or "submit").
 */
export function Button({
  type = "button",
  variant,
  busy = false,
  busyLabel = "Saving…",
  disabled,
  className,
  children,
  ...props
}: ButtonProps) {
  const classes = [
    className,
    variant === "primary" ? "btn primary" : undefined,
    variant === "danger" ? "inline danger" : undefined,
    variant === "link" ? "inline link" : undefined,
    variant === "inline" ? "inline" : undefined,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button type={type} disabled={disabled || busy} aria-busy={busy || undefined} className={classes || undefined} {...props}>
      {busy ? busyLabel : children}
    </button>
  );
}

/**
 * Clean field wrapper pairing label, input, optional hint, and accessible error message.
 */
export function FormField({
  id,
  label,
  hint,
  error,
  required,
  children,
}: {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  required?: boolean;
  children: ReactNode;
}) {
  const errorId = error ? `${id}-error` : undefined;
  const hintId = hint ? `${id}-hint` : undefined;

  return (
    <div className="form-field">
      <label htmlFor={id}>
        {label}
        {required && <span aria-hidden="true"> *</span>}
      </label>
      {hint && (
        <p id={hintId} className="muted small">
          {hint}
        </p>
      )}
      {children}
      {error && (
        <p id={errorId} className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export interface MoneyInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> {
  id: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
}

/**
 * Dedicated decimal input for Rupee amounts with mobile keypad optimization.
 */
export function MoneyInput({ id, value, onChange, error, disabled, className, ...props }: MoneyInputProps) {
  return (
    <input
      id={id}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      maxLength={12}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      aria-invalid={Boolean(error)}
      aria-describedby={error ? `${id}-error` : undefined}
      className={className}
      placeholder="0.00"
      {...props}
    />
  );
}

/**
 * Header component for Rep PWA pages with back link and title.
 */
export function RepPageHeader({
  title,
  backHref = "/app",
  backLabel = "← Today",
  subtitle,
  action,
}: {
  title: string;
  backHref?: string;
  backLabel?: string;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="rep-page-header">
      <p>
        <Link href={backHref}>{backLabel}</Link>
      </p>
      <div className="rep-header-main">
        <h1>{title}</h1>
        {action}
      </div>
      {subtitle && <p className="muted">{subtitle}</p>}
    </header>
  );
}

export type ViewState<T> =
  | { kind: "loading" }
  | { kind: "denied"; message?: string }
  | { kind: "error"; message: string }
  | { kind: "empty"; message?: string }
  | { kind: "ready"; data: T };

/**
 * Universal 5-states handler for Rep PWA views.
 */
export function FiveStateView<T>({
  state,
  loadingLabel = "Loading…",
  defaultEmpty = "No records found.",
  defaultDenied = "You do not have permission to view this page.",
  render,
}: {
  state: ViewState<T>;
  loadingLabel?: string;
  defaultEmpty?: ReactNode;
  defaultDenied?: ReactNode;
  render: (data: T) => ReactNode;
}): ReactNode {
  switch (state.kind) {
    case "loading":
      return <Loading label={loadingLabel} />;
    case "denied":
      return (
        <p className="error" role="alert">
          {state.message || defaultDenied}
        </p>
      );
    case "error":
      return (
        <p className="error" role="alert">
          {state.message}
        </p>
      );
    case "empty":
      return <p className="muted">{state.message || defaultEmpty}</p>;
    case "ready":
      return render(state.data);
  }
}
