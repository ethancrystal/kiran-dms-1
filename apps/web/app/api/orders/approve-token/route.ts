import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Single-use Owner 1-click token action endpoint.
 * Called directly from Resend transactional email action buttons.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const token = searchParams.get("token");

  if (!token) {
    return new Response(
      `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Invalid Token</title>
<style>body{font-family:sans-serif;padding:40px;background:#f8fafc;color:#0f172a;text-align:center;}</style></head>
<body>
  <h2>Missing Approval Token</h2>
  <p>The approval link you clicked did not include a valid action token.</p>
</body>
</html>`,
      { status: 400, headers: { "Content-Type": "text/html" } },
    );
  }

  try {
    const supabase = await supabaseServer();
    const clientId = crypto.randomUUID();

    const { data, error } = await supabase.rpc("owner_approve_order_via_token", {
      p_client_id: clientId,
      p_raw_token: token,
      p_plan: "CASH",
      p_rep_id: null,
    });

    if (error) {
      return new Response(
        `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Approval Failed</title>
<style>
  body{font-family:-apple-system,BlinkMacSystemFont,sans-serif;padding:48px 24px;background:#f8fafc;color:#0f172a;text-align:center;}
  .card{max-width:480px;margin:0 auto;background:#fff;padding:32px;border-radius:8px;border:1px solid #fee2e2;}
  h2{color:#b91c1c;}
</style></head>
<body>
  <div class="card">
    <h2>Approval Request Refused</h2>
    <p>${error.message || "Invalid, expired, or already used action token."}</p>
    <p><a href="/office/orders">Open Office Workspace</a></p>
  </div>
</body>
</html>`,
        { status: 400, headers: { "Content-Type": "text/html" } },
      );
    }

    const orderId = (data as { order_id?: string })?.order_id ?? "";
    const shortId = orderId ? orderId.slice(0, 8).toUpperCase() : "";

    return new Response(
      `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Order Approved</title>
<style>
  body{font-family:-apple-system,BlinkMacSystemFont,sans-serif;padding:48px 24px;background:#f8fafc;color:#0f172a;text-align:center;}
  .card{max-width:480px;margin:0 auto;background:#fff;padding:32px;border-radius:8px;border:1px solid #dcfce7;}
  h2{color:#15803d;margin-top:0;}
  .btn{display:inline-block;background:#0f172a;color:#fff;padding:10px 20px;text-decoration:none;border-radius:6px;font-weight:600;margin-top:16px;}
</style></head>
<body>
  <div class="card">
    <h2>✓ Order Approved & In Progress</h2>
    <p>Order <strong>#${shortId}</strong> has been converted to an official sales order.</p>
    <p>The salon client has been automatically notified that their order is in progress.</p>
    <a href="/office/orders" class="btn">View Orders in Office</a>
  </div>
</body>
</html>`,
      { status: 200, headers: { "Content-Type": "text/html" } },
    );
  } catch (err) {
    return new Response(
      `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Error</title>
<style>body{font-family:sans-serif;padding:40px;background:#f8fafc;color:#0f172a;text-align:center;}</style></head>
<body>
  <h2>Internal Server Error</h2>
  <p>${(err as Error).message}</p>
</body>
</html>`,
      { status: 500, headers: { "Content-Type": "text/html" } },
    );
  }
}
