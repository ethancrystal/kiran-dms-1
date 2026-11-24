"use client";
import { useState } from "react";
import { usePWAInstall } from "@/hooks/usePWAInstall";

export function PWAInstallButton() {
  const { canInstall, install } = usePWAInstall();
  const [busy, setBusy] = useState(false);

  if (!canInstall) return null;

  return (
    <button
      type="button"
      className="inline"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await install();
        } finally {
          setBusy(false);
        }
      }}
    >
      Install app
    </button>
  );
}
