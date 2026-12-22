"use server";

import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { enforceRateLimit, rateLimitMessage } from "@/lib/rate-limit";
import { submitReport } from "@/lib/services/misc";
import {
  buyerTransition,
  sellerTransition,
  submitReview,
  type BuyerAction,
} from "@/lib/services/orders";
import {
  initiateMpesaPayment,
  reconcileMpesaPayment,
  simulateCkbPayment,
  simulateMpesaOutcome,
  submitCkbTransactionHash,
  type PaymentActionState,
} from "@/lib/services/payments";
import { ServiceError } from "@/lib/services/users";
import { withStore } from "@/lib/store";
import type { ActionState } from "@/lib/types";
import { failureState, formString, parseWithSchema } from "@/lib/action-utils";
import { disputeSchema, reportSchema, reviewSchema } from "@/lib/validation";

function paymentStateToAction(state: PaymentActionState, okFallback: string): ActionState {
  if (state.ok) {
    return { ok: true, message: state.message ?? okFallback };
  }
  return { ok: false, error: state.error ?? "The payment request failed. Please try again." };
}

function revalidateOrder(orderId: string) {
  revalidatePath(`/orders/${orderId}`);
  revalidatePath("/orders");
  revalidatePath("/seller");
  revalidatePath("/admin");
}

export async function paymentAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Please sign in to continue." };
  const orderId = formString(formData, "orderId");
  const intent = formString(formData, "intent");
  if (!orderId) return { ok: false, error: "Order not specified." };

  const limit = await enforceRateLimit("payment", 60, 10 * 60 * 1000, user.id);
  if (!limit.allowed) return { ok: false, error: rateLimitMessage(limit) };

  try {
    let result: ActionState;
    if (intent === "mpesa_initiate") {
      const state = await withStore((store) => initiateMpesaPayment(store, user, orderId));
      result = paymentStateToAction(state, "M-Pesa request created.");
    } else if (intent === "mpesa_simulate_success" || intent === "mpesa_simulate_fail" || intent === "mpesa_simulate_cancel") {
      const outcome = intent === "mpesa_simulate_success" ? "success" : intent === "mpesa_simulate_fail" ? "fail" : "cancel";
      const state = await withStore((store) => simulateMpesaOutcome(store, user, orderId, outcome));
      result = paymentStateToAction(state, "Simulated M-Pesa outcome applied.");
    } else if (intent === "mpesa_reconcile") {
      const state = await withStore((store) => reconcileMpesaPayment(store, user, orderId));
      result = paymentStateToAction(state, "Payment status checked.");
    } else if (intent === "ckb_simulate") {
      const state = await withStore((store) => simulateCkbPayment(store, user, orderId));
      result = paymentStateToAction(state, "Simulated CKB payment recorded.");
    } else if (intent === "ckb_submit") {
      const txHash = formString(formData, "txHash");
      const state = await withStore((store) => submitCkbTransactionHash(store, user, orderId, txHash));
      result = paymentStateToAction(state, "CKB transaction submitted for verification.");
    } else {
      return { ok: false, error: "Unknown payment action." };
    }
    revalidateOrder(orderId);
    return result;
  } catch (error) {
    return failureState(error, "We could not update this payment right now. Please try again.");
  }
}

export async function orderTransitionAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Please sign in to continue." };
  const orderId = formString(formData, "orderId");
  const intent = formString(formData, "intent");
  try {
    if (intent === "buyer_cancel" || intent === "buyer_complete" || intent === "buyer_dispute") {
      const action: BuyerAction =
        intent === "buyer_cancel" ? "cancel" : intent === "buyer_complete" ? "complete" : "dispute";
      let reason: string | undefined;
      if (action === "dispute") {
        const parsed = parseWithSchema(disputeSchema, { reason: formString(formData, "reason") });
        if (!parsed.ok) return parsed.state;
        reason = parsed.data.reason;
      }
      await withStore((store) => buyerTransition(store, user, orderId, action, reason));
    } else if (
      intent === "seller_processing" ||
      intent === "seller_ready_for_collection" ||
      intent === "seller_shipped" ||
      intent === "seller_delivered" ||
      intent === "seller_cancelled"
    ) {
      const action = intent.slice("seller_".length) as
        | "processing"
        | "ready_for_collection"
        | "shipped"
        | "delivered"
        | "cancelled";
      await withStore((store) => sellerTransition(store, user, orderId, action));
    } else {
      return { ok: false, error: "Unknown order action." };
    }
    revalidateOrder(orderId);
    return { ok: true, message: "Order updated." };
  } catch (error) {
    return failureState(error, "We could not update this order right now. Please try again.");
  }
}

export async function submitReviewAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Please sign in to leave a review." };
  const orderId = formString(formData, "orderId");
  const limit = await enforceRateLimit("review", 10, 10 * 60 * 1000, user.id);
  if (!limit.allowed) return { ok: false, error: rateLimitMessage(limit) };

  const parsed = parseWithSchema(reviewSchema, {
    rating: formString(formData, "rating"),
    title: formString(formData, "title"),
    comment: formString(formData, "comment"),
  });
  if (!parsed.ok) return parsed.state;

  try {
    await withStore((store) =>
      submitReview(store, user, orderId, {
        rating: parsed.data.rating,
        title: parsed.data.title || undefined,
        comment: parsed.data.comment,
      }),
    );
    revalidateOrder(orderId);
    revalidatePath("/marketplace");
    return { ok: true, message: "Thank you — your verified review has been published." };
  } catch (error) {
    return failureState(error, "We could not publish your review right now. Please try again.");
  }
}

export async function reportAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Please sign in to submit a report." };
  const limit = await enforceRateLimit("report", 10, 10 * 60 * 1000, user.id);
  if (!limit.allowed) return { ok: false, error: rateLimitMessage(limit) };

  const parsed = parseWithSchema(reportSchema, {
    target_type: formString(formData, "target_type"),
    target_product_id: formString(formData, "target_product_id"),
    target_user_id: formString(formData, "target_user_id"),
    target_order_id: formString(formData, "target_order_id"),
    reason: formString(formData, "reason"),
    details: formString(formData, "details"),
  });
  if (!parsed.ok) return parsed.state;

  try {
    await withStore((store) => submitReport(store, user, parsed.data));
    return {
      ok: true,
      message: "Report submitted. Our administrators will review it. Thank you for helping keep LensMarket safe.",
    };
  } catch (error) {
    if (error instanceof ServiceError) return failureState(error);
    return failureState(error, "We could not submit your report right now. Please try again.");
  }
}
