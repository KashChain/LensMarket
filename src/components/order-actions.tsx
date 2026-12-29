"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Ban,
  CheckCheck,
  Loader2,
  MessageSquarePlus,
  PackageCheck,
  Send,
  Star,
  Truck,
} from "lucide-react";
import { orderTransitionAction, submitReviewAction } from "@/app/actions/orders";
import { FormAlert, SubmitButton } from "./form-controls";
import { BUYER_TRANSITIONS, SELLER_TRANSITIONS } from "@/lib/constants";
import type { OrderStatus, SellerReviewRow } from "@/lib/types";

const SELLER_ACTION_LABELS: Record<string, string> = {
  processing: "Start processing",
  ready_for_collection: "Ready for collection",
  shipped: "Mark as shipped",
  delivered: "Mark as delivered",
  cancelled: "Cancel order",
};

export function OrderActions({
  orderId,
  status,
  isBuyer,
  isSeller,
  review,
}: {
  orderId: string;
  status: OrderStatus;
  isBuyer: boolean;
  isSeller: boolean;
  review: SellerReviewRow | null;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(orderTransitionAction, null);
  const [reviewState, reviewFormAction, reviewPending] = useActionState(submitReviewAction, null);

  useEffect(() => {
    if (state?.ok) router.refresh();
  }, [state, router]);

  useEffect(() => {
    if (reviewState?.ok) router.refresh();
  }, [reviewState, router]);

  const buyerAllowed = BUYER_TRANSITIONS[status] ?? [];
  const sellerAllowed = SELLER_TRANSITIONS[status] ?? [];

  const canBuyerCancel = isBuyer && buyerAllowed.includes("cancelled");
  const canBuyerComplete = isBuyer && buyerAllowed.includes("completed");
  const canBuyerDispute = isBuyer && buyerAllowed.includes("disputed");
  const canReview = isBuyer && status === "completed" && !review;
  const sellerActions = isSeller ? sellerAllowed : [];

  if (!canBuyerCancel && !canBuyerComplete && !canBuyerDispute && sellerActions.length === 0 && !canReview) {
    return null;
  }

  return (
    <div className="space-y-5">
      {(canBuyerCancel || canBuyerComplete || sellerActions.length > 0) ? (
        <section className="card p-5 sm:p-6">
          <h2 className="font-display text-xl font-bold text-ink">Order actions</h2>
          <form action={formAction} className="mt-4 space-y-3">
            <input type="hidden" name="orderId" value={orderId} />
            <div className="flex flex-wrap gap-2">
              {canBuyerCancel ? (
                <button
                  type="submit"
                  name="intent"
                  value="buyer_cancel"
                  disabled={pending}
                  className="inline-flex h-10 items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 text-xs font-bold text-red-800 hover:bg-red-100 disabled:opacity-60"
                >
                  {pending ? <Loader2 width={14} height={14} className="animate-spin" /> : <Ban width={14} height={14} />}
                  Cancel order
                </button>
              ) : null}
              {canBuyerComplete ? (
                <button
                  type="submit"
                  name="intent"
                  value="buyer_complete"
                  disabled={pending}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-4 text-xs font-bold text-white hover:bg-ink-soft disabled:opacity-60"
                >
                  {pending ? <Loader2 width={14} height={14} className="animate-spin" /> : <CheckCheck width={14} height={14} />}
                  Confirm receipt &amp; complete
                </button>
              ) : null}
              {sellerActions.map((action) => (
                <button
                  key={action}
                  type="submit"
                  name="intent"
                  value={`seller_${action}`}
                  disabled={pending}
                  className={
                    action === "cancelled"
                      ? "inline-flex h-10 items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 text-xs font-bold text-red-800 hover:bg-red-100 disabled:opacity-60"
                      : "inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-4 text-xs font-bold text-white hover:bg-ink-soft disabled:opacity-60"
                  }
                >
                  {pending ? (
                    <Loader2 width={14} height={14} className="animate-spin" />
                  ) : action === "shipped" ? (
                    <Truck width={14} height={14} />
                  ) : action === "delivered" ? (
                    <PackageCheck width={14} height={14} />
                  ) : action === "cancelled" ? (
                    <Ban width={14} height={14} />
                  ) : (
                    <Send width={14} height={14} />
                  )}
                  {SELLER_ACTION_LABELS[action] ?? action.replaceAll("_", " ")}
                </button>
              ))}
            </div>
          </form>
          <FormAlert state={state} className="mt-3" />
        </section>
      ) : null}

      {canBuyerDispute ? (
        <section className="card p-5 sm:p-6">
          <h2 className="flex items-center gap-2 font-display text-xl font-bold text-ink">
            <AlertTriangle width={18} className="text-amber-600" /> Report a problem
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-ink/55">
            Open a dispute if the item is not as described or something went wrong. An administrator will review the
            order and help resolve it.
          </p>
          <form action={formAction} className="mt-3 space-y-3">
            <input type="hidden" name="orderId" value={orderId} />
            <input type="hidden" name="intent" value="buyer_dispute" />
            <textarea
              name="reason"
              rows={3}
              required
              minLength={10}
              placeholder="Describe the problem (at least 10 characters)"
              className="field"
            />
            <button
              type="submit"
              disabled={pending}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
            >
              {pending ? <Loader2 width={14} height={14} className="animate-spin" /> : <AlertTriangle width={14} height={14} />}
              Open dispute
            </button>
            <FormAlert state={state} />
          </form>
        </section>
      ) : null}

      {canReview ? (
        <section className="card p-5 sm:p-6">
          <h2 className="flex items-center gap-2 font-display text-xl font-bold text-ink">
            <MessageSquarePlus width={18} className="text-brand-strong" /> Review this seller
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-ink/55">
            Your review is marked as a verified purchase and helps other buyers on LensMarket.
          </p>
          <form action={reviewFormAction} className="mt-4 space-y-3">
            <input type="hidden" name="orderId" value={orderId} />
            <div>
              <label htmlFor="review-rating" className="label">
                Rating
              </label>
              <select id="review-rating" name="rating" defaultValue="5" className="field">
                {[5, 4, 3, 2, 1].map((value) => (
                  <option key={value} value={value}>
                    {value} star{value === 1 ? "" : "s"}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="review-title" className="label">
                Title (optional)
              </label>
              <input id="review-title" name="title" maxLength={100} className="field" placeholder="Great seller, item as described" />
            </div>
            <div>
              <label htmlFor="review-comment" className="label">
                Your review
              </label>
              <textarea
                id="review-comment"
                name="comment"
                rows={4}
                required
                minLength={10}
                maxLength={1500}
                className="field"
                placeholder="Share your experience with the equipment and the seller."
              />
            </div>
            <SubmitButton pending={reviewPending} pendingText="Publishing…" className="inline-flex items-center gap-2">
              <Star width={14} height={14} /> Publish verified review
            </SubmitButton>
            <FormAlert state={reviewState} />
          </form>
        </section>
      ) : null}

      {review && isBuyer ? (
        <section className="card p-5 sm:p-6">
          <h2 className="font-display text-lg font-bold text-ink">Your review</h2>
          <p className="mt-2 text-sm text-ink/60">
            You rated this seller {review.rating}/5
            {review.title ? ` — “${review.title}”` : ""}.
          </p>
        </section>
      ) : null}
    </div>
  );
}
