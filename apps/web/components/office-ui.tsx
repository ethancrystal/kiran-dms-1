"use client";

import Link from "next/link";
import type { HTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TableHTMLAttributes } from "react";
import { Loading } from "@/components/page-state";

/**
 * Standard Office Page Header (O1).
 * Supports back navigation, title, optional subtitle, and primary actions.
 */
export function OfficeHeader({
  title,
  subtitle,
  backHref,
  backLabel = "← Back",
  action,
  badges,
}: {
  title: string;
  subtitle?: ReactNode;
  backHref?: string;
  backLabel?: string;
  action?: ReactNode;
  badges?: ReactNode;
}) {
  return (
    <header className="office-header" style={{ marginBottom: "1.25rem" }}>
      {backHref && (
        <p style={{ marginBottom: "0.25rem" }}>
          <Link href={backHref}>{backLabel}</Link>
        </p>
      )}
      <div
        style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "0.75rem" }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <h1 style={{ margin: 0 }}>{title}</h1>
            {badges}
          </div>
          {subtitle && (
            <p className="muted" style={{ margin: "0.25rem 0 0 0" }}>
              {subtitle}
            </p>
          )}
        </div>
        {action && <div className="office-header-actions">{action}</div>}
      </div>
    </header>
  );
}

export interface MetricCardProps {
  label: string;
  value: ReactNode;
  subtext?: ReactNode;
  variant?: "default" | "alert" | "warning" | "success";
  href?: string;
  testId?: string;
}

/**
 * Metric summary card for KPI statistics, exposure, and queues.
 */
export function MetricCard({ label, value, subtext, variant = "default", href, testId }: MetricCardProps) {
  const content = (
    <div
      className={`metric-card ${variant !== "default" ? `metric-${variant}` : ""}`}
      data-testid={testId}
      style={{
        border: "1px solid var(--border, #e5e7eb)",
        borderRadius: "8px",
        padding: "1rem",
        backgroundColor: variant === "alert" ? "var(--error-bg, #fef2f2)" : "var(--card-bg, #ffffff)",
      }}
    >
      <div className="muted small" style={{ fontSize: "0.85rem", marginBottom: "0.25rem" }}>
        {label}
      </div>
      <div style={{ fontSize: "1.5rem", fontWeight: 700, color: variant === "alert" ? "var(--error, #b91c1c)" : "inherit" }}>
        {value}
      </div>
      {subtext && (
        <div className="muted small" style={{ marginTop: "0.25rem", fontSize: "0.8rem" }}>
          {subtext}
        </div>
      )}
    </div>
  );

  if (href) {
    return (
      <Link href={href} style={{ textDecoration: "none", color: "inherit" }}>
        {content}
      </Link>
    );
  }

  return content;
}

/**
 * Responsive grid wrapper for MetricCards.
 */
export function MetricGrid({ children, columns = 4 }: { children: ReactNode; columns?: 2 | 3 | 4 | 5 }) {
  return (
    <div
      className="metric-grid"
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(auto-fit, minmax(200px, 1fr))`,
        gap: "1rem",
        marginBottom: "1.5rem",
      }}
    >
      {children}
    </div>
  );
}

export interface Column<T> {
  key: string;
  header: ReactNode;
  align?: "left" | "right" | "center";
  render: (item: T, index: number) => ReactNode;
}

/**
 * Reusable Accessible Data Table (O1).
 * Features table-wrap container, semantic markup, empty/loading/error integration.
 */
export function DataTable<T>({
  columns,
  data,
  keyExtractor,
  loading = false,
  error = null,
  emptyMessage = "No records found.",
  caption,
  className,
  ...props
}: {
  columns: Column<T>[];
  data: T[];
  keyExtractor: (item: T, index: number) => string | number;
  loading?: boolean;
  error?: string | null;
  emptyMessage?: ReactNode;
  caption?: string;
} & TableHTMLAttributes<HTMLTableElement>) {
  if (loading) {
    return <Loading />;
  }

  if (error) {
    return (
      <p className="error" role="alert">
        {error}
      </p>
    );
  }

  if (!data || data.length === 0) {
    return <p className="muted">{emptyMessage}</p>;
  }

  return (
    <div className="table-wrap">
      <table className={className} {...props}>
        {caption && <caption>{caption}</caption>}
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.key} scope="col" style={{ textAlign: col.align || "left" }}>
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((item, idx) => (
            <tr key={keyExtractor(item, idx)}>
              {columns.map((col) => (
                <td key={col.key} style={{ textAlign: col.align || "left" }}>
                  {col.render(item, idx)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Standard filter bar for Office workspace listing and audit screens.
 */
export function FilterBar({
  children,
  onReset,
  resetLabel = "Clear filters",
}: {
  children: ReactNode;
  onReset?: () => void;
  resetLabel?: string;
}) {
  return (
    <div
      className="filter-bar"
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: "0.75rem",
        marginBottom: "1rem",
        padding: "0.75rem",
        background: "var(--filter-bg, #f9fafb)",
        borderRadius: "6px",
      }}
    >
      {children}
      {onReset && (
        <button type="button" onClick={onReset} className="inline link" style={{ marginLeft: "auto" }}>
          {resetLabel}
        </button>
      )}
    </div>
  );
}

/**
 * Filter select input.
 */
export function FilterSelect({
  id,
  label,
  value,
  onChange,
  options,
  ...props
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
} & Omit<SelectHTMLAttributes<HTMLSelectElement>, "onChange" | "value">) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
      <label htmlFor={id} className="small muted">
        {label}:
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} {...props}>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * Filter search input with explicit type and accessibility attributes.
 */
export function FilterSearch({
  id,
  label = "Search",
  placeholder = "Search...",
  value,
  onChange,
  ...props
}: {
  id: string;
  label?: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value">) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
      <label htmlFor={id} className="small muted">
        {label}:
      </label>
      <input
        id={id}
        type="search"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        {...props}
      />
    </div>
  );
}

export type OfficeViewState<T> =
  | { kind: "loading" }
  | { kind: "denied"; message?: string }
  | { kind: "error"; message: string }
  | { kind: "empty"; message?: string }
  | { kind: "ready"; data: T };

/**
 * Canonical 5-states handler for Desktop Office screens.
 */
export function OfficeFiveState<T>({
  state,
  loadingLabel = "Loading data…",
  defaultEmpty = "No records found.",
  defaultDenied = "You do not have permission to view this office resource.",
  render,
}: {
  state: OfficeViewState<T>;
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
