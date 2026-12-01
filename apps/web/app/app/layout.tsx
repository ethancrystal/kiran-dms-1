"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { OfflineIndicator } from "@/components/OfflineIndicator";
import { Loading } from "@/components/page-state";
import { PageTitle } from "@/components/page-title";
import { RepBottomNav } from "@/components/rep-bottom-nav";
import { RepRadialHud } from "@/components/rep-radial-hud";
import { RepSignOut } from "@/components/rep-sign-out";
import { SurfaceHeader } from "@/components/surface-header";
import { heldSession, startSync } from "@/lib/outbox";
import { type Asked, checkAccount, type Gate, readGateMemory, writeGateMemory } from "@/lib/outbox/gate";
import { rpc, type Session } from "@/lib/rpc";
import { supabaseBrowser } from "@/lib/supabase/browser";

// Today (/app) registers the phone and explains its own state; the sign-in page needs no session.
const UNGATED = new Set(["/app", "/app/login"]);
// The outbox page reads only what this phone holds and has to open with no signal (P1-09). With
// signal it is gated like every other page. It opens unchecked only when the request got no answer
// at all (a busy server is an answer), a session is held on this phone (also one that ran out while
// there was no signal and is still stored), and the server's last answer to this phone for that login
// was "allowed" (lib/outbox/gate.ts). What the browser says about being online is not asked: the
// request is always made.
const OPENS_WITHOUT_SIGNAL = new Set(["/app/outbox"]);

/**
 * Asks app.my_session, and app.salon_me when there is no staff profile. A failure is handed on, not
 * thrown. With `token` the question is sent as that session, whatever the client would send by
 * itself, so the answer is about the login it is remembered for.
 */
const ask = async (token: string | null): Promise<Asked> => {
  const call = supabaseBrowser().schema("app").rpc("my_session");
  const { data, error, status } = await (token ? call.setHeader("Authorization", `Bearer ${token}`) : call);
  if (error) return { kind: "failed", error: { ...error, status } };
  const session = (data as Session | null) ?? null;
  return { kind: "answered", session, salon: session ? false : Boolean(await rpc<unknown>("salon_me")) };
};

// REP-04 (P1-30). Every rep page except Today and sign-in asks app.my_session first (the one call that
// still answers on an unapproved phone or a suspended account) and, when the rep cannot work, says why
// instead of the empty lists the database's filters would show ("Your bag is empty" on a pending phone).
// Convenience only: every read and write is decided again by the database (app.self_ok, RLS).
export default function RepPages({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const open = UNGATED.has(path);
  const [gate, setGate] = useState<Gate>({ kind: "checking" });

  useEffect(() => {
    if (open) return;
    let live = true;
    const check = async () => {
      try {
        const { gate: next, remember } = await checkAccount({
          held: heldSession,
          ask,
          opensWithoutSignal: OPENS_WITHOUT_SIGNAL.has(path),
          memory: readGateMemory(window.localStorage),
        });
        if (remember) writeGateMemory(window.localStorage, remember);
        if (live) setGate(next);
      } catch (e) {
        if (live) setGate({ kind: "error", message: (e as Error).message });
      }
    };
    void check();
    return () => {
      live = false;
    };
  }, [open, path]);

  useEffect(() => {
    if (path === "/app/login") return;
    if (!open && gate.kind !== "ok") return;
    return startSync();
  }, [path, open, gate.kind]);

  if (open || gate.kind === "ok")
    return (
      <div className={path === "/app/login" ? "rep-auth-surface" : "rep-surface"}>
        <PageTitle />
        <SurfaceHeader />
        {path !== "/app/login" && <OfflineIndicator />}
        {children}
        {path !== "/app/login" && <RepBottomNav />}
        {path !== "/app/login" && <RepRadialHud />}
      </div>
    );
  if (gate.kind === "checking")
    return (
      <div className="rep-surface">
        <main>
          <PageTitle />
          <Loading />
        </main>
      </div>
    );
  return (
    <div className="rep-surface">
      <main>
        <PageTitle />
        <p>
          <a href="/app">← Today</a>
        </p>
        <p className="error" role="alert" data-testid="rep-gate">
          {gate.message}
        </p>
        {gate.kind === "stop" && gate.salon && (
          <p>
            <a className="btn" href="/salon">
              Open the salon portal
            </a>
          </p>
        )}
        <p>
          <RepSignOut />
        </p>
      </main>
    </div>
  );
}
