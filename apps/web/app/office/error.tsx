"use client";

import { ErrorNote } from "@/components/page-state";

// Route-level error boundary (audit F1). A render or data failure here shows one consistent,
// non-technical recovery instead of Next's default blank state. Database detail stays out of the
// browser; error.digest is a correlation id for the log, never a secret.
export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main>
      <h1>Something went wrong</h1>
      <ErrorNote message="This page could not be loaded. Reload it, or try again in a moment." testId="route-error" />
      {error.digest ? <p className="muted">Reference: {error.digest}</p> : null}
      <p>
        <button type="button" className="btn" onClick={() => reset()}>
          Try again
        </button>
      </p>
    </main>
  );
}
