"use client";

import { useState } from "react";
import { Flag, X } from "lucide-react";
import { reportAction } from "@/app/actions/orders";
import { REPORT_REASONS } from "@/lib/constants";
import type { ActionState, ReportTargetType } from "@/lib/types";
import { FormAlert } from "./form-controls";
import { useServerAction } from "./use-server-action";

export function ReportForm({
  targetType,
  productId,
  userId,
  orderId,
  className,
}: {
  targetType: ReportTargetType;
  productId?: string;
  userId?: string;
  orderId?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<ActionState | null>(null);
  const { pending, run } = useServerAction((formData) => reportAction(null, formData));

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={className ?? "inline-flex items-center gap-1.5 text-xs font-medium text-ink/50 underline-offset-2 hover:text-red-700 hover:underline"}
      >
        <Flag width={13} height={13} /> Report {targetType === "listing" ? "this listing" : targetType === "user" ? "this seller" : "this order"}
      </button>
    );
  }

  return (
    <div className="rounded-2xl border border-line bg-paper/60 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-display text-sm font-bold text-ink">Report {targetType}</h3>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close report form" className="text-ink/50 hover:text-ink">
          <X width={16} height={16} />
        </button>
      </div>
      {state?.ok ? (
        <FormAlert state={state} />
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);
            run(formData);
          }}
          className="space-y-3"
        >
          <FormAlert state={state} />
          <input type="hidden" name="target_type" value={targetType} />
          <input type="hidden" name="target_product_id" value={productId ?? ""} />
          <input type="hidden" name="target_user_id" value={userId ?? ""} />
          <input type="hidden" name="target_order_id" value={orderId ?? ""} />
          <div>
            <label htmlFor={`report-reason-${targetType}-${productId ?? userId ?? orderId}`} className="label">Reason</label>
            <select id={`report-reason-${targetType}-${productId ?? userId ?? orderId}`} name="reason" required className="field py-2 text-sm" defaultValue={REPORT_REASONS[0]}>
              {REPORT_REASONS.map((reason) => (
                <option key={reason} value={reason}>{reason}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`report-details-${targetType}-${productId ?? userId ?? orderId}`} className="label">Details (optional)</label>
            <textarea id={`report-details-${targetType}-${productId ?? userId ?? orderId}`} name="details" rows={3} maxLength={1000} className="field text-sm" placeholder="Tell our administrators what happened." />
          </div>
          <button type="submit" disabled={pending} className="rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60">
            {pending ? "Submitting…" : "Submit report"}
          </button>
        </form>
      )}
      <span className="sr-only">{state?.message}</span>
    </div>
  );
}
