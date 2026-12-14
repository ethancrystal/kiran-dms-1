"use client";
import { useEffect, useState } from "react";
import { RepMonth } from "@/components/rep-month";
import { RepSignOut } from "@/components/rep-sign-out";
import { deviceId, ensureDeviceRegistered, supabaseBrowser } from "@/lib/supabase/browser";
import { Loading } from "@/components/page-state";

type Session = {
  full_name: string;
  role: "owner" | "manager" | "rep";
  status: "active" | "suspended" | "offboarded";
  device_status: "pending" | "approved" | "revoked" | null;
};

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "unregistered"; code: string }
  | { kind: "office" }
  | { kind: "salon" }
  | { kind: "ready"; session: Session };

// Rep home. On first open it registers this phone (SEC-03). Until an office user approves
// it, the database shows this session no rows and refuses every action
// (app.rep_device_ok); app.my_session() is the one call that still answers, so the rep
// can see why.
export default function RepHome() {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    (async () => {
      // Always take the client fresh from supabaseBrowser(): it is rebuilt after a rotation.
      const { data: { user } } = await supabaseBrowser().auth.getUser();
      if (!user) return setState({ kind: "error", message: "Not signed in." });

      const idUsed = deviceId();
      const first = await supabaseBrowser().schema("app").rpc("my_session");
      const s0 = first.data as Session | null;
      if (first.error) return setState({ kind: "error", message: "Could not load your session." });
      if (!s0) {
        // AUTH-07 (P1-30): a salon's login is not "not set up"; it belongs in the salon portal.
        const salon = await supabaseBrowser().schema("app").rpc("salon_me");
        if (!salon.error && salon.data) return setState({ kind: "salon" });
        return setState({ kind: "unregistered", code: user.id });
      }
      if (s0.status !== "active") {
        return setState({ kind: "error", message: "Your account is not active. Contact your manager." });
      }
      if (s0.role !== "rep") {
        return setState({ kind: "office" });
      }
      if (!s0.device_status || s0.device_status === "revoked") {
        // A revoked id is dead for good (migration 0006): a fresh one is generated and
        // registered once, even if this effect runs twice or two tabs are open.
        const reg = await ensureDeviceRegistered(s0.device_status, idUsed);
        if (reg.error) return setState({ kind: "error", message: "Could not register this phone." });
      }
      const again = await supabaseBrowser().schema("app").rpc("my_session");
      if (again.error || !again.data) return setState({ kind: "error", message: "Could not load your session." });
      setState({ kind: "ready", session: again.data as Session });
    })();
  }, []);

  return (
    <main>
      <h1>Today</h1>
      {state.kind === "loading" && <Loading />}
      {state.kind === "error" && <p className="error" role="alert">{state.message}</p>}
      {state.kind === "salon" && (
        <div className="card">
          <p className="error" role="alert">
            This is a salon&apos;s login, not a rep&apos;s. Your account is in the salon portal.
          </p>
          <p>
            <a className="btn" href="/salon">
              Open the salon portal
            </a>
          </p>
        </div>
      )}
      {state.kind === "office" && (
        <div className="card">
          <p className="error" role="alert">
            This is an office login, not a rep&apos;s. The rep app does not register a phone for it.
          </p>
          <p>
            <a className="btn" href="/office/login">
              Open the office portal
            </a>
          </p>
        </div>
      )}
      {state.kind === "unregistered" && (
        <div className="card">
          <p className="error" role="alert">
            Your account is not set up yet. Give this sign-in code to the owner:
          </p>
          <p>
            <code data-testid="signin-code">{state.code}</code>
          </p>
        </div>
      )}
      {state.kind === "ready" && (
        <div className="card">
          <p>Salaam, {state.session.full_name}.</p>
          {state.session.device_status === "approved" ? (
            <p className="ok">This phone is approved.</p>
          ) : (
            <p className="error">
              This phone is waiting for your manager&apos;s approval. You can&apos;t take orders or payments until it is approved.
            </p>
          )}
        </div>
      )}
      {state.kind === "ready" && state.session.device_status === "approved" && <RepMonth />}
      {state.kind === "ready" && state.session.device_status === "approved" && (
        <div className="link-grid">
          <a className="link-card primary" href="/app/day">
            <span className="link-title">Start your day</span>
            <span className="link-sub muted small">Check in, then open today&apos;s route.</span>
          </a>
          <a className="link-card" href="/app/order-notes">
            <span className="link-title">Order Notes</span>
            <span className="link-sub muted small">Note a price or an offer a salon asks for.</span>
          </a>
          <a className="link-card" href="/app/cards">
            <span className="link-title">My cards</span>
            <span className="link-sub muted small">Propose stock and record goods-in.</span>
          </a>
          <a className="link-card" href="/app/orders">
            <span className="link-title">Orders</span>
            <span className="link-sub muted small">Your submitted orders and their status.</span>
          </a>
          <a className="link-card" href="/app/route">
            <span className="link-title">My route</span>
            <span className="link-sub muted small">Today&apos;s stops in visit order.</span>
          </a>
          <a className="link-card" href="/app/commission">
            <span className="link-title">My commission</span>
            <span className="link-sub muted small">What you have earned this month.</span>
          </a>
          <a className="link-card" href="/app/salons">
            <span className="link-title">My salons</span>
            <span className="link-sub muted small">Balances, contacts and duplicate phones.</span>
          </a>
          <a className="link-card" href="/app/account">
            <span className="link-title">My account</span>
            <span className="link-sub muted small">Codes, change email, sign out.</span>
          </a>
          <a className="link-card" href="/app/outbox">
            <span className="link-title">Waiting to send</span>
            <span className="link-sub muted small">Saved on this phone until it can send.</span>
          </a>
        </div>
      )}
      {state.kind !== "loading" && (
        <p>
          {/* REP-11 (P1-30): sign out on a phone that is handed on, or from a message this page shows.
              P1-09: the same button as every rep page, so the phone's outbox is wiped here too. */}
          <RepSignOut />
        </p>
      )}
    </main>
  );
}