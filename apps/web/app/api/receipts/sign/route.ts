import { NextResponse } from "next/server";
import { computeReceiptSignature } from "@/lib/receipt-server";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Authenticated receipt signing endpoint.
 * Signs receipt attributes using the server-held secret key.
 */
export async function POST(req: Request) {
  try {
    const supabase = await supabaseServer();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { receiptNumber, amountPaisa, issuedAt } = body ?? {};

    if (!receiptNumber || amountPaisa === undefined || !issuedAt) {
      return NextResponse.json({ error: "Missing required receipt attributes" }, { status: 400 });
    }

    const signature = await computeReceiptSignature({
      receiptNumber: String(receiptNumber),
      amountPaisa: BigInt(amountPaisa),
      issuedAt: String(issuedAt),
    });

    return NextResponse.json({ signature });
  } catch {
    return NextResponse.json({ error: "Failed to sign receipt" }, { status: 500 });
  }
}
