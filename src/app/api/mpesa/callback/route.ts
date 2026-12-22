import { NextResponse, type NextRequest } from "next/server";
import { processMpesaCallback } from "@/lib/services/payments";

export const dynamic = "force-dynamic";

function requestIp(request: NextRequest): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || null;
  const real = request.headers.get("x-real-ip");
  return real?.trim() || null;
}

/**
 * Daraja STK Push callback endpoint. Configure Daraja to call
 * `${NEXT_PUBLIC_APP_URL}/api/mpesa/callback?token=${MPESA_CALLBACK_SECRET}`.
 * Callbacks are authenticated with the shared secret token (and an optional
 * MPESA_CALLBACK_ALLOWED_IPS allowlist) and are never trusted on their own:
 * the stored payload is reconciled via STK Query before any order is marked paid.
 */
export async function POST(request: NextRequest) {
  let payload: unknown = null;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ResultCode: 1, ResultDesc: "Malformed JSON body." }, { status: 400 });
  }
  try {
    const token =
      request.nextUrl.searchParams.get("token") ?? request.headers.get("x-mpesa-callback-token");
    const result = await processMpesaCallback(token, payload, { ip: requestIp(request) });
    return NextResponse.json(result.body, { status: result.httpStatus });
  } catch (error) {
    console.error("[LensMarket] M-Pesa callback processing error:", error);
    return NextResponse.json({ ResultCode: 1, ResultDesc: "Callback processing error." }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({ ok: false, error: "Use POST for M-Pesa callbacks." }, { status: 405 });
}
