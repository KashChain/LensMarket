import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { enforceRateLimit, rateLimitMessage } from "@/lib/rate-limit";
import { submitCkbTransactionHash } from "@/lib/services/payments";
import { withStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * Server-side CKB payment verification. The client submits a tx hash; this
 * endpoint re-checks it against a CKB node, requiring a committed transaction
 * that pays the seller's exact lock script at least the expected amount.
 */
export async function POST(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: "Please sign in to continue." }, { status: 401 });
  const limit = await enforceRateLimit("ckb-verify", 30, 10 * 60 * 1000, user.id);
  if (!limit.allowed) return NextResponse.json({ ok: false, error: rateLimitMessage(limit) }, { status: 429 });

  let body: { orderId?: unknown; txHash?: unknown };
  try {
    body = (await request.json()) as { orderId?: unknown; txHash?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }
  const orderId = typeof body.orderId === "string" ? body.orderId : "";
  const txHash = typeof body.txHash === "string" ? body.txHash : "";
  if (!orderId) return NextResponse.json({ ok: false, error: "Order not specified." }, { status: 400 });

  try {
    const state = await withStore((store) => submitCkbTransactionHash(store, user, orderId, txHash));
    return NextResponse.json(
      { ok: state.ok, error: state.error, message: state.message, state: state.state },
      { status: state.ok ? 200 : 422 },
    );
  } catch (error) {
    console.error("[LensMarket] CKB verification error:", error);
    return NextResponse.json({ ok: false, error: "CKB verification failed unexpectedly." }, { status: 500 });
  }
}
