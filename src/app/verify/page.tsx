import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  History,
  ReceiptText,
  SearchCheck,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { getCkbNetwork } from "@/lib/backend";
import { CONDITION_LABELS } from "@/lib/constants";
import { verifyEquipmentById, verifyReceiptByCode } from "@/lib/services/trust";
import { withStore } from "@/lib/store";
import { formatDate, formatDateTime, formatKes } from "@/lib/utils";
import { AnchorStatusPill, AnchorTxLink } from "@/components/trust";

export const metadata: Metadata = { title: "Verify a receipt or equipment record" };

type VerifyType = "auto" | "receipt" | "equipment";

type BannerTone = "success" | "warning" | "danger";

const BANNER_STYLES: Record<BannerTone, { bg: string; text: string }> = {
  success: { bg: "bg-success-soft", text: "text-emerald-700" },
  warning: { bg: "bg-amber-50", text: "text-amber-700" },
  danger: { bg: "bg-danger-soft", text: "text-red-700" },
};

/**
 * Result banner for one verified record. Green is only used when the stored
 * hashes match AND no CKB anchor check failed; a failed anchor check is shown
 * as a warning even when the off-chain payload is intact.
 */
function VerificationBanner({
  tone,
  titleIcon,
  title,
  description,
}: {
  tone: BannerTone;
  titleIcon: ReactNode;
  title: string;
  description: string;
}) {
  const style = BANNER_STYLES[tone];
  const StatusIcon = tone === "success" ? CheckCircle2 : tone === "danger" ? XCircle : AlertTriangle;
  return (
    <div className={`flex items-start gap-3 p-5 ${style.bg}`}>
      <StatusIcon width={20} height={20} className={`mt-0.5 shrink-0 ${style.text}`} />
      <div>
        <p className="flex items-center gap-2 text-sm font-bold text-ink">
          {titleIcon} {title}
        </p>
        <p className="mt-1 text-xs text-ink/60">{description}</p>
      </div>
    </div>
  );
}

function normalizeType(value: string | undefined): VerifyType {
  if (value === "receipt" || value === "equipment") return value;
  return "auto";
}

