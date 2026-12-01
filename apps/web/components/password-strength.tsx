"use client";

import { Tooltip } from "@/components/tooltip";

export type PasswordRequirement = {
  id: "length" | "uppercase" | "lowercase" | "number" | "symbol";
  label: string;
  met: boolean;
};

export type PasswordEvaluation = {
  requirements: PasswordRequirement[];
  metCount: number;
  totalCount: number;
  isValid: boolean;
  scorePct: number;
  strengthLabel: "None" | "Weak" | "Moderate" | "Strong";
  strengthColor: string;
};

/**
 * Validates password complexity according to Kiran DMS policy:
 * - At least 12 characters (Kiran DMS requirement)
 * - Uppercase letter [A-Z]
 * - Lowercase letter [a-z]
 * - Number [0-9]
 * - Special character / symbol
 */
export function evaluatePassword(password: string): PasswordEvaluation {
  const requirements: PasswordRequirement[] = [
    {
      id: "length",
      label: "At least 12 characters (Kiran DMS requirement)",
      met: password.length >= 12,
    },
    {
      id: "uppercase",
      label: "At least one uppercase letter (A-Z)",
      met: /[A-Z]/.test(password),
    },
    {
      id: "lowercase",
      label: "At least one lowercase letter (a-z)",
      met: /[a-z]/.test(password),
    },
    {
      id: "number",
      label: "At least one number (0-9)",
      met: /[0-9]/.test(password),
    },
    {
      id: "symbol",
      label: "At least one special character / symbol (!@#$%...)",
      met: /[^A-Za-z0-9]/.test(password),
    },
  ];

  const metCount = requirements.filter((r) => r.met).length;
  const totalCount = requirements.length;
  const isValid = metCount === totalCount;
  const scorePct = Math.round((metCount / totalCount) * 100);

  let strengthLabel: PasswordEvaluation["strengthLabel"] = "Weak";
  let strengthColor = "var(--danger, #b42318)";

  if (password.length === 0) {
    strengthLabel = "None";
    strengthColor = "var(--muted, #6b625e)";
  } else if (metCount <= 2) {
    strengthLabel = "Weak";
    strengthColor = "var(--danger, #b42318)";
  } else if (metCount <= 4) {
    strengthLabel = "Moderate";
    strengthColor = "var(--warning, #b54708)";
  } else {
    strengthLabel = "Strong";
    strengthColor = "var(--ok, #067647)";
  }

  return {
    requirements,
    metCount,
    totalCount,
    isValid,
    scorePct,
    strengthLabel,
    strengthColor,
  };
}

export function isPasswordValid(password: string): boolean {
  return evaluatePassword(password).isValid;
}

export type PasswordStrengthProps = {
  /** The current password string to evaluate */
  password: string;
  /** Optional confirmation password to check matching status */
  confirmPassword?: string;
  /** Optional custom CSS class */
  className?: string;
};

/**
 * Real-time checklist, strength meter, and confirmation tooltip for password criteria.
 */
export function PasswordStrength({ password, confirmPassword, className = "" }: PasswordStrengthProps) {
  const { requirements, metCount, totalCount, scorePct, strengthLabel, strengthColor } = evaluatePassword(password);

  const hasConfirmation = confirmPassword !== undefined && confirmPassword.length > 0;
  const passwordsMatch = hasConfirmation && password === confirmPassword;

  return (
    <div className={`password-strength-container ${className}`.trim()} style={{ margin: "0.75rem 0" }}>
      {/* Strength Meter Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "0.35rem",
          fontSize: "0.85rem",
        }}
      >
        <span className="muted">Password strength:</span>
        <strong style={{ color: strengthColor }} data-testid="password-strength-label">
          {strengthLabel} ({metCount}/{totalCount})
        </strong>
      </div>

      {/* Visual Meter / Progress Bar */}
      <div
        role="progressbar"
        aria-valuenow={metCount}
        aria-valuemin={0}
        aria-valuemax={totalCount}
        aria-label={`Password strength: ${strengthLabel} (${metCount} of ${totalCount} requirements met)`}
        style={{
          height: "6px",
          width: "100%",
          backgroundColor: "var(--border, #e6dfdb)",
          borderRadius: "999px",
          overflow: "hidden",
        }}
      >
        <div
          data-testid="password-strength-meter-bar"
          style={{
            height: "100%",
            width: `${scorePct}%`,
            backgroundColor: strengthColor,
            transition: "width 0.2s ease, background-color 0.2s ease",
          }}
        />
      </div>

      {/* Real-time Requirements Checklist */}
      <ul
        className="plain"
        style={{
          margin: "0.6rem 0",
          fontSize: "0.85rem",
          display: "flex",
          flexDirection: "column",
          gap: "0.25rem",
        }}
        aria-label="Password requirements"
      >
        {requirements.map((req) => (
          <li
            key={req.id}
            data-testid={`pwd-req-${req.id}`}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              padding: "0.15rem 0",
              borderBottom: "none",
              color: req.met ? "var(--ok, #067647)" : "var(--muted, #6b625e)",
              transition: "color 0.15s ease",
            }}
          >
            <span
              aria-hidden="true"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: "16px",
                height: "16px",
                borderRadius: "50%",
                fontSize: "0.75rem",
                fontWeight: 700,
                backgroundColor: req.met ? "rgba(6, 118, 71, 0.15)" : "rgba(107, 98, 94, 0.15)",
                color: req.met ? "var(--ok, #067647)" : "var(--muted, #6b625e)",
              }}
            >
              {req.met ? "✓" : "•"}
            </span>
            <span style={{ fontWeight: req.met ? 500 : 400 }}>{req.label}</span>
          </li>
        ))}
      </ul>

      {/* Live Matching Confirmation */}
      {hasConfirmation && (
        <div style={{ marginTop: "0.5rem" }}>
          {passwordsMatch ? (
            <Tooltip content="Passwords match" position="top">
              <span
                className="badge active"
                data-testid="passwords-match-indicator"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.35rem",
                  cursor: "help",
                  fontSize: "0.85rem",
                  padding: "0.2rem 0.6rem",
                }}
              >
                ✓ Passwords match
              </span>
            </Tooltip>
          ) : (
            <span
              className="badge suspended"
              data-testid="passwords-mismatch-indicator"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                fontSize: "0.85rem",
                padding: "0.2rem 0.6rem",
              }}
            >
              ✕ Passwords do not match
            </span>
          )}
        </div>
      )}
    </div>
  );
}
