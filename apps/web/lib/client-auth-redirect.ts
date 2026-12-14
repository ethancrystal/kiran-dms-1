"use client";
import { resolvePostLoginRedirect, resolveRoleRedirect, type LoginSurface } from "./auth-redirect";
import { supabaseBrowser } from "./supabase/browser";

async function resolveProfile() {
  const sb = supabaseBrowser();
  const [sessionResult, profileResult, salonResult, aalResult] = await Promise.all([
    sb.auth.getSession(),
    sb.schema("app").rpc("my_session"),
    sb.schema("app").rpc("salon_me"),
    sb.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);

  return {
    userId: sessionResult.data.session?.user?.id ?? null,
    profile: (!profileResult.error ? profileResult.data : null) as { role?: string; status?: string } | null,
    hasSalonMembership: Boolean(!salonResult.error && salonResult.data),
    aal: (aalResult.data?.currentLevel as "aal1" | "aal2" | null) ?? null,
  };
}

/** Resolve a signed-in user to the correct product surface using the central session/profile. */
export async function detectSignedInRedirect(_surface?: LoginSurface): Promise<string | null> {
  try {
    return resolveRoleRedirect(await resolveProfile());
  } catch {
    return null;
  }
}

/** Destination after a code, one-time code or Google sign-in completes. */
export async function detectPostLoginRedirect(surface: LoginSurface | "shop"): Promise<string> {
  const fallback = surface === "shop" ? "portal" : surface;
  try {
    return resolvePostLoginRedirect(await resolveProfile(), fallback);
  } catch {
    return resolvePostLoginRedirect(
      { userId: "fallback", profile: null, hasSalonMembership: false, aal: null },
      fallback,
    );
  }
}