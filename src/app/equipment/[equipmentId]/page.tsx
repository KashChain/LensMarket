import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Cpu,
  Fingerprint,
  History,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { CONDITION_LABELS } from "@/lib/constants";
import { getCkbNetwork } from "@/lib/backend";
import { verifyEquipmentById } from "@/lib/services/trust";
import { withStore } from "@/lib/store";
import { formatDate, formatDateTime } from "@/lib/utils";
import { AddressLink, AnchorStatusPill, AnchorTxLink } from "@/components/trust";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ equipmentId: string }>;
}): Promise<Metadata> {
  const { equipmentId } = await params;
  const id = decodeURIComponent(equipmentId);
  const result = await withStore((store) => verifyEquipmentById(store, id, { checkChain: false }));
  return {
    title: result.found ? `Equipment passport ${result.record?.equipment_id}` : "Equipment not found",
    description: "Verify equipment authenticity, ownership history and CKB anchors.",
  };
}

export default async function EquipmentPassportPage({
  params,
}: {
  params: Promise<{ equipmentId: string }>;
}) {
  const { equipmentId } = await params;
  const id = decodeURIComponent(equipmentId);
  const result = await withStore((store) => verifyEquipmentById(store, id));
  if (!result.found || !result.record) notFound();

  const network = getCkbNetwork();
  const record = result.record;
  const recordAnchorConfirmed = record.anchor_status === "confirmed";
  const recordAnchorOk = result.recordChain.verified !== false;

  return (
    <div className="container-page py-8 sm:py-12">
      <nav className="mb-5 flex flex-wrap items-center gap-1.5 text-xs text-ink/50" aria-label="Breadcrumb">
        <Link href="/" className="hover:text-ink">Home</Link><span>/</span>
        <Link href="/marketplace" className="hover:text-ink">Marketplace</Link><span>/</span>
        <span className="text-ink/80">Equipment passport</span>
      </nav>

      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-3xl">
          <p className="eyebrow mb-2 text-brand-strong">CKB equipment passport</p>
          <h1 className="font-display text-3xl font-extrabold leading-tight tracking-tight text-ink sm:text-4xl">
            {result.product?.title ?? record.model}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1 font-mono text-xs font-semibold text-ink">
              <Fingerprint width={13} height={13} className="text-brand-strong" /> {record.equipment_id}
            </span>
            <AnchorStatusPill status={record.anchor_status} />
            {recordAnchorConfirmed && recordAnchorOk ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                <ShieldCheck width={12} height={12} /> Verified on CKB {network}
              </span>
            ) : null}
            {result.product ? (
              <Link
                href={`/marketplace/${result.product.slug}`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-strong hover:underline"
              >
                <ArrowLeft width={12} height={12} /> View listing
              </Link>
            ) : null}
          </div>
        </div>
        <Link
          href={`/verify?type=equipment&code=${encodeURIComponent(record.equipment_id)}`}
          className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-ink px-5 text-sm font-bold text-white hover:bg-ink-soft"
        >
          <ShieldCheck width={16} height={16} /> Verify this passport
        </Link>
      </div>

      <div
        className={`mt-6 flex items-start gap-3 rounded-2xl border p-4 ${
          result.chainIntact ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50"
        }`}
      >
        {result.chainIntact ? (
          <CheckCircle2 width={20} height={20} className="mt-0.5 shrink-0 text-emerald-700" />
        ) : (
          <AlertTriangle width={20} height={20} className="mt-0.5 shrink-0 text-red-700" />
        )}
        <div>
          <p className="text-sm font-bold text-ink">
            {result.chainIntact
              ? "Equipment record and ownership chain integrity verified"
              : "Integrity problem detected in this equipment record"}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-ink/65">
            {result.chainIntact
              ? "The equipment payload recomputes to the stored record hash and every ownership event links back to the previous event hash."
              : "One or more stored hashes or previous-event links do not match the canonical payloads. Treat this record as untrusted."}
          </p>
        </div>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <section className="card p-5 sm:p-7">
            <div className="flex items-center gap-2">
              <Cpu width={18} height={18} className="text-brand-strong" />
              <h2 className="font-display text-xl font-bold text-ink">Equipment identity</h2>
            </div>
            <dl className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-ink/50">Equipment ID</dt>
                <dd className="mt-1 break-all font-mono text-sm font-bold text-ink">{record.equipment_id}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink/50">Model</dt>
                <dd className="mt-1 text-sm font-bold text-ink">{record.model}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink/50">Category</dt>
                <dd className="mt-1 text-sm font-semibold text-ink">{result.categoryName ?? "Uncategorised"}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink/50">Condition</dt>
                <dd className="mt-1 text-sm font-semibold text-ink">{CONDITION_LABELS[record.condition]}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink/50">Current owner</dt>
                <dd className="mt-1 text-sm font-semibold text-ink">{result.currentOwnerName ?? "Unknown"}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink/50">Recorded</dt>
                <dd className="mt-1 text-sm font-semibold text-ink">{formatDate(record.created_at)}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-ink/50">Record hash (SHA-256)</dt>
                <dd className="mt-1 break-all font-mono text-xs text-ink">{record.record_hash}</dd>
                <p className="mt-1 text-[11px] text-ink/50">
                  Recomputed {result.recordIntegrity.matches ? "matches ✓" : "does not match ✗"} the stored record payload.
                </p>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-ink/50">CKB anchor</dt>
                <dd className="mt-1 flex flex-wrap items-center gap-2">
                  <AnchorStatusPill status={record.anchor_status} />
                  <AnchorTxLink status={record.anchor_status} txHash={record.anchor_tx_hash} network={network} />
                  {record.anchored_at ? (
                    <span className="text-xs text-ink/50">{formatDateTime(record.anchored_at)}</span>
                  ) : null}
                </dd>
                <p className="mt-2 text-xs leading-relaxed text-ink/60">{result.recordChain.note}</p>
              </div>
            </dl>
            <details className="mt-5 rounded-xl border border-line bg-paper-warm/40 p-4">
              <summary className="cursor-pointer text-xs font-semibold text-ink/70">
                Canonical record payload
              </summary>
              <pre className="mt-3 overflow-x-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-ink/70">
                {JSON.stringify(record.record_payload, null, 2)}
              </pre>
            </details>
          </section>

          <section className="card p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History width={18} height={18} className="text-brand-strong" />
                <h2 className="font-display text-xl font-bold text-ink">Ownership history</h2>
              </div>
              <span className="text-xs text-ink/50">
                {result.events.length} event{result.events.length === 1 ? "" : "s"} on record
              </span>
            </div>

            {result.events.length === 0 ? (
              <p className="mt-4 text-sm text-ink/55">No ownership events have been recorded for this equipment yet.</p>
            ) : (
              <ol className="mt-5 space-y-4">
                {result.events.map((entry, index) => {
                  const { event, integrity, chain } = entry;
                  const ok =
                    integrity.matches && integrity.chainLinkMatches && integrity.recordHashMatches;
                  return (
                    <li key={event.id} className="relative rounded-2xl border border-line bg-white p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="grid h-6 w-6 place-items-center rounded-full bg-ink text-[11px] font-bold text-brand">
                              {index + 1}
                            </span>
                            <p className="text-sm font-bold text-ink">
                              {event.event_type === "listed" ? "Listed for sale" : "Ownership transferred"}
                            </p>
                            <span className="text-xs text-ink/50">{formatDateTime(event.created_at)}</span>
                          </div>
                          <p className="mt-2 text-xs text-ink/65">
                            {event.event_type === "listed"
                              ? "First recorded holder"
                              : "Transferred"}{" "}
                            {entry.from_name ? (
                              <>
                                from <span className="font-semibold text-ink">{entry.from_name}</span>{" "}
                              </>
                            ) : null}
                            to <span className="font-semibold text-ink">{entry.to_name ?? "Unknown holder"}</span>
                            {entry.order_number ? (
                              <span className="text-ink/50"> · Order {entry.order_number}</span>
                            ) : null}
                          </p>
                        </div>
                        <AnchorStatusPill status={event.anchor_status} />
                      </div>

                      <div className="mt-3 grid gap-2 border-t border-line pt-3 text-[11px] text-ink/55 sm:grid-cols-2">
                        <div>
                          <span className="text-ink/45">Event hash (SHA-256)</span>
                          <p className="break-all font-mono text-ink/75">{event.event_hash}</p>
                        </div>
                        <div>
                          <span className="text-ink/45">Previous event hash</span>
                          <p className="break-all font-mono text-ink/75">
                            {integrity.expectedPreviousHash ?? "Genesis (none)"}
                          </p>
                        </div>
                      </div>

                      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px]">
                        <li className={integrity.matches ? "text-emerald-700" : "text-red-700"}>
                          {integrity.matches ? "✓ Payload hash matches" : "✗ Payload hash mismatch"}
                        </li>
                        <li className={integrity.chainLinkMatches ? "text-emerald-700" : "text-red-700"}>
                          {integrity.chainLinkMatches
                            ? "✓ Chain link intact"
                            : "✗ Previous event link broken"}
                        </li>
                        <li className={integrity.recordHashMatches ? "text-emerald-700" : "text-red-700"}>
                          {integrity.recordHashMatches
                            ? "✓ Bound to equipment record"
                            : "✗ References a different equipment record"}
                        </li>
                      </ul>

                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                        <span className="text-xs font-semibold text-ink/55">CKB anchor:</span>
                        <AnchorTxLink status={event.anchor_status} txHash={event.anchor_tx_hash} network={network} />
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-ink/55">
                        {chain.verified === true ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <CheckCircle2 width={12} height={12} /> {chain.note}
                          </span>
                        ) : chain.verified === false ? (
                          <span className="inline-flex items-center gap-1 text-red-700">
                            <XCircle width={12} height={12} /> {chain.note}
                          </span>
                        ) : (
                          chain.note
                        )}
                      </p>
                      {!ok ? (
                        <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-700">
                          This ownership event failed integrity checks — it may have been altered or removed from the chain.
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>

        <aside className="space-y-4">
          <section className="card p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-ink">
              <ShieldCheck width={17} height={17} className="text-emerald-600" /> Verify on CKB
            </div>
            <p className="mt-3 text-xs leading-relaxed text-ink/60">
              Anyone can independently check this equipment. LensMarket recomputes each SHA-256 hash from the stored
              payload, verifies the ownership chain, and for confirmed anchors checks that the hash appears in the
              committed CKB transaction output data.
            </p>
            <Link
              href={`/verify?type=equipment&code=${encodeURIComponent(record.equipment_id)}`}
              className="mt-4 flex h-10 items-center justify-center rounded-xl border border-line text-xs font-bold text-ink hover:border-ink/30"
            >
              Open public verification
            </Link>
            <Link
              href="/verify"
              className="mt-2 flex h-10 items-center justify-center rounded-xl bg-ink text-xs font-bold text-white hover:bg-ink-soft"
            >
              Verify a receipt or equipment ID
            </Link>
          </section>

          {result.product && result.product.seller_id ? (
            <section className="card p-5">
              <p className="text-xs font-semibold text-ink/50">Sold by</p>
              <p className="mt-1 text-sm font-bold text-ink">{result.product.brand} {result.product.model}</p>
              <p className="mt-1 text-xs text-ink/55">{result.product.location}</p>
              <Link
                href={`/marketplace/${result.product.slug}`}
                className="mt-3 inline-flex text-xs font-semibold text-brand-strong hover:underline"
              >
                View the listing →
              </Link>
            </section>
          ) : null}

          {result.product?.seller_id ? (
            <section className="card p-5">
              <p className="text-xs font-semibold text-ink/50">Network</p>
              <p className="mt-1 text-sm font-bold capitalize text-ink">CKB {network}</p>
              <p className="mt-2 text-[11px] leading-relaxed text-ink/55">
                Anchors are written to the configured CKB network in committed transactions. A simulated anchor is a
                development placeholder and is never broadcast.
              </p>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
