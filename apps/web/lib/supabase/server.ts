import "server-only";
import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { EmailOtpType } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/env";

const OTP_TYPES: readonly EmailOtpType[] = ["signup", "invite", "magiclink", "recovery", "email_change", "email"];

/** Recovery callback client. Cookies are written onto the redirect response, not next/headers. */
export function supabaseCallbackClient(request: NextRequest, redirectUrl: URL, adopt: (response: NextResponse) => void) {
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        const response = NextResponse.redirect(redirectUrl);
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        adopt(response);
      },
    },
  });
}

/** A recovery link's type, or recovery when the query omits one we recognise. */
export function recoveryOtpType(type: string | null): EmailOtpType {
  if (type && (OTP_TYPES as readonly string[]).includes(type)) return type as EmailOtpType;
  return "recovery";
}

/** Supabase client for Server Components and Route Handlers, acting as the signed-in user. */
export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Called from a Server Component: the proxy refreshes the session instead.
        }
      },
    },
  });
}

export type Aal = "aal1" | "aal2" | null;

/** Current and next assurance level, read from the session (doc 06 §3). */
export async function assurance() {
  const sb = await supabaseServer();
  const { data } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  return { current: (data?.currentLevel ?? null) as Aal, next: (data?.nextLevel ?? null) as Aal };
}
