"use client";
import { useEffect, useState } from "react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { listItems, subscribe } from "@/lib/outbox";

export function OfflineIndicator() {
  const online = useOnlineStatus();
  const [waiting, setWaiting] = useState(0);
  const [refused, setRefused] = useState(0);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const mine = await listItems();
        if (!active) return;
        setWaiting(mine.filter((x) => x.state === "pending").length);
        setRefused(mine.filter((x) => x.state === "rejected").length);
      } catch {
        // Ignore read failures on unauthenticated shell transitions
      }
    };
    void refresh();
    const unsub = subscribe(() => {
      void refresh();
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  if (online && waiting === 0 && refused === 0) return null;

  return (
    <output className="rep-sync-bar" data-testid="offline-indicator">
      <span>
        {!online ? "Offline — saving on this phone" : "Signal back"}
        {waiting > 0 ? ` · ${waiting} waiting` : ""}
        {refused > 0 ? ` · ${refused} needs attention` : ""}
      </span>
      {(waiting > 0 || refused > 0) && <a href="/app/outbox">Open queue</a>}
    </output>
  );
}
