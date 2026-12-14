"use client";

import posthog from "posthog-js";
import { useEffect } from "react";
import "./globals.css";

// Root boundary: the root layout itself failed, so this file carries the document shell.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    posthog.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body>
        <main>
          <h1>Kiran DMS</h1>
          <p className="error" role="alert">
            The application could not start. Reload the page; if it keeps happening, sign in again.
          </p>
          {error.digest ? <p className="muted">Reference: {error.digest}</p> : null}
          <p>
            <button type="button" className="btn" onClick={() => reset()}>
              Try again
            </button>
          </p>
        </main>
      </body>
    </html>
  );
}