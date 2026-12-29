"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Anchor, CheckCircle2, Clock, Loader2, RefreshCw, ShieldAlert } from "lucide-react";
import { adminAction } from "@/app/actions/admin";
import { AnchorStatusPill, AnchorTxLink } from "./trust";
import { FormAlert } from "./form-controls";
import { formatDateTime } from "@/lib/utils";
import type { AnchorStatus, CkbNetwork } from "@/lib/types";

export interface AnchorQueueRow {
  kind: "receipt" | "equipment" | "ownership";
  id: string;
  label: string;
  reference: string;
  status: AnchorStatus;
  txHash: string | null;
  createdAt: string;
}

const KIND_LABELS: Record<AnchorQueueRow["kind"], string> = {
  receipt: "Receipt",
  equipment: "Equipment",
  ownership: "Ownership",
};

const STATUS_ORDER: AnchorStatus[] = ["confirmed", "submitted", "unanchored", "failed", "simulated"];

export function AdminAnchorQueue({
  items,
  network,
  anchorMode,
}: {
  items: AnchorQueueRow[];
  network: CkbNetwork;
  anchorMode: string;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(adminAction, null);

  useEffect(() => {
    if (state?.ok) router.refresh();
  }, [state, router]);

  const counts = STATUS_ORDER.map((status) => ({
    status,
    count: items.filter((item) => item.status === status).length,
  }));
  const actionable = items.filter((item) => item.status !== "confirmed");
  const visibleItems = items.slice(0, 60);

  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <Anchor width={18} className="text-brand-strong" />
          <h2 className="font-display text-xl font-bold text-ink">CKB anchor queue</h2>
        </div>
        <span className="rounded-full border border-line bg-paper-warm/60 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-ink/60">
          CKB {network} · mode: {anchorMode}
        </span>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-ink/60">
        Receipts, equipment records and ownership events are anchored on CKB. Failed or unanchored items can be
        retried here; submitted transactions can be re-checked for confirmation. Simulated anchors are development
        placeholders and are never real transactions.
      </p>

      {anchorMode !== "live" ? (
        <p className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-900">
          <ShieldAlert width={14} className="mt-0.5 shrink-0" />
          Live anchoring is not active on this deployment (mode: {anchorMode}). Retries will not broadcast real CKB
          transactions until CKB_ANCHOR_MODE=live and a funded operator key are configured.
        </p>
      ) : null}

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {counts.map(({ status, count }) => (
          <div key={status} className="rounded-xl border border-line bg-paper-warm/40 px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-ink/45">{status}</p>
            <p className="mt-0.5 font-display text-xl font-bold text-ink">{count}</p>
          </div>
        ))}
      </div>

      <div className="mt-4">
        <FormAlert state={state} />
      </div>

      {items.length === 0 ? (
        <p className="mt-4 text-sm text-ink/55">
          No anchors yet. Anchors appear here after sellers list equipment or buyers complete purchases.
        </p>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {visibleItems.map((item) => {
            const needsRetry = item.status === "failed" || item.status === "unanchored" || item.status === "simulated";
            const awaitingConfirmation = item.status === "submitted";
            return (
              <li key={`${item.kind}:${item.id}`} className="rounded-xl border border-line bg-white p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full border border-line bg-paper-warm/60 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink/55">
                        {KIND_LABELS[item.kind]}
                      </span>
                      <p className="text-sm font-bold text-ink">{item.label}</p>
                      <AnchorStatusPill status={item.status} />
                    </div>
                    <p className="mt-1 text-[11px] text-ink/50">
                      Ref: <span className="font-mono">{item.reference}</span> · {formatDateTime(item.createdAt)}
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-ink/45">
                      <span>Tx:</span>
                      <AnchorTxLink status={item.status} txHash={item.txHash} network={network} />
                    </p>
                  </div>

                  {needsRetry || awaitingConfirmation ? (
                    <form action={formAction} className="shrink-0">
                      <input type="hidden" name="kind" value={item.kind} />
                      <input type="hidden" name="targetId" value={item.id} />
                      <input
                        type="hidden"
                        name="intent"
                        value={awaitingConfirmation ? "anchor_check" : "anchor_retry"}
                      />
                      <button
                        type="submit"
                        disabled={pending}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-2 text-[11px] font-bold text-ink hover:border-ink/30 disabled:opacity-50"
                      >
                        {pending ? (
                          <Loader2 width={13} height={13} className="animate-spin" />
                        ) : awaitingConfirmation ? (
                          <Clock width={13} height={13} />
                        ) : (
                          <RefreshCw width={13} height={13} />
                        )}
                        {awaitingConfirmation ? "Check confirmation" : "Anchor / retry"}
                      </button>
                    </form>
                  ) : item.status === "confirmed" ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle2 width={13} /> Confirmed on CKB
                    </span>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {items.length > visibleItems.length ? (
        <p className="mt-3 text-[11px] text-ink/45">
          Showing the {visibleItems.length} highest-priority anchors of {items.length}. Confirmed anchors are moved to
          the bottom of the queue.
        </p>
      ) : null}

      {actionable.length === 0 && items.length > 0 ? (
        <p className="mt-4 flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
          <CheckCircle2 width={14} /> Every anchor in the queue is confirmed on CKB.
        </p>
      ) : null}
    </section>
  );
}
