"use client";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import posthog from "posthog-js";
import type { ReactNode } from "react";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";
/**
 * One polite notice channel for all three surfaces (audit F8). A save, a refusal or a background
 * refresh calls notify(); a single live region announces it. Messages marked persist survive the
 * redirect they precede, so a write that lands on another page still reports what happened.
 */

export type NoticeTone = "success" | "error" | "info";
type Notice = { id: number; message: string; tone: NoticeTone };
type NotifyOptions = { tone?: NoticeTone; persist?: boolean };
type NoticeApi = { notify: (message: string, options?: NotifyOptions) => void; dismiss: (id: number) => void };

const PENDING_KEY = "kiran.notice.pending";
const VISIBLE_MS = 8000;
const NoticeContext = createContext<NoticeApi | null>(null);
const TONES: NoticeTone[] = ["success", "error", "info"];

function readPending(): Notice | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(PENDING_KEY);
    const parsed = JSON.parse(raw) as { message?: unknown; tone?: unknown };
    if (typeof parsed.message !== "string" || !parsed.message.trim()) return null;
    return {
      id: -1,
      message: parsed.message,
      tone: TONES.includes(parsed.tone as NoticeTone) ? (parsed.tone as NoticeTone) : "success",
    };
  } catch {
    return null;
  }
}

export function NoticeProvider({ children }: { children: ReactNode }) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const nextId = useRef(0);
  const timers = useRef<number[]>([]);

  const push = useCallback((message: string, tone: NoticeTone) => {
    if (!message.trim()) return;
    const id = nextId.current++;
    setNotices((current) => [...current, { id, message, tone }]);
    timers.current.push(window.setTimeout(() => setNotices((current) => current.filter((n) => n.id !== id)), VISIBLE_MS));
  }, []);

  useEffect(() => {
    const pending = readPending();
    if (pending) push(pending.message, pending.tone);
    return () => {
      for (const timer of timers.current) window.clearTimeout(timer);
      timers.current = [];
    };
  }, [push]);

  useEffect(() => {
    let identifiedUserId: string | null = null;
    const identify = (user: { id: string; email?: string | null }) => {
      if (identifiedUserId === user.id) return;
      if (identifiedUserId) posthog.reset();
      posthog.identify(user.id, user.email ? { email: user.email } : {});
      identifiedUserId = user.id;
    };
    const auth = supabaseBrowser().auth;
    const { data } = auth.onAuthStateChange((event: AuthChangeEvent, session: Session | null) => {
      if (event === "SIGNED_OUT") {
        posthog.reset();
        identifiedUserId = null;
      } else if (session?.user && (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "USER_UPDATED")) {
        identify(session.user);
      }
    });

    void auth.getSession().then(({ data: { session } }: { data: { session: Session | null } }) => {
      if (session?.user) identify(session.user);
    });

    return () => data.subscription.unsubscribe();
  }, []);

  const notify = useCallback(
    (message: string, options: NotifyOptions = {}) => {
      const tone = options.tone ?? "success";
      if (options.persist) {
        try {
          window.sessionStorage.setItem(PENDING_KEY, JSON.stringify({ message, tone }));
        } catch {
          // Storage can be blocked; the current page still shows the notice.
        }
      }
      push(message, tone);
    },
    [push],
  );

  const dismiss = useCallback((id: number) => setNotices((current) => current.filter((n) => n.id !== id)), []);
  const value: NoticeApi = { notify, dismiss };

  return (
    <NoticeContext.Provider value={value}>
      {children}
      <output className="notices" aria-live="polite" aria-atomic="false" data-testid="notices">
        {notices.map((n) => (
          <div key={n.id} className={`notice ${n.tone}`} data-testid="notice" data-tone={n.tone}>
            <span>{n.message}</span>
            <button type="button" className="inline link notice-close" aria-label="Dismiss notice" onClick={() => dismiss(n.id)}>
              ×
            </button>
          </div>
        ))}
      </output>
    </NoticeContext.Provider>
  );
}

export function useNotice(): NoticeApi {
  const api = useContext(NoticeContext);
  if (!api) throw new Error("useNotice must be used inside NoticeProvider");
  return api;
}

/**
 * Inline result of a mutation that stays on the page. Same polite announcement as the toast, but in
 * the flow of the page rather than fixed to the corner. Drop-in replacement for `<output className="ok">`.
 */
export function Notice({ children, tone = "success", testId }: { children: ReactNode; tone?: NoticeTone; testId?: string }) {
  if (!children) return null;
  const cls = tone === "error" ? "error" : tone === "info" ? "muted" : "ok";
  return (
    <output className={cls} aria-live="polite" data-testid={testId ?? "inline-notice"}>
      {children}
    </output>
  );
}