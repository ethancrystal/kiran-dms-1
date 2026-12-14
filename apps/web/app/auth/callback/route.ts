import { type NextRequest, NextResponse } from "next/server";
import { resolvePostLoginRedirect } from "@/lib/auth-redirect";
import { safeRelativePath } from "@/lib/safe-relative-path";
import { recoveryOtpType, supabaseCallbackClient } from "@/lib/supabase/server";

// Behind Railway's proxy request.url may carry a bind address. Never trust forwarded headers.
function publicOrigin(request: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL;
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // Fall back to the request origin when the configured value is invalid.
    }
  }
  return new URL(request.url).origin;
}

type LoginSurface = "field" | "office" | "portal";

function safeSurface(raw: string | null): LoginSurface | null {
  if (raw === "field" || raw === "office" || raw === "portal") return raw;
  return null;
}

function loginPath(surface: LoginSurface): string {
  if (surface === "office") return "/office/login";
  if (surface === "field") return "/app/login";
  return "/salon/login";
}

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const origin = publicOrigin(request);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const rawNext = searchParams.get("next");
  const surface = safeSurface(searchParams.get("surface"));
  const next = safeRelativePath(rawNext, "/change-password");
  const initialPath = surface ? loginPath(surface) : next;
  const errorDescription = searchParams.get("error_description") || searchParams.get("error");

  if (errorDescription) {
    const target = new URL(surface ? loginPath(surface) : "/office/login", origin);
    target.searchParams.set("error", errorDescription);
    return NextResponse.redirect(target);
  }

  const redirectUrl = new URL(initialPath, origin);
  let response = NextResponse.redirect(redirectUrl);
  const supabase = supabaseCallbackClient(request, redirectUrl, (nextResponse) => {
    response = nextResponse;
  });

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      const target = new URL(surface ? loginPath(surface) : "/office/login", origin);
      target.searchParams.set("error", error.message || "Invalid or expired authorization link");
      return NextResponse.redirect(target);
    }

    if (surface) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        response.headers.set("Location", new URL(loginPath(surface), origin).toString());
        return response;
      }

      const [coreSession, salonResult, aalResult] = await Promise.all([
        supabase.schema("app").rpc("my_session"),
        supabase.schema("app").rpc("salon_me"),
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
      ]);

      const destination = resolvePostLoginRedirect(
        {
          userId: user.id,
          profile: coreSession.data as { role?: string; status?: string } | null,
          hasSalonMembership: Boolean(!salonResult.error && salonResult.data),
          aal: (aalResult.data?.currentLevel ?? null) as "aal1" | "aal2" | null,
        },
        surface,
      );
      // Preserve the session cookies adopted by supabaseCallbackClient while changing only the
      // post-login destination after the authoritative role/AAL lookup.
      response.headers.set("Location", new URL(destination, origin).toString());
    }
    return response;
  }

  if (tokenHash) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: recoveryOtpType(type),
    });
    if (!error) return response;

    const target = new URL("/office/login", origin);
    target.searchParams.set("error", error.message || "Invalid or expired password reset link");
    return NextResponse.redirect(target);
  }

  const target = new URL(surface ? loginPath(surface) : "/office/login", origin);
  target.searchParams.set("error", "Missing authorization code or token");
  return NextResponse.redirect(target);
}