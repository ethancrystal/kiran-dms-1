import crypto from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import pg from "pg";
import {
  type DueReminder,
  type MailAdapter,
  type ReminderClaim,
  type ReminderResult,
  runReminderJob,
  unconfiguredAdapter,
} from "@/lib/email/reminder-job";
import { supabaseServer } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function configuredAdapter(): MailAdapter {
  const token = process.env.MAIL_PROVIDER_TOKEN?.trim();
  const fromEmail = process.env.REMINDER_FROM_EMAIL?.trim();
  if (!token || !fromEmail) return unconfiguredAdapter();

  return {
    sends: true,
    async send(to: string, body: string): Promise<void> {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [to],
          subject: "Kiran DMS — Approval reminder",
          text: body,
        }),
      });
      if (!res.ok) {
        throw new Error(`Mail provider returned HTTP ${res.status}`);
      }
    },
  };
}

export async function POST(request: NextRequest) {
  const cronSecret = process.env.CRON_BEARER_TOKEN?.trim();
  const authHeader = request.headers.get("authorization") ?? "";
  const expectedHeader = cronSecret ? `Bearer ${cronSecret}` : "";

  let isCronBearer = false;
  if (expectedHeader && authHeader) {
    const a = Buffer.from(authHeader);
    const b = Buffer.from(expectedHeader);
    isCronBearer = a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  const adapter = configuredAdapter();

  if (isCronBearer) {
    const dbUrl = process.env.DATABASE_URL?.trim();
    if (!dbUrl) {
      return NextResponse.json({ error: "DATABASE_URL is required for headless cron reminders." }, { status: 503 });
    }
    const client = new pg.Client({ connectionString: dbUrl });
    try {
      await client.connect();
    } catch {
      return NextResponse.json({ error: "Service temporarily unavailable (database offline)" }, { status: 503 });
    }
    try {
      const counts = await runReminderJob({
        adapter,
        due: async () => {
          const { rows } = await client.query<{ recipient_id: string; body: string; claims: ReminderClaim[] }>(
            "select recipient_id, body, claims from control.due_approval_reminders()",
          );
          return rows as DueReminder[];
        },
        record: async (recipientId, claims, result: ReminderResult) => {
          const { rows } = await client.query<{ count: number }>(
            "select control.record_approval_reminders_tx($1::uuid, $2::jsonb, $3::text) as count",
            [recipientId, JSON.stringify(claims), result],
          );
          return Number(rows[0]?.count ?? 0);
        },
        addressOf: async (recipientId) => {
          const { rows } = await client.query<{ email: string | null }>("select email from auth.users where id = $1::uuid", [
            recipientId,
          ]);
          return rows[0]?.email ?? null;
        },
      });
      return NextResponse.json({ ok: true, mode: "cron", configured: adapter.sends, ...counts });
    } finally {
      await client.end();
    }
  }

  // Interactive owner trigger via authenticated AAL2 session
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const { data: aalData } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aalData?.currentLevel !== "aal2") {
    return NextResponse.json({ error: "AAL2 authentication required." }, { status: 403 });
  }

  const { data: sess } = await sb.schema("app").rpc("my_session");
  if ((sess as { role?: string } | null)?.role !== "owner") {
    return NextResponse.json({ error: "Only the owner may run reminders interactively." }, { status: 403 });
  }

  const emailMap = new Map<string, string | null>();
  const counts = await runReminderJob({
    adapter,
    due: async () => {
      const { data, error } = await sb.schema("app").rpc("owner_due_reminders");
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as Array<DueReminder & { email?: string | null }>;
      for (const r of rows) emailMap.set(r.recipient_id, r.email ?? null);
      return rows;
    },
    record: async (recipientId, claims, result) => {
      const { data, error } = await sb.schema("app").rpc("owner_record_due_reminders", {
        p_recipient: recipientId,
        p_claims: claims,
        p_result: result,
      });
      if (error) throw new Error(error.message);
      return Number(data ?? 0);
    },
    addressOf: async (recipientId) => emailMap.get(recipientId) ?? null,
  });

  return NextResponse.json({ ok: true, mode: "owner_session", configured: adapter.sends, ...counts });
}
