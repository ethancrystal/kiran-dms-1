import { redirect } from "next/navigation";
import { AccountPanel } from "@/components/account-panel";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// /office/account: My Account for owner and manager. The office shell has already required an
// AAL2 session and an active owner/manager profile (layout.tsx); this page reads the signed-in
// user and renders their own security controls only.
export default async function AccountPage() {
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) redirect("/office/login");

  const { data: profile } = await sb.from("user_profile").select("full_name, role").eq("id", user.id).maybeSingle();

  return (
    <>
      <h1>My account</h1>
      <AccountPanel email={user.email ?? ""} name={profile?.full_name ?? ""} role={profile?.role ?? ""} />
    </>
  );
}
