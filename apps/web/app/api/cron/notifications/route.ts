import { NextResponse } from "next/server";
import pg from "pg";
import {
  cronAuthorized,
  type PendingNotification,
  type RenderedEmail,
  runNotificationDrain,
} from "@/lib/cron/notification-drain";
import {
  renderOwnerOrderReviewEmail,
  renderProductDisputeEmail,
  renderRepFollowupReminderEmail,
  renderSalonStageNotificationEmail,
} from "@/lib/email/order-templates";
import { sendEmail } from "@/lib/email/resend";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Picks the template for a queued notification; falls back to the queued subject and body. */
function renderNotification(item: PendingNotification): RenderedEmail {
  let html = `<p>${item.body_text}</p>`;
  let text = item.body_text;
  let subject = item.subject;

  if (item.event_kind === "order_in_review_owner_approval_needed" && item.metadata.raw_token) {
    const email = renderOwnerOrderReviewEmail({
      requestId: (item.metadata.request_id as string) ?? item.id,
      linesCount: (item.metadata.lines_count as number) ?? 1,
      estimatePaisa: (item.metadata.estimate_paisa as number) ?? 0,
      rawToken: item.metadata.raw_token as string,
    });
    html = email.html;
    text = email.text;
    subject = email.subject;
  } else if (item.event_kind === "order_approved_in_progress") {
    const email = renderSalonStageNotificationEmail({
      stage: "in_progress",
      orderNumber: item.metadata.order_id ? (item.metadata.order_id as string).slice(0, 8).toUpperCase() : undefined,
      totalPaisa: item.metadata.total_paisa as number | undefined,
    });
    html = email.html;
    text = email.text;
    subject = email.subject;
  } else if (item.event_kind === "order_delivered_confirmation") {
    const email = renderSalonStageNotificationEmail({
      stage: "delivered",
      orderNumber: item.metadata.order_id ? (item.metadata.order_id as string).slice(0, 8).toUpperCase() : undefined,
      totalPaisa: item.metadata.total_paisa as number | undefined,
    });
    html = email.html;
    text = email.text;
    subject = email.subject;
  } else if (item.event_kind === "order_dispatched_in_transit") {
    const email = renderSalonStageNotificationEmail({
      stage: "in_transit",
      orderNumber: item.metadata.order_id ? (item.metadata.order_id as string).slice(0, 8).toUpperCase() : undefined,
      totalPaisa: item.metadata.total_paisa as number | undefined,
    });
    html = email.html;
    text = email.text;
    subject = email.subject;
  } else if (item.event_kind === "rep_followup_reminder") {
    const email = renderRepFollowupReminderEmail({
      repName: item.metadata.rep_name as string | undefined,
      salonName: (item.metadata.salon_name as string) ?? "Salon",
      salonAddress: item.metadata.salon_address as string | undefined,
      dueAt: (item.metadata.due_at as string) ?? item.created_at,
      notes: item.metadata.notes as string | undefined,
    });
    html = email.html;
    text = email.text;
    subject = email.subject;
  } else if (item.event_kind === "product_dispute_submitted") {
    const meta = item.metadata ?? {};
    const disputeNo = (meta.dispute_number || meta.dispute_no) as string | undefined;
    const email = renderProductDisputeEmail({
      kind: "submitted",
      disputeId: (meta.dispute_id as string) ?? item.id,
      disputeNo,
      salonName: (meta.salon_name as string) ?? "Salon",
      invoiceNumber: (meta.invoice_number as string) ?? "Invoice",
      reason: meta.reason as string | undefined,
      photoEvidenceUrl: (meta.photo_evidence_url || meta.photo_url) as string | undefined,
    });
    html = email.html;
    text = email.text;
    subject = email.subject;
  } else if (item.event_kind === "product_dispute_resolved") {
    const meta = item.metadata ?? {};
    const disputeNo = (meta.dispute_number || meta.dispute_no) as string | undefined;
    const creditNoteNo = (meta.credit_note_number || meta.credit_note_no) as string | undefined;
    const amountPaisa = (meta.total_credited_paisa ?? meta.amount_paisa ?? 0) as number;
    const notes = (meta.resolution_note || meta.resolution_notes) as string | undefined;
    const rawStatus = meta.status as string | undefined;
    const status = (rawStatus === "approved" ? "approved_credit" : rawStatus) as
      | "approved_credit"
      | "rejected"
      | "under_review"
      | undefined;

    const email = renderProductDisputeEmail({
      kind: "resolved",
      disputeId: (meta.dispute_id as string) ?? item.id,
      disputeNo,
      salonName: (meta.salon_name as string) ?? "Salon",
      invoiceNumber: (meta.invoice_number as string) ?? "Invoice",
      status,
      creditNoteNo,
      amountPaisa,
      resolutionNotes: notes,
    });
    html = email.html;
    text = email.text;
    subject = email.subject;
  }

  return { subject, html, text };
}

export async function GET(req: Request) {
  return POST(req);
}

/**
 * Notification queue drain (contract: docs/api/cron-notifications.md).
 * Machine job: no user session. Authorised only by `Authorization: Bearer $CRON_SECRET`, and
 * closed (401) when CRON_SECRET is unset. Reads and writes the queue over the same `pg`
 * DATABASE_URL machine connection as /api/cron/reminders, through control.* helpers that no
 * API role (anon, authenticated, or service role) can execute.
 */
export async function POST(req: Request) {
  if (!cronAuthorized(req.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const dbUrl = process.env.DATABASE_URL?.trim();
  if (!dbUrl) {
    return NextResponse.json({ error: "DATABASE_URL is required for the notification cron." }, { status: 503 });
  }

  const client = new pg.Client({ connectionString: dbUrl });
  try {
    await client.connect();
    const counts = await runNotificationDrain({
      db: {
        enqueueDueFollowups: async () => {
          const { rows } = await client.query<{ n: number }>("select control.enqueue_due_rep_followups_tx() as n");
          return Number(rows[0]?.n ?? 0);
        },
        pending: async (batchSize) => {
          const { rows } = await client.query<PendingNotification>("select * from control.notification_pending($1::integer)", [
            batchSize,
          ]);
          return rows;
        },
        markSent: async (id, error) => {
          await client.query("select control.notification_mark_sent($1::uuid, $2::text)", [id, error]);
        },
      },
      send: (to, email) => sendEmail({ to, ...email }),
      render: renderNotification,
    });
    return NextResponse.json({ ok: true, ...counts });
  } catch (err) {
    console.error("[cron/notifications] drain failed:", (err as Error).message);
    return NextResponse.json({ error: "Notification drain failed." }, { status: 500 });
  } finally {
    await client.end().catch(() => {});
  }
}
