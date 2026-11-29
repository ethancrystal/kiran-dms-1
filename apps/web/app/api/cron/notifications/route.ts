import { NextResponse } from "next/server";
import {
  renderOwnerOrderReviewEmail,
  renderProductDisputeEmail,
  renderRepFollowupReminderEmail,
  renderSalonStageNotificationEmail,
} from "@/lib/email/order-templates";
import { sendEmail } from "@/lib/email/resend";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type PendingNotification = {
  id: string;
  event_kind: string;
  recipient_role: string;
  recipient_email: string;
  subject: string;
  body_text: string;
  metadata: Record<string, unknown>;
  created_at: string;
};

/**
 * Background notification queue drain cron job.
 * Dispatches pending email notifications via Resend and updates queue records.
 */
export async function POST(req: Request) {
  const authHeader = req.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;

  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const supabase = await supabaseServer();

    const { data: queue, error: fetchErr } = await supabase.rpc("get_pending_notifications", {
      p_batch_size: 25,
    });

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }

    const items = (queue as PendingNotification[]) ?? [];
    let sentCount = 0;
    let failedCount = 0;

    for (const item of items) {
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
        const email = renderProductDisputeEmail({
          kind: "submitted",
          disputeId: (item.metadata.dispute_id as string) ?? item.id,
          disputeNo: item.metadata.dispute_no as string | undefined,
          salonName: (item.metadata.salon_name as string) ?? "Salon",
          invoiceNumber: (item.metadata.invoice_number as string) ?? "Invoice",
          reason: item.metadata.reason as string | undefined,
          photoEvidenceUrl: item.metadata.photo_evidence_url as string | undefined,
        });
        html = email.html;
        text = email.text;
        subject = email.subject;
      } else if (item.event_kind === "product_dispute_resolved") {
        const email = renderProductDisputeEmail({
          kind: "resolved",
          disputeId: (item.metadata.dispute_id as string) ?? item.id,
          disputeNo: item.metadata.dispute_no as string | undefined,
          salonName: (item.metadata.salon_name as string) ?? "Salon",
          invoiceNumber: (item.metadata.invoice_number as string) ?? "Invoice",
          status: item.metadata.status as "approved_credit" | "rejected" | "under_review" | undefined,
          creditNoteNo: item.metadata.credit_note_no as string | undefined,
          amountPaisa: item.metadata.amount_paisa as number | undefined,
          resolutionNotes: item.metadata.resolution_notes as string | undefined,
        });
        html = email.html;
        text = email.text;
        subject = email.subject;
      }

      const res = await sendEmail({
        to: item.recipient_email,
        subject,
        html,
        text,
      });

      if (res.success) {
        await supabase.rpc("mark_notification_sent", {
          p_notification_id: item.id,
          p_error: null,
        });
        sentCount++;
      } else {
        await supabase.rpc("mark_notification_sent", {
          p_notification_id: item.id,
          p_error: res.error ?? "Failed to deliver via Resend",
        });
        failedCount++;
      }
    }

    return NextResponse.json({
      processed: items.length,
      sent: sentCount,
      failed: failedCount,
    });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
