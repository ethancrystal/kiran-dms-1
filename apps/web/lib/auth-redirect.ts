import type { Role } from "@kiran/shared";

// Harvested from kiran-dms-google (2026-11-24, P1-54). Pure mapping from a resolved session to the
// Phase 1 destination; no Supabase call, so it is testable on its own.

export type LoginSurface = "field" | "office" | "portal";

export type ResolvedSessionInput = {
  userId: string | null;
  profile: {
    role?: Role | string | null;
    status?: string | null;
  } | null;
  hasSalonMembership: boolean;
  aal: "aal1" | "aal2" | null;
};

/**
 * Resolves the canonical destination URL for a signed-in user across Kiran DMS Phase 1 surfaces:
 * - active owner / manager at AAL2 -> /office
 * - active owner / manager without AAL2 -> /office/mfa
 * - active rep -> /app
 * - user with salon membership/application -> /salon
 * Returns null if the user has no authenticated session or no recognised Phase 1 portal.
 */
export function resolveRoleRedirect(input: ResolvedSessionInput): string | null {
  if (!input.userId) return null;

  const role = input.profile?.role ?? null;

  if (role === "owner" || role === "manager") {
    // A suspended or offboarded office account still lands on the gate it is meant to hit, so the
    // office page reports the account state instead of the gate being bypassed.
    return input.aal === "aal2" ? "/office" : "/office/mfa";
  }

  if (role === "rep") return "/app";

  if (input.hasSalonMembership) return "/salon";

  return null;
}

/**
 * Where an already-signed-in visitor to a login page should be sent. An account with no profile and
 * no salon membership yet stays in its own surface's flow rather than being pushed into another.
 */
export function resolvePostLoginRedirect(input: ResolvedSessionInput, fallbackSurface: "field" | "office" | "portal"): string {
  const direct = resolveRoleRedirect(input);
  if (direct) return direct;
  if (fallbackSurface === "office") return "/office/mfa";
  if (fallbackSurface === "portal") return "/salon";
  return "/app";
}