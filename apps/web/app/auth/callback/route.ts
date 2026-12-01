import { createServerClient } from "@supabase/ssr";
import type { EmailOtpType } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/env";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const token_hash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const rawNext = searchParams.get("next") ?? "/change-password";
  // Safe relative redirect to prevent open redirect vulnerabilities
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/change-password";
  const errorDescription = searchParams.get("error_description") || searchParams.get("error");

  if (errorDescription) {
    const errorMsg = encodeURIComponent(errorDescription);
    return NextResponse.redirect(`${origin}/office/login?error=${errorMsg}`);
  }

  const redirectUrl = new URL(next, origin);
  let response = NextResponse.redirect(redirectUrl);

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.redirect(redirectUrl);
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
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
    const otpType: EmailOtpType = type ?? "recovery";
    const { error } = await supabase.auth.verifyOtp({
      token_hash,
      type: otpType,
    });
    if (!error) {
      return response;
    }
    const msg = encodeURIComponent(error.message || "Invalid or expired password reset link");
    return NextResponse.redirect(`${origin}/office/login?error=${msg}`);
  }

  return NextResponse.redirect(`${origin}/office/login?error=${encodeURIComponent("Missing authorization code or token")}`);
}
