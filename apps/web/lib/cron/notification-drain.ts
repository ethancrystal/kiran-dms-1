import { timingSafeEqual } from "node:crypto";

/**
 * Notification queue drain for /api/cron/notifications (contract: docs/api/cron-notifications.md).
 * Pure: the database, the mailer and the template renderer are injected, so this file imports
 * nothing app-specific and is unit-tested without a database or network.
 */

export type PendingNotification = {
  id: string;
  event_kind: string;
  recipient_role: string;
  recipient_email: string;
  subject: string;
  body_text: string;
  metadata: Record<string, unknown>;
  created_at: string;
};

export type RenderedEmail = { subject: string; html: string; text: string };

export type DrainDb = {
  enqueueDueFollowups: () => Promise<number>;
  pending: (batchSize: number) => Promise<PendingNotification[]>;
  markSent: (id: string, error: string | null) => Promise<void>;
};

export type DrainDeps = {
  db: DrainDb;
  send: (to: string, email: RenderedEmail) => Promise<{ success: boolean; error?: string }>;
  render: (item: PendingNotification) => RenderedEmail;
  batchSize?: number;
};

/** `enqueued` is null when the follow-up scan failed; the drain still runs, as it did before. */
export type DrainCounts = { enqueued: number | null; processed: number; sent: number; failed: number };

export const DEFAULT_BATCH_SIZE = 25;

/**
 * Fail closed: no configured secret means nobody is authorised. Constant-time comparison of the
 * whole `Bearer <secret>` header, as /api/cron/reminders does.
 */
export function cronAuthorized(authHeader: string | null, secret: string | undefined): boolean {
  const s = secret?.trim();
  if (!s || !authHeader) return false;
  const a = Buffer.from(authHeader);
  const b = Buffer.from(`Bearer ${s}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function runNotificationDrain(deps: DrainDeps): Promise<DrainCounts> {
  let enqueued: number | null = null;
  try {
    enqueued = await deps.db.enqueueDueFollowups();
  } catch {
    // Non-blocking, as before: a failed follow-up scan must not stop already-queued mail.
  }
  const items = await deps.db.pending(deps.batchSize ?? DEFAULT_BATCH_SIZE);
  let sent = 0;
  let failed = 0;

  for (const item of items) {
    let result: { success: boolean; error?: string };
    try {
      result = await deps.send(item.recipient_email, deps.render(item));
    } catch (err) {
      result = { success: false, error: (err as Error).message };
    }
    if (result.success) {
      await deps.db.markSent(item.id, null);
      sent++;
    } else {
      await deps.db.markSent(item.id, result.error || "Failed to deliver via Resend");
      failed++;
    }
  }

  return { enqueued, processed: items.length, sent, failed };
}
