import { type InvoiceDocument, isUuid } from "@/lib/documents";
import { renderInvoicePdf } from "@/lib/invoice-pdf";
import { supabaseServer } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const noCacheHeaders = {
  "Cache-Control": "private, no-store, no-cache, max-age=0, must-revalidate",
  Pragma: "no-cache",
  "X-Content-Type-Options": "nosniff",
};

function emptyResponse(status: number): Response {
  return new Response(null, { status, headers: noCacheHeaders });
}

function isOfficeRole(role: unknown): role is "owner" | "manager" {
  return role === "owner" || role === "manager";
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  const supabase = await supabaseServer();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return emptyResponse(401);
  if (!isUuid(id)) return emptyResponse(404);

  const { data: session, error: sessionError } = await supabase.schema("app").rpc("my_session");
  if (sessionError) return emptyResponse(403);

  let document: InvoiceDocument | null = null;
  let signatureImage: string | null = null;
  const role = session?.role;

  if (isOfficeRole(role)) {
    if (session?.aal !== "aal2") return emptyResponse(403);
    const result = await supabase.schema("app").rpc("invoice_document", { p_invoice_id: id });
    if (result.error) return emptyResponse(403);
    document = (result.data as InvoiceDocument | null) ?? null;
    if (document?.acknowledgement?.signature_id) {
      const signature = await supabase.schema("app").rpc("office_signature_image", {
        p_signature_id: document.acknowledgement.signature_id,
        p_purpose: "printing the invoice",
      });
      if (signature.error || !signature.data) return emptyResponse(403);
      signatureImage = `data:image/png;base64,${signature.data}`;
    }
  } else if (role === "rep") {
    const result = await supabase.schema("app").rpc("invoice_document", { p_invoice_id: id });
    if (result.error) return emptyResponse(403);
    document = (result.data as InvoiceDocument | null) ?? null;
  } else {
    const { data: salon, error: salonError } = await supabase.schema("app").rpc("salon_me");
    if (salonError || !salon) return emptyResponse(403);
    const result = await supabase.schema("app").rpc("salon_invoice_document", { p_invoice_id: id });
    if (result.error) return emptyResponse(403);
    document = (result.data as InvoiceDocument | null) ?? null;
  }

  if (!document) return emptyResponse(404);

  try {
    const pdf = await renderInvoicePdf(document, { signatureImage, requestUrl: request.url });
    const body = new Uint8Array(pdf.byteLength);
    body.set(pdf);
    const filename = `${document.number.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 80) || "invoice"}.pdf`;
    return new Response(body, {
      status: 200,
      headers: {
        ...noCacheHeaders,
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(pdf.byteLength),
      },
    });
  } catch {
    return emptyResponse(500);
  }
}
