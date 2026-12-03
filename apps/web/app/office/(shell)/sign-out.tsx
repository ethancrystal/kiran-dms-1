"use client";
import { useState } from "react";
import { clearStoredDrafts } from "@/lib/outbox/use-form-draft";
import { supabaseBrowser } from "@/lib/supabase/browser";

export function SignOut() {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="inline link"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        clearStoredDrafts();
        await supabaseBrowser().auth.signOut();
        window.location.assign("/office/login");
      }}
    >
      {busy ? "Signing out…" : "Sign out"}
    </button>
  );
}
