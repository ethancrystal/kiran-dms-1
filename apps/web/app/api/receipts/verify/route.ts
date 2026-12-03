import { NextResponse } from "next/server";
import { computeReceiptSignature } from "@/lib/receipt-server";

export const dynamic = "force-dynamic";

/**
 * Public digital receipt verification endpoint.
 * Validates a receipt against the server-held HMAC signing secret.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const num = searchParams.get("num");
  const amt = searchParams.get("amt");
  const dt = searchParams.get("dt");
  const sig = searchParams.get("sig");

  if (!num || !amt || !dt || !sig) {
    return NextResponse.json({ valid: false, error: "Missing parameters" }, { status: 400 });
  }

  try {
    const expected = await computeReceiptSignature({
      receiptNumber: num,
      amountPaisa: BigInt(amt),
      issuedAt: dt,
    });

    const valid = expected.toLowerCase() === sig.toLowerCase();
    return NextResponse.json({ valid });
  } catch {
    return NextResponse.json({ valid: false }, { status: 400 });
  }
}
