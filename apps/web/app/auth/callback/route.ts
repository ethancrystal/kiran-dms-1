import { type NextRequest, NextResponse } from "next/server";
import { safeRelativePath } from "@/lib/safe-relative-path";
import { recoveryOtpType, supabaseCallbackClient } from "@/lib/supabase/server";

// Behind Railway's proxy request.url carries the bind address (0.0.0.0:8080).
// Use the configured public URL; never trust client-controllable forwarded headers.
function publicOrigin(request: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL;
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // fall through to request origin
    }
  }
  return new URL(request.url).origin;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const origin = publicOrigin(request);
  const code = searchParams.get("code");
  const token_hash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const rawNext = searchParams.get("next");
  const next = safeRelativePath(rawNext, "/change-password");
  const errorDescription = searchParams.get("error_description") || searchParams.get("error");

  if (errorDescription) {
    const errorMsg = encodeURIComponent(errorDescription);
    return NextResponse.redirect(`${origin}/office/login?error=${errorMsg}`);
  }

  const redirectUrl = new URL(next, origin);
  let response = NextResponse.redirect(redirectUrl);
  const supabase = supabaseCallbackClient(request, redirectUrl, (nextResponse) => {
    response = nextResponse;
  });

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return response;
    }
    const msg = encodeURIComponent(error.message || "Invalid or expired password reset link");
    return NextResponse.redirect(`${origin}/office/login?error=${msg}`);
  }

  if (token_hash) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash,
      type: recoveryOtpType(type),
    });
    if (!error) {
      return response;
    }
    const msg = encodeURIComponent(error.message || "Invalid or expired password reset link");
    return NextResponse.redirect(`${origin}/office/login?error=${msg}`);
  }

  return NextResponse.redirect(`${origin}/office/login?error=${encodeURIComponent("Missing authorization code or token")}`);
}
