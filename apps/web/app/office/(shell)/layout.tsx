import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/brand-logo";
import { CommandPalette } from "@/components/command-palette";
import { MobileNav } from "@/components/mobile-nav";
import { OfficeNav } from "@/components/office-nav";
import { CurrentPage, PageTitle } from "@/components/page-title";
import { SurfaceHeader } from "@/components/surface-header";
import { supabaseConfigured } from "@/lib/env";
import type { OfficeRole } from "@/lib/office-nav";
import { assurance, supabaseServer } from "@/lib/supabase/server";
import { SignOut } from "./sign-out";

export const dynamic = "force-dynamic";

// The office shell (execution map, slice 1). Signed in with TOTP (SEC-02) and an active owner or
// manager profile; otherwise no office page renders. This is convenience: every read and write
// below is decided again by RLS and the app.* functions (doc 06 §2).
export default async function OfficeShell({ children }: { children: React.ReactNode }) {
  if (!supabaseConfigured) {
    return (
      <>
        <SurfaceHeader />
        <main>
          <h1>Office</h1>
          <p className="error" role="alert">
            Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.
          </p>
        </main>
      </>
    );
  }
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) redirect("/office/login");
  const { current } = await assurance();
  if (current !== "aal2") redirect("/office/mfa");

  const { data: profile, error: profileError } = await sb
    .from("user_profile")
    .select("full_name, role, status, vault_grant")
    .eq("id", user.id)
    .maybeSingle();
  // A failed read is not "no profile": say so, and show no office page.
  if (profileError) {
    // Server-side log only; the page shows a generic message so database details never reach the browser.
    console.error("office layout: profile read failed", profileError);
    return (
      <main>
        <h1>Office</h1>
        <p className="error" role="alert">
          Your profile could not be loaded. Reload the page; if it persists, sign in again.
        </p>
        <SignOut />
      </main>
    );
  }
  const office = profile && (profile.role === "owner" || profile.role === "manager") && profile.status === "active";

  if (!office) {
    return (
      <>
        <SurfaceHeader />
        <main>
          <h1>Office</h1>
          <div className="card">
            <p className="error" role="alert">
              This login has no active owner or manager profile. Ask the owner to add you.
            </p>
            <p className="muted">
              Your sign-in code: <code data-testid="signin-code">{user.id}</code>
            </p>
          </div>
          <SignOut />
        </main>
      </>
    );
  }

  return (
    <div className="office">
      <PageTitle />
      <header className="topbar">
        <BrandLogo className="topbar-brand" />
        <CurrentPage />
        <CommandPalette isOwner={profile.role === "owner"} />
        <MobileNav role={profile.role as OfficeRole} vaultGrant={profile.vault_grant === true} />
        <span className="muted who">
          {profile.full_name} · {profile.role}
        </span>
        <SignOut />
      </header>
      <div className="office-body">
        <div className="office-nav-desktop">
          <OfficeNav role={profile.role as OfficeRole} vaultGrant={profile.vault_grant === true} />
        </div>
        <main>{children}</main>
      </div>
    </div>
  );
}
