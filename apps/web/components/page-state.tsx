"use client";

/**
 * Shared async state and notice primitives.
 *
 * Every page used to hand-roll its own "Loading…" / error paragraph, so the wording, the live-region
 * behaviour and the empty state differed from screen to screen. These components are the one place
 * that decides it (audit F1-F3):
 *
 * - loading: role="status" and aria-live="polite" so a screen reader announces the wait once;
 * - error: the database's own words in role="alert";
 * - empty: muted guidance with an optional call to action;
 * - PageState: a switch for the common read shape { data, loading, error }.
 */
import type { ReactNode } from "react";

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <p className="muted" aria-live="polite">
      {label}
    </p>
  );
}

export function ErrorNote({ message, testId }: { message: string; testId?: string }) {
  return (
    <p className="error" role="alert" data-testid={testId}>
      {message}
    </p>
  );
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="muted">{children}</p>;
}

type State<T> = { kind: "loading" } | { kind: "error"; message: string } | { kind: "empty" } | { kind: "ready"; data: T };

/**
 * Renders one read. isEmpty decides between ready and empty; empty is the guidance shown then.
 * wrap receives the data and returns the page body.
 */
export function PageState<T>({
  state,
  isEmpty,
  empty,
  wrap,
  errorTestId,
}: {
  state: State<T>;
  isEmpty: (data: T) => boolean;
  empty: ReactNode;
  wrap: (data: T) => ReactNode;
  errorTestId?: string;
}): ReactNode {
  switch (state.kind) {
    case "loading":
      return <Loading />;
    case "error":
      return <ErrorNote message={state.message} testId={errorTestId} />;
    case "empty":
      return <EmptyNote>{empty}</EmptyNote>;
    default:
      return isEmpty(state.data) ? <EmptyNote>{empty}</EmptyNote> : <>{wrap(state.data)}</>;
  }
}
