"use client";
/** Cooldown and polite feedback for a second one-time code (audit F12). No new account is made here. */
import { useCallback, useEffect, useState } from "react";
import { useNotice } from "@/components/notice";
import { supabaseBrowser } from "@/lib/supabase/browser";

export const RESEND_COOLDOWN_SECONDS = 30;

/** Seconds left on a cooldown that began at startedAt; pure so the countdown can be tested. */
export function remainingCooldown(startedAt: number, now: number, seconds = RESEND_COOLDOWN_SECONDS): number {
  return Math.max(0, Math.ceil(seconds - Math.max(0, now - startedAt) / 1000));
}

export function useCodeResend(email: string, shouldCreateUser = false) {
  const { notify } = useNotice();
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (startedAt === null) return;
    const tick = () => setCooldown(remainingCooldown(startedAt, Date.now()));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  const resend = useCallback(async () => {
    if (busy || cooldown > 0) return;
    setBusy(true);
    setError(null);
    const { error: refused } = await supabaseBrowser().auth.signInWithOtp({
      email,
      options: { shouldCreateUser },
    });
    setBusy(false);
    if (refused) {
      setError("Could not send another code. Wait a moment and try again.");
      return;
    }
    const now = Date.now();
    setStartedAt(now);
    setCooldown(RESEND_COOLDOWN_SECONDS);
    notify("A new code is on its way. Check your inbox.");
  }, [busy, cooldown, email, notify, shouldCreateUser]);

  return { resend, cooldown, busy, error, clearError: () => setError(null) };
}
