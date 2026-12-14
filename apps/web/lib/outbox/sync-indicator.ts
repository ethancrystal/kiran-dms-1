type SyncStateLike = {
  syncing?: boolean;
  held?: string | null;
  progress?: { total: number; completed: number; currentLabel?: string } | null;
};

export type SyncIndicatorMode = "offline" | "syncing" | "weak" | "auth" | "queued" | "refused";

export type SyncIndicatorView = {
  mode: SyncIndicatorMode;
  label: string;
  /** 0..100 when determinate, or null when indeterminate / waiting for server response. */
  percent: number | null;
  /** True when a network transfer or retry pulse should animate on the track. */
  active: boolean;
  valueText: string;
};

const pluralWaiting = (waiting: number): string => (waiting > 0 ? ` · ${waiting} waiting` : "");
const pluralRefused = (refused: number): string => (refused > 0 ? ` · ${refused} needs attention` : "");

/**
 * Pure presentation model for `<OfflineIndicator />`.
 * Keeps existing offline/refused test copy intact while exposing clear progress
 * feedback when background sync runs or stalls on a weak connection.
 */
export function buildSyncIndicatorView(input: {
  online: boolean;
  waiting: number;
  refused: number;
  sync: SyncStateLike;
}): SyncIndicatorView | null {
  const { online, waiting, refused, sync } = input;
  const totalFromProgress = sync.progress?.total ?? 0;
  const hasQueuedWork = waiting > 0 || (sync.syncing && totalFromProgress > 0);

  if (online && !hasQueuedWork && refused === 0) {
    return null;
  }

  if (!online) {
    const label = `Offline — saving on this phone${pluralWaiting(waiting)}${pluralRefused(refused)}`;
    const valueText =
      waiting > 0
        ? `Offline. ${waiting} action${waiting === 1 ? "" : "s"} saved on phone waiting for signal.`
        : "Offline. New actions will save on this phone.";
    return {
      mode: "offline",
      label,
      percent: 0,
      active: false,
      valueText,
    };
  }

  if (sync.syncing && hasQueuedWork) {
    if (sync.progress && sync.progress.total > 0) {
      const completed = Math.min(sync.progress.completed, sync.progress.total);
      const total = sync.progress.total;
      const currentStep = Math.min(completed + 1, total);
      const itemHint = sync.progress.currentLabel ? ` (${sync.progress.currentLabel})` : "";
      const percent = Math.round((completed / total) * 100);
      const label =
        total === 1
          ? `Syncing${itemHint}…${pluralRefused(refused)}`
          : `Syncing ${currentStep} of ${total}${itemHint}…${pluralRefused(refused)}`;
      return {
        mode: "syncing",
        label,
        percent,
        active: true,
        valueText: `Syncing ${completed} of ${total} items completed (${percent}%).`,
      };
    }

    return {
      mode: "syncing",
      label: `Syncing${pluralWaiting(waiting)}…${pluralRefused(refused)}`,
      percent: null,
      active: true,
      valueText: `Syncing ${waiting} waiting item${waiting === 1 ? "" : "s"}.`,
    };
  }

  if (sync.held === "offline" && waiting > 0) {
    return {
      mode: "weak",
      label: `Weak connection — retrying${pluralWaiting(waiting)}${pluralRefused(refused)}`,
      percent: null,
      active: true,
      valueText: `Weak connection. ${waiting} item${waiting === 1 ? "" : "s"} waiting to retry.`,
    };
  }

  if (sync.held === "auth" && waiting > 0) {
    return {
      mode: "auth",
      label: `Sign in needed to sync${pluralWaiting(waiting)}${pluralRefused(refused)}`,
      percent: 0,
      active: false,
      valueText: `Sync paused until you sign in again. ${waiting} item${waiting === 1 ? "" : "s"} waiting.`,
    };
  }

  if (waiting > 0) {
    return {
      mode: "queued",
      label: `Signal back${pluralWaiting(waiting)}${pluralRefused(refused)}`,
      percent: 0,
      active: false,
      valueText: `${waiting} queued item${waiting === 1 ? "" : "s"} ready to sync.`,
    };
  }

  return {
    mode: "refused",
    label: `Signal back${pluralRefused(refused)}`,
    percent: 100,
    active: false,
    valueText: `${refused} item${refused === 1 ? "" : "s"} refused by server and needing attention.`,
  };
}