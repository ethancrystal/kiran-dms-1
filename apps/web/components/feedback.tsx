"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

type ToastItem = { id: number; message: string; tone: "ok" | "warn" };

type FeedbackApi = {
  notifySuccess: (message: string) => void;
  notifyNotice: (message: string) => void;
};

const TOAST_EVENT = "kiran:toast";
const AUTO_HIDE_MS = 4500;
const DEDUPE_MS = 350;

const FeedbackContext = createContext<FeedbackApi>({
  notifySuccess: () => {},
  notifyNotice: () => {},
});

/** Dispatches a floating completion banner from any client component without prop-drilling. */
export function notifySuccess(message: string) {
  const clean = message.trim();
  if (!clean || typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: { message: clean, tone: "ok" as const } }));
}

export function notifyNotice(message: string) {
  const clean = message.trim();
  if (!clean || typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: { message: clean, tone: "warn" as const } }));
}

export function useFeedback() {
  return useContext(FeedbackContext);
}

/**
 * Timed inline tooltip/chip shown beside the triggering button or card heading
 * right when a mutation completes, so users scrolling deep in long forms get instant feedback.
 */
export function useCompletionTip(durationMs = 3200) {
  const [tip, setTip] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const showTip = useCallback(
    (text: string) => {
      if (timer.current) clearTimeout(timer.current);
      setTip(text);
      timer.current = setTimeout(() => setTip(null), durationMs);
    },
    [durationMs],
  );

  return { tip, showTip };
}

export function CompletionTip({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <output className="completion-tip" aria-live="polite">
      <CheckIcon /> {text}
    </output>
  );
}

/**
 * Inline status banner that also synchronizes to the floating viewport banner when rendered.
 * Preserves semantic <output className="ok"> selectors used across existing screens and tests.
 */
export function SuccessBanner({ message }: { message: string | null | undefined }) {
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (message && message !== last.current) {
      last.current = message;
      notifySuccess(message);
    } else if (!message) {
      last.current = null;
    }
  }, [message]);

  if (!message) return null;
  return (
    <output className="ok banner-inline">
      <CheckIcon /> <span>{message}</span>
    </output>
  );
}

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const lastShown = useRef<{ message: string; at: number } | null>(null);

  const push = useCallback((message: string, tone: "ok" | "warn") => {
    const now = Date.now();
    if (lastShown.current && lastShown.current.message === message && now - lastShown.current.at < DEDUPE_MS) {
      return;
    }
    lastShown.current = { message, at: now };
    const id = nextId.current++;
    setToasts((all) => [...all.slice(-2), { id, message, tone }]);
    setTimeout(() => {
      setToasts((all) => all.filter((t) => t.id !== id));
    }, AUTO_HIDE_MS);
  }, []);

  useEffect(() => {
    const onToast = (e: Event) => {
      const detail = (e as CustomEvent<{ message: string; tone?: "ok" | "warn" }>).detail;
      if (detail?.message) push(detail.message, detail.tone ?? "ok");
    };
    window.addEventListener(TOAST_EVENT, onToast);
    return () => window.removeEventListener(TOAST_EVENT, onToast);
  }, [push]);

  const api: FeedbackApi = {
    notifySuccess: (m) => push(m, "ok"),
    notifyNotice: (m) => push(m, "warn"),
  };

  return (
    <FeedbackContext.Provider value={api}>
      {children}
      {toasts.length > 0 && (
        <div className="toast-stack no-print" aria-live="polite" aria-atomic="false">
          {toasts.map((t) => (
            <output key={t.id} className={`toast toast-${t.tone}`}>
              <span className="toast-icon" aria-hidden="true">
                <CheckIcon />
              </span>
              <span className="toast-msg">{t.message}</span>
              <button
                type="button"
                className="toast-close"
                aria-label="Dismiss notification"
                onClick={() => setToasts((all) => all.filter((x) => x.id !== t.id))}
              >
                ×
              </button>
            </output>
          ))}
        </div>
      )}
    </FeedbackContext.Provider>
  );
}

function CheckIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3.2 8.4L6.4 11.5L12.8 4.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
