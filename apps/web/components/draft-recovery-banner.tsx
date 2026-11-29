"use client";

export type DraftRecoveryBannerProps = {
  hasDraft: boolean;
  draftSavedAt: string | null;
  onRestore?: () => void;
  onDiscard: () => void;
  itemName?: string;
  className?: string;
};

/**
 * Amber notification banner displayed when an unsaved draft (visit note, order card, basket)
 * is recovered from localStorage after an unexpected navigation or reload.
 */
export function DraftRecoveryBanner({
  hasDraft,
  draftSavedAt,
  onRestore,
  onDiscard,
  itemName = "draft",
  className = "",
}: DraftRecoveryBannerProps) {
  if (!hasDraft) return null;

  const formattedTime = draftSavedAt
    ? new Date(draftSavedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <div
      role="status"
      data-testid="draft-recovery-banner"
      className={`mb-3 flex flex-wrap items-center justify-between gap-2 rounded border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900 ${className}`}
    >
      <div className="flex items-center gap-1.5">
        <span className="font-semibold text-amber-800">Unsaved {itemName} recovered</span>
        {formattedTime && <span className="text-amber-700">({formattedTime})</span>}
      </div>
      <div className="flex items-center gap-2">
        {onRestore && (
          <button
            type="button"
            onClick={onRestore}
            className="rounded bg-amber-600 px-2.5 py-1 font-semibold text-white hover:bg-amber-700 shadow-sm"
            data-testid="btn-restore-draft"
          >
            Restore
          </button>
        )}
        <button
          type="button"
          onClick={onDiscard}
          className="rounded border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-100"
          data-testid="btn-discard-draft"
        >
          Discard
        </button>
      </div>
    </div>
  );
}