export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string; type?: string }>;
}) {
  const { code: rawCode = "", type: rawType } = await searchParams;
  const code = rawCode.trim();
  const type = normalizeType(rawType);
  const network = getCkbNetwork();

  const results = code
    ? await withStore(async (store) => {
        const receipt = type !== "equipment" ? await verifyReceiptByCode(store, code) : null;
        const equipment = type !== "receipt" ? await verifyEquipmentById(store, code) : null;
        return { receipt, equipment };
      })
    : { receipt: null, equipment: null };

  const receiptResult = results.receipt?.found ? results.receipt : null;
  const equipmentResult = results.equipment?.found ? results.equipment : null;
  const searched = Boolean(code);
  const anyFound = Boolean(receiptResult || equipmentResult);

  const receiptAnchorFailed = receiptResult?.chain.verified === false;
  const receiptTone: BannerTone | null = !receiptResult
    ? null
    : !receiptResult.integrity.matches
      ? "danger"
      : receiptAnchorFailed
        ? "warning"
        : "success";

  const equipmentAnchorFailed = equipmentResult
    ? equipmentResult.recordChain.verified === false ||
      equipmentResult.events.some((entry) => entry.chain.verified === false)
    : false;
  const equipmentTone: BannerTone | null = !equipmentResult
    ? null
    : !equipmentResult.chainIntact
      ? "danger"
      : equipmentAnchorFailed
        ? "warning"
        : "success";

  return (
    <div className="container-page py-10 sm:py-16">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-ink text-brand">
            <SearchCheck width={22} />
          </span>
          <div>
            <p className="eyebrow text-brand-strong">Public verification</p>
            <h1 className="font-display text-3xl font-extrabold text-ink">Verify on LensMarket</h1>
          </div>
        </div>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ink/60">
          Check a purchase receipt, a registered equipment passport (equipment ID or record hash), or an ownership
          event hash. LensMarket recomputes every SHA-256 hash from its stored payload and, for confirmed anchors,
          checks the hash inside the committed CKB transaction data.
        </p>

        <form action="/verify" method="get" className="card mt-6 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row">
            <label htmlFor="verify-code" className="sr-only">
              Receipt number, verification code, equipment ID or record hash
            </label>
            <input
              id="verify-code"
              name="code"
              defaultValue={code}
              placeholder="Receipt code, order number, equipment ID or record hash"
              className="field flex-1"
              required
            />
            <select name="type" defaultValue={type} className="field sm:w-44" aria-label="What to verify">
              <option value="auto">Auto-detect</option>
              <option value="receipt">Receipt</option>
              <option value="equipment">Equipment record</option>
            </select>
            <button type="submit" className="rounded-xl bg-ink px-5 py-3 text-sm font-bold text-white hover:bg-ink-soft">
              Verify
            </button>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-ink/45">
            Examples: receipt number <span className="font-mono">LM-RCPT-…</span>, verification code{" "}
            <span className="font-mono">LMV-…</span>, equipment ID <span className="font-mono">LM-EQ-…</span>, or a
            64-character SHA-256 hash.
          </p>
        </form>

        {searched && !anyFound ? (
          <div className="card mt-5 p-6 text-center">
            <p className="font-display text-lg font-bold text-ink">No matching receipt or equipment record found</p>
            <p className="mt-1 text-sm text-ink/55">
              Check the receipt number, verification code, equipment ID or hash and try again. Make sure the
              &ldquo;what to verify&rdquo; selector is set to Auto-detect.
            </p>
          </div>
        ) : null}

        {receiptResult && receiptTone ? (
          <div className="card mt-5 overflow-hidden">
            <VerificationBanner
              tone={receiptTone}
              titleIcon={<ReceiptText width={15} height={15} />}
              title={
                receiptTone === "success"
                  ? "Receipt integrity verified"
                  : receiptTone === "warning"
                    ? "Receipt data matches, but the CKB anchor check failed"
                    : "Receipt integrity mismatch"
              }
              description={
                receiptTone === "success"
                  ? "The stored receipt payload recomputes to the same SHA-256 hash recorded at purchase time."
                  : receiptTone === "warning"
                    ? "The stored receipt payload matches its recorded hash, but a CKB anchor check failed. Treat the on-chain claim as unproven."
                    : "The receipt payload or stored hash does not match. This receipt may have been tampered with."
              }
            />

            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <div>
                <p className="text-xs text-ink/50">Receipt number</p>
                <p className="mt-1 break-all font-mono text-sm font-bold text-ink">{receiptResult.receipt?.receipt_number}</p>
              </div>
              <div>
                <p className="text-xs text-ink/50">Order number</p>
                <p className="mt-1 break-all font-mono text-sm font-bold text-ink">{receiptResult.order?.order_number}</p>
              </div>
              <div>
                <p className="text-xs text-ink/50">Payment status</p>
                <p className="mt-1 text-sm font-bold text-ink">
                  {receiptResult.paymentConfirmed ? "Confirmed" : "Not confirmed"}
                </p>
              </div>
              <div>
                <p className="text-xs text-ink/50">Amount</p>
                <p className="mt-1 text-sm font-bold text-ink">{formatKes(receiptResult.order?.total_kes ?? 0)}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-ink/50">Receipt hash (SHA-256)</p>
                <p className="mt-1 break-all font-mono text-xs text-ink">{receiptResult.receipt?.receipt_hash}</p>
                {receiptResult.integrity.recomputedHash ? (
                  <p
                    className={`mt-1 text-[11px] font-semibold ${
                      receiptResult.integrity.matches ? "text-emerald-700" : "text-red-700"
                    }`}
                  >
                    Recomputed: {receiptResult.integrity.recomputedHash}
                  </p>
                ) : null}
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-ink/50">CKB anchor</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  {receiptResult.receipt ? <AnchorStatusPill status={receiptResult.receipt.anchor_status} /> : null}
                  {receiptResult.receipt ? (
                    <AnchorTxLink
                      status={receiptResult.receipt.anchor_status}
                      txHash={receiptResult.receipt.anchor_tx_hash}
                      network={network}
                    />
                  ) : null}
                  {receiptResult.receipt?.anchored_at ? (
                    <span className="text-xs text-ink/50">{formatDateTime(receiptResult.receipt.anchored_at)}</span>
                  ) : null}
                </div>
                <p
                  className={`mt-2 text-xs leading-relaxed ${
                    receiptResult.chain.verified === true
                      ? "text-emerald-700"
                      : receiptResult.chain.verified === false
                        ? "text-red-700"
                        : "text-ink/60"
                  }`}
                >
                  {receiptResult.chain.note || "No CKB anchor information was recorded."}
                </p>
              </div>

              {receiptResult.items.length > 0 ? (
                <div className="sm:col-span-2">
                  <p className="text-xs text-ink/50">Items</p>
                  <ul className="mt-2 space-y-1.5">
                    {receiptResult.items.map((item) => (
                      <li key={item.id} className="flex items-center justify-between gap-3 text-sm">
                        <span className="text-ink/75">
                          {item.title_snapshot} <span className="text-ink/45">× {item.quantity}</span>
                        </span>
                        <span className="font-semibold text-ink">{formatKes(item.line_total_kes)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {receiptResult.ckbTransaction?.tx_hash ? (
                <div className="sm:col-span-2">
                  <p className="text-xs text-ink/50">CKB payment transaction</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <AnchorTxLink
                      status="confirmed"
                      txHash={receiptResult.ckbTransaction.tx_hash}
                      network={receiptResult.ckbTransaction.network}
                    />
                    <span className="text-xs text-ink/55">
                      {receiptResult.ckbTransaction.expected_amount_ckb} CKB to{" "}
                      <span className="font-mono">{receiptResult.ckbTransaction.to_address}</span>
                    </span>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {equipmentResult && equipmentResult.record && equipmentTone ? (
          <div className="card mt-5 overflow-hidden">
            <VerificationBanner
              tone={equipmentTone}
              titleIcon={<Cpu width={15} height={15} />}
              title={
                equipmentTone === "success"
                  ? "Equipment record and ownership chain verified"
                  : equipmentTone === "warning"
                    ? "Off-chain data matches, but a CKB anchor check failed"
                    : "Equipment record failed integrity checks"
              }
              description={
                equipmentTone === "success"
                  ? "The equipment payload recomputes to its stored record hash, and every ownership event matches its payload, links to the previous event hash, and binds to this equipment record."
                  : equipmentTone === "warning"
                    ? "The equipment and ownership payloads match their stored hashes, but at least one CKB anchor check failed. Treat the on-chain claim as unproven."
                    : "One or more stored hashes or ownership-chain links do not match the canonical payloads, or no ownership history is recorded. Treat this equipment as untrusted."
              }
            />

            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <div>
                <p className="text-xs text-ink/50">Equipment ID</p>
                <p className="mt-1 break-all font-mono text-sm font-bold text-ink">{equipmentResult.record.equipment_id}</p>
              </div>
              <div>
                <p className="text-xs text-ink/50">Model</p>
                <p className="mt-1 text-sm font-bold text-ink">
                  {equipmentResult.product ? `${equipmentResult.product.brand} ${equipmentResult.record.model}` : equipmentResult.record.model}
                </p>
              </div>
              <div>
                <p className="text-xs text-ink/50">Category</p>
                <p className="mt-1 text-sm font-semibold text-ink">{equipmentResult.categoryName ?? "Uncategorised"}</p>
              </div>
              <div>
                <p className="text-xs text-ink/50">Condition</p>
                <p className="mt-1 text-sm font-semibold text-ink">{CONDITION_LABELS[equipmentResult.record.condition]}</p>
              </div>
              <div>
                <p className="text-xs text-ink/50">Current owner</p>
                <p className="mt-1 text-sm font-semibold text-ink">{equipmentResult.currentOwnerName ?? "Unknown"}</p>
              </div>
              <div>
                <p className="text-xs text-ink/50">Registered</p>
                <p className="mt-1 text-sm font-semibold text-ink">{formatDate(equipmentResult.record.created_at)}</p>
              </div>

              <div className="sm:col-span-2">
                <p className="text-xs text-ink/50">Record hash (SHA-256)</p>
                <p className="mt-1 break-all font-mono text-xs text-ink">{equipmentResult.record.record_hash}</p>
                <p
                  className={`mt-1 text-[11px] font-semibold ${
                    equipmentResult.recordIntegrity.matches ? "text-emerald-700" : "text-red-700"
                  }`}
                >
                  {equipmentResult.recordIntegrity.matches
                    ? "✓ Recomputed hash matches the stored record payload"
                    : "✗ Recomputed hash does not match the stored record payload"}
                </p>
              </div>

              <div className="sm:col-span-2">
                <p className="text-xs text-ink/50">CKB anchor</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <AnchorStatusPill status={equipmentResult.record.anchor_status} />
                  <AnchorTxLink
                    status={equipmentResult.record.anchor_status}
                    txHash={equipmentResult.record.anchor_tx_hash}
                    network={network}
                  />
                  {equipmentResult.record.anchored_at ? (
                    <span className="text-xs text-ink/50">{formatDateTime(equipmentResult.record.anchored_at)}</span>
                  ) : null}
                </div>
                <p
                  className={`mt-2 text-xs leading-relaxed ${
                    equipmentResult.recordChain.verified === true
                      ? "text-emerald-700"
                      : equipmentResult.recordChain.verified === false
                        ? "text-red-700"
                        : "text-ink/60"
                  }`}
                >
                  {equipmentResult.recordChain.note || "No CKB anchor information was recorded."}
                </p>
              </div>

              <div className="sm:col-span-2">
                <div className="flex items-center gap-2">
                  <History width={15} height={15} className="text-brand-strong" />
                  <p className="text-xs font-semibold text-ink/60">
                    Ownership history ({equipmentResult.events.length} event{equipmentResult.events.length === 1 ? "" : "s"})
                  </p>
                </div>
                {equipmentResult.events.length === 0 ? (
                  <p className="mt-2 text-xs text-ink/55">No ownership events recorded yet.</p>
                ) : (
                  <ol className="mt-3 space-y-3">
                    {equipmentResult.events.map((entry, index) => {
                      const { event, integrity, chain } = entry;
                      const linkOk = integrity.matches && integrity.chainLinkMatches && integrity.recordHashMatches;
                      return (
                        <li key={event.id} className="rounded-xl border border-line bg-white p-3.5">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <p className="text-xs font-bold text-ink">
                                #{index + 1} · {event.event_type === "listed" ? "Listed for sale" : "Ownership transferred"}
                              </p>
                              <p className="mt-1 text-[11px] text-ink/60">
                                {entry.from_name ? `From ${entry.from_name} ` : "First recorded holder "}
                                {event.event_type === "listed" ? "" : `→ ${entry.to_name ?? "Unknown holder"}`}
                                {entry.order_number ? ` · Order ${entry.order_number}` : ""} · {formatDateTime(event.created_at)}
                              </p>
                            </div>
                            <AnchorStatusPill status={event.anchor_status} />
                          </div>
                          <div className="mt-2 space-y-1 text-[11px]">
                            <p className="break-all font-mono text-ink/60">{event.event_hash}</p>
                            <div className="flex flex-wrap gap-x-3 gap-y-1">
                              <span className={integrity.matches ? "text-emerald-700" : "text-red-700"}>
                                {integrity.matches ? "✓ Payload hash matches" : "✗ Payload hash mismatch"}
                              </span>
                              <span className={integrity.chainLinkMatches ? "text-emerald-700" : "text-red-700"}>
                                {integrity.chainLinkMatches ? "✓ Chain link intact" : "✗ Chain link broken"}
                              </span>
                              <span className={integrity.recordHashMatches ? "text-emerald-700" : "text-red-700"}>
                                {integrity.recordHashMatches ? "✓ Bound to record" : "✗ Wrong record reference"}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 pt-1 text-ink/55">
                              <span>CKB anchor:</span>
                              <AnchorTxLink status={event.anchor_status} txHash={event.anchor_tx_hash} network={network} />
                              {chain.verified === true ? (
                                <span className="inline-flex items-center gap-1 text-emerald-700">
                                  <CheckCircle2 width={12} height={12} /> {chain.note}
                                </span>
                              ) : chain.verified === false ? (
                                <span className="inline-flex items-center gap-1 text-red-700">
                                  <XCircle width={12} height={12} /> {chain.note}
                                </span>
                              ) : (
                                <span>{chain.note}</span>
                              )}
                            </div>
                          </div>
                          {!linkOk ? (
                            <p className="mt-2 rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-700">
                              This event failed integrity checks — the ownership chain may have been altered.
                            </p>
                          ) : null}
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>

              <div className="sm:col-span-2 flex flex-wrap gap-2">
                <Link
                  href={`/equipment/${encodeURIComponent(equipmentResult.record.equipment_id)}`}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-ink px-4 text-xs font-bold text-white hover:bg-ink-soft"
                >
                  Open equipment passport <ArrowRight width={14} height={14} />
                </Link>
                {equipmentResult.product ? (
                  <Link
                    href={`/marketplace/${equipmentResult.product.slug}`}
                    className="inline-flex h-10 items-center rounded-xl border border-line px-4 text-xs font-bold text-ink hover:border-ink/30"
                  >
                    View listing
                  </Link>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}

        <div className="mt-8 flex items-start gap-2.5 rounded-2xl border border-line bg-paper-warm/50 p-4 text-xs leading-relaxed text-ink/60">
          <ShieldCheck width={16} height={16} className="mt-0.5 shrink-0 text-emerald-600" />
          <p>
            Anchors are written to CKB {network} in committed transactions whose output data embeds the SHA-256 hash.
            A simulated anchor is a development placeholder and was never broadcast to CKB. Anyone can inspect the
            transaction on the public CKB explorer using the links above.
          </p>
        </div>
      </div>
    </div>
  );
}
