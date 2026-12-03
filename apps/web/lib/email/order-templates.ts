import { rupees } from "@/lib/money";

export type OwnerOrderReviewProps = {
  requestId: string;
  salonName?: string;
  linesCount: number;
  estimatePaisa: number;
  rawToken: string;
  baseUrl?: string;
};

export type SalonOrderStageProps = {
  stage: "in_progress" | "in_transit" | "delivered";
  orderNumber?: string;
  totalPaisa?: number;
  message?: string;
};

export type RepFollowupReminderProps = {
  repName?: string;
  salonName: string;
  salonAddress?: string | null;
  dueAt: string;
  notes?: string | null;
  baseUrl?: string;
};

export type ProductDisputeEmailProps = {
  kind: "submitted" | "resolved";
  disputeId: string;
  disputeNo?: string;
  salonName: string;
  invoiceNumber: string;
  status?: "pending" | "under_review" | "approved_credit" | "rejected";
  creditNoteNo?: string | null;
  amountPaisa?: number | null;
  photoEvidenceUrl?: string | null;
  reason?: string;
  resolutionNotes?: string | null;
  baseUrl?: string;
};

/**
 * Branded HTML email for Owner 1-click tokenized approval
 */
export function renderOwnerOrderReviewEmail(props: OwnerOrderReviewProps) {
  const base = props.baseUrl ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const approveUrl = `${base}/api/orders/approve-token?token=${encodeURIComponent(props.rawToken)}`;
  const officeUrl = `${base}/office/orders`;

  const subject = `Order Review Needed: ${props.linesCount} items (${rupees(props.estimatePaisa)})`;

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Kiran DMS Order Review</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.5; color: #1e293b; background: #f8fafc; padding: 24px; }
    .container { max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 8px; border: 1px solid #e2e8f0; padding: 32px; }
    .header { border-bottom: 2px solid #0f172a; padding-bottom: 16px; margin-bottom: 24px; }
    .badge { display: inline-block; padding: 4px 8px; border-radius: 4px; font-size: 12px; font-weight: 600; background: #fef3c7; color: #92400e; }
    .btn { display: inline-block; background: #0f172a; color: #ffffff !important; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600; margin: 16px 0; }
    .footer { margin-top: 32px; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 16px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <span class="badge">Action Required · Stage 1 In Review</span>
      <h2 style="margin: 8px 0 0 0;">New Salon Order Request</h2>
    </div>
    <p>A new salon order request has been placed and is currently in review.</p>
    <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
      <tr><td style="padding: 8px 0; color: #64748b;">Request ID:</td><td style="padding: 8px 0; font-weight: 600;">${props.requestId.slice(0, 8)}</td></tr>
      <tr><td style="padding: 8px 0; color: #64748b;">Total Items:</td><td style="padding: 8px 0; font-weight: 600;">${props.linesCount} lines</td></tr>
      <tr><td style="padding: 8px 0; color: #64748b;">Estimated Total:</td><td style="padding: 8px 0; font-weight: 600; color: #047857;">${rupees(props.estimatePaisa)}</td></tr>
    </table>
    <div style="text-align: center; margin: 24px 0;">
      <a href="${approveUrl}" class="btn">✓ 1-Click Approve Order</a>
    </div>
    <p style="font-size: 13px; color: #64748b;">
      Alternatively, open the <a href="${officeUrl}">Office Workspace Orders Queue</a> to assign a rep or modify delivery terms.
    </p>
    <div class="footer">
      Kiran DMS Security · This secure token is time-bounded (7 days) and single-use.
    </div>
  </div>
</body>
</html>
`;

  const text =
    `Kiran DMS: New Salon Order Request (${props.linesCount} lines, ${rupees(props.estimatePaisa)}).\n` +
    `Approve directly via this link: ${approveUrl}\n` +
    `Or review in Office Workspace: ${officeUrl}`;

  return { subject, html, text };
}

/**
 * Branded HTML email for Salon Status updates
 */
export function renderSalonStageNotificationEmail(props: SalonOrderStageProps) {
  const stageTitles = {
    in_progress: "Your order is approved & in progress",
    in_transit: "Your order is dispatched and on its way",
    delivered: "Your order has been delivered",
  };

  const stageMessages = {
    in_progress: "We are in the process of sending this product to you.",
    in_transit: "Our field rep / courier is on the way to your salon with your order.",
    delivered: "Your order has been safely delivered. Your invoice is now available in your portal.",
  };

  const subject = `Order Update: ${stageTitles[props.stage]}`;
  const message = props.message ?? stageMessages[props.stage];

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Kiran Company Order Update</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.5; color: #1e293b; background: #f8fafc; padding: 24px; }
    .container { max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 8px; border: 1px solid #e2e8f0; padding: 32px; }
    .header { border-bottom: 2px solid #0f172a; padding-bottom: 16px; margin-bottom: 24px; }
    .badge { display: inline-block; padding: 4px 8px; border-radius: 4px; font-size: 12px; font-weight: 600; background: #dbeafe; color: #1e40af; }
    .footer { margin-top: 32px; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 16px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <span class="badge">Order Status Update</span>
      <h2 style="margin: 8px 0 0 0;">${stageTitles[props.stage]}</h2>
    </div>
    <p style="font-size: 16px; color: #0f172a; font-weight: 500;">
      ${message}
    </p>
    ${props.orderNumber ? `<p style="color: #64748b;">Order Ref: <strong>#${props.orderNumber}</strong></p>` : ""}
    <div class="footer">
      Kiran DMS · Transparent Salon Portal
    </div>
  </div>
</body>
</html>
`;

  const text = `Kiran DMS Order Update: ${stageTitles[props.stage]}\n${message}`;

  return { subject, html, text };
}

/**
 * Branded HTML email for Rep Visit Follow-up reminder
 */
export function renderRepFollowupReminderEmail(props: RepFollowupReminderProps) {
  const base = props.baseUrl ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const portalUrl = `${base}/app/followups`;

  const subject = `Follow-up Reminder: Visit to ${props.salonName}`;

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Kiran DMS Rep Follow-up Reminder</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.5; color: #1e293b; background: #f8fafc; padding: 24px; }
    .container { max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 8px; border: 1px solid #e2e8f0; padding: 32px; }
    .header { border-bottom: 2px solid #0f172a; padding-bottom: 16px; margin-bottom: 24px; }
    .badge { display: inline-block; padding: 4px 8px; border-radius: 4px; font-size: 12px; font-weight: 600; background: #fef3c7; color: #92400e; }
    .btn { display: inline-block; background: #0f172a; color: #ffffff !important; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600; margin: 16px 0; }
    .footer { margin-top: 32px; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 16px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <span class="badge">Scheduled Follow-up Due</span>
      <h2 style="margin: 8px 0 0 0;">Visit Follow-up: ${props.salonName}</h2>
    </div>
    <p>A scheduled salon visit follow-up is due.</p>
    <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
      <tr><td style="padding: 8px 0; color: #64748b;">Salon:</td><td style="padding: 8px 0; font-weight: 600;">${props.salonName}</td></tr>
      ${props.salonAddress ? `<tr><td style="padding: 8px 0; color: #64748b;">Address:</td><td style="padding: 8px 0;">${props.salonAddress}</td></tr>` : ""}
      <tr><td style="padding: 8px 0; color: #64748b;">Due Date/Time:</td><td style="padding: 8px 0; font-weight: 600; color: #dc2626;">${props.dueAt}</td></tr>
      ${props.notes ? `<tr><td style="padding: 8px 0; color: #64748b;">Previous Notes:</td><td style="padding: 8px 0; font-style: italic;">${props.notes}</td></tr>` : ""}
    </table>
    <div style="text-align: center; margin: 24px 0;">
      <a href="${portalUrl}" class="btn">Open Rep Follow-ups</a>
    </div>
    <div class="footer">
      Kiran DMS · Field Force Optimization
    </div>
  </div>
</body>
</html>
`;

  const text =
    `Kiran DMS Follow-up Reminder: Visit to ${props.salonName}\n` +
    `Due: ${props.dueAt}\n` +
    (props.notes ? `Notes: ${props.notes}\n` : "") +
    `Link: ${portalUrl}`;

  return { subject, html, text };
}

/**
 * Branded HTML email for Product Dispute submission and resolution notifications
 */
export function renderProductDisputeEmail(props: ProductDisputeEmailProps) {
  const base = props.baseUrl ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

  if (props.kind === "submitted") {
    const disputeUrl = `${base}/office/disputes`;
    const subject = `Product Dispute Submitted: ${props.salonName} (Invoice ${props.invoiceNumber})`;

    const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Kiran DMS Product Dispute</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.5; color: #1e293b; background: #f8fafc; padding: 24px; }
    .container { max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 8px; border: 1px solid #e2e8f0; padding: 32px; }
    .header { border-bottom: 2px solid #0f172a; padding-bottom: 16px; margin-bottom: 24px; }
    .badge { display: inline-block; padding: 4px 8px; border-radius: 4px; font-size: 12px; font-weight: 600; background: #fee2e2; color: #991b1b; }
    .btn { display: inline-block; background: #0f172a; color: #ffffff !important; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600; margin: 16px 0; }
    .footer { margin-top: 32px; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 16px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <span class="badge">Action Required · Product Dispute</span>
      <h2 style="margin: 8px 0 0 0;">New Product Dispute Lodged</h2>
    </div>
    <p>A salon client has reported a product issue within the 72-hour delivery window.</p>
    <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
      <tr><td style="padding: 8px 0; color: #64748b;">Salon:</td><td style="padding: 8px 0; font-weight: 600;">${props.salonName}</td></tr>
      <tr><td style="padding: 8px 0; color: #64748b;">Invoice:</td><td style="padding: 8px 0; font-weight: 600;">${props.invoiceNumber}</td></tr>
      ${props.reason ? `<tr><td style="padding: 8px 0; color: #64748b;">Reason:</td><td style="padding: 8px 0;">${props.reason}</td></tr>` : ""}
      ${props.photoEvidenceUrl ? `<tr><td style="padding: 8px 0; color: #64748b;">Photo Evidence:</td><td style="padding: 8px 0;"><a href="${props.photoEvidenceUrl}" target="_blank">View Attached Photo Evidence</a></td></tr>` : ""}
    </table>
    <div style="text-align: center; margin: 24px 0;">
      <a href="${disputeUrl}" class="btn">Review Dispute Queue</a>
    </div>
    <div class="footer">
      Kiran DMS · Anti-Manipulation Quality Protection
    </div>
  </div>
</body>
</html>
`;

    const text =
      `Kiran DMS Product Dispute: ${props.salonName} reported issue on Invoice ${props.invoiceNumber}.\n` +
      `Review in Office: ${disputeUrl}`;

    return { subject, html, text };
  }

  // Resolved notification to salon
  const portalUrl = `${base}/salon`;
  const subject = `Dispute Resolution: Invoice ${props.invoiceNumber}`;
  const isApproved = props.status === "approved_credit";

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Kiran DMS Dispute Resolution</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.5; color: #1e293b; background: #f8fafc; padding: 24px; }
    .container { max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 8px; border: 1px solid #e2e8f0; padding: 32px; }
    .header { border-bottom: 2px solid #0f172a; padding-bottom: 16px; margin-bottom: 24px; }
    .badge { display: inline-block; padding: 4px 8px; border-radius: 4px; font-size: 12px; font-weight: 600; background: ${isApproved ? "#d1fae5; color: #065f46" : "#fee2e2; color: #991b1b"}; }
    .footer { margin-top: 32px; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 16px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <span class="badge">${isApproved ? "Credit Note Approved" : "Dispute Reviewed"}</span>
      <h2 style="margin: 8px 0 0 0;">Product Dispute Update</h2>
    </div>
    <p>Your product dispute for invoice <strong>${props.invoiceNumber}</strong> has been resolved by our office.</p>
    <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
      <tr><td style="padding: 8px 0; color: #64748b;">Status:</td><td style="padding: 8px 0; font-weight: 600;">${isApproved ? "Approved (Credit Applied)" : props.status === "rejected" ? "Rejected" : "Under Review"}</td></tr>
      ${props.creditNoteNo ? `<tr><td style="padding: 8px 0; color: #64748b;">Credit Note No:</td><td style="padding: 8px 0; font-weight: 600; color: #047857;">${props.creditNoteNo}</td></tr>` : ""}
      ${props.amountPaisa ? `<tr><td style="padding: 8px 0; color: #64748b;">Credited Amount:</td><td style="padding: 8px 0; font-weight: 600; color: #047857;">${rupees(props.amountPaisa)}</td></tr>` : ""}
      ${props.resolutionNotes ? `<tr><td style="padding: 8px 0; color: #64748b;">Office Notes:</td><td style="padding: 8px 0;">${props.resolutionNotes}</td></tr>` : ""}
    </table>
    <p style="font-size: 13px; color: #64748b;">
      Check your updated balance and ledger in your <a href="${portalUrl}">Salon Portal</a>.
    </p>
    <div class="footer">
      Kiran DMS · Transparent Salon Operations
    </div>
  </div>
</body>
</html>
`;

  const text =
    `Kiran DMS Dispute Resolution: Invoice ${props.invoiceNumber} status is ${props.status}.\n` +
    (props.creditNoteNo ? `Credit Note: ${props.creditNoteNo} (${rupees(props.amountPaisa ?? 0)})\n` : "") +
    (props.resolutionNotes ? `Notes: ${props.resolutionNotes}\n` : "") +
    `View Portal: ${portalUrl}`;

  return { subject, html, text };
}
