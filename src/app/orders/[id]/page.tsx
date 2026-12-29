import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Box,
  Clock,
  CreditCard,
  ExternalLink,
  Fingerprint,
  MapPin,
  ReceiptText,
  ShieldCheck,
  User,
} from "lucide-react";
import { requireSessionUser } from "@/lib/auth";
import { getCkbNetwork, getMpesaMode, isPaymentSimulationAllowed } from "@/lib/backend";
import { ckbTxExplorerUrl } from "@/lib/ckb-links";
import {
  CKB_STATUS_LABELS,
  DELIVERY_METHOD_LABELS,
  ORDER_STATUS_DESCRIPTIONS,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_TONES,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  PAYMENT_STATUS_TONES,
} from "@/lib/constants";
import { getOrderForViewer } from "@/lib/services/orders";
import { withStore } from "@/lib/store";
import { formatDateTime, formatKes } from "@/lib/utils";
import { OrderActions } from "@/components/order-actions";
import { OrderPaymentPanel } from "@/components/order-payment-panel";
import { AnchorStatusPill, AnchorTxLink } from "@/components/trust";

export const metadata: Metadata = { title: "Order details" };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireSessionUser(`/orders/${id}`);
  const order = await withStore((store) => getOrderForViewer(store, id, user));
  if (!order) notFound();

  const isBuyer = user.id === order.buyer_id;
  const isSeller = user.id === order.seller_id;
  const network = getCkbNetwork();
  const simulationAllowed = isPaymentSimulationAllowed() && order.payment_environment === "simulation";
  const receipt = order.receipt;
  const ckbTx = order.ckb_transaction;
  const mpesaTx = order.mpesa_transaction;
  const firstEquipmentId = order.items.find((item) => item.equipment_id)?.equipment_id ?? null;

  return (
    <div className="container-page py-8 sm:py-12">
      <nav className="mb-5 flex flex-wrap items-center gap-1.5 text-xs text-ink/50" aria-label="Breadcrumb">
        <Link href="/" className="hover:text-ink">Home</Link>
        <span>/</span>
        <Link href={isSeller ? "/seller" : "/dashboard"} className="hover:text-ink">
          {isSeller ? "Seller studio" : "Dashboard"}
        </Link>
        <span>/</span>
        <span className="font-mono text-ink/80">{order.order_number}</span>
      </nav>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="eyebrow mb-2 text-brand-strong">Order details</p>
          <h1 className="font-display text-3xl font-extrabold text-ink">{order.order_number}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                ORDER_STATUS_TONES[order.status]
              }`}
            >
              {ORDER_STATUS_LABELS[order.status]}
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                PAYMENT_STATUS_TONES[order.payment_status]
              }`}
            >
              {PAYMENT_METHOD_LABELS[order.payment_method]} · {PAYMENT_STATUS_LABELS[order.payment_status]}
            </span>
            {order.payment_environment === "simulation" ? (
              <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                Simulated
              </span>
            ) : null}
            {order.is_demo ? (
              <span className="inline-flex items-center rounded-full border border-line bg-paper-warm px-2.5 py-0.5 text-[11px] font-semibold text-ink/60">
                Demo order
              </span>
            ) : null}
          </div>
          <p className="mt-2 max-w-xl text-xs leading-relaxed text-ink/55">
            {ORDER_STATUS_DESCRIPTIONS[order.status]}
          </p>
        </div>
        <Link
          href={isSeller ? "/seller" : "/dashboard"}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-line px-4 text-xs font-bold text-ink hover:border-ink/30"
        >
          <ArrowLeft width={14} height={14} /> Back to {isSeller ? "seller studio" : "dashboard"}
        </Link>
      </div>

      <div className="mt-7 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <section className="card p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <Box width={18} className="text-brand-strong" />
              <h2 className="font-display text-xl font-bold text-ink">Items</h2>
            </div>
            <div className="mt-4 space-y-3">
              {order.items.map((item) => (
                <div key={item.id} className="flex gap-3 border-b border-line pb-3 last:border-0 last:pb-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {item.image_url_snapshot ? (
                    <img src={item.image_url_snapshot} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
                  ) : (
                    <div className="grid h-16 w-16 shrink-0 place-items-center rounded-xl bg-paper-warm text-ink/30">
                      <Box width={20} />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-ink">{item.title_snapshot}</p>
                    <p className="mt-1 text-xs text-ink/50">
                      Qty {item.quantity} · {formatKes(item.unit_price_kes)} each
                    </p>
                    {item.equipment_id ? (
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="inline-flex items-center gap-1 rounded-full border border-line bg-paper-warm/60 px-2 py-0.5 font-mono text-ink/65">
                          <Fingerprint width={11} /> {item.equipment_id}
                        </span>
                        <Link
                          href={`/equipment/${encodeURIComponent(item.equipment_id)}`}
                          className="font-semibold text-brand-strong hover:underline"
                        >
                          Equipment passport →
                        </Link>
                      </div>
                    ) : null}
                  </div>
                  <p className="shrink-0 text-sm font-bold text-ink">{formatKes(item.line_total_kes)}</p>
                </div>
              ))}
            </div>
          </section>

          <OrderPaymentPanel
            orderId={order.id}
            orderStatus={order.status}
            paymentMethod={order.payment_method}
            paymentStatus={order.payment_status}
            paymentEnvironment={order.payment_environment}
            totalKes={order.total_kes}
            ckb={
              ckbTx
                ? {
                    toAddress: ckbTx.to_address,
                    expectedAmountCkb: ckbTx.expected_amount_ckb,
                    expectedShannon: ckbTx.expected_amount_shannon,
                    network: ckbTx.network,
                    txHash: ckbTx.tx_hash,
                    fromAddress: ckbTx.from_address,
                    status: ckbTx.status,
                  }
                : null
            }
            mpesa={
              mpesaTx
                ? {
                    status: mpesaTx.status,
                    phoneNumber: mpesaTx.phone_number,
                    checkoutRequestId: mpesaTx.checkout_request_id,
                    mpesaReceiptNumber: mpesaTx.mpesa_receipt_number,
                    resultDesc: mpesaTx.result_desc,
                  }
                : null
            }
            mpesaMode={getMpesaMode()}
            simulationAllowed={simulationAllowed}
            isBuyer={isBuyer}
          />

          {receipt ? (
            <section className="card p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ReceiptText width={18} className="text-brand-strong" />
                  <h2 className="font-display text-xl font-bold text-ink">Purchase receipt &amp; CKB anchor</h2>
                </div>
                <AnchorStatusPill status={receipt.anchor_status} />
              </div>
              <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                <div>
                  <dt className="text-[11px] font-semibold text-ink/45">Receipt number</dt>
                  <dd className="mt-0.5 break-all font-mono text-xs font-bold text-ink">{receipt.receipt_number}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold text-ink/45">Verification code</dt>
                  <dd className="mt-0.5 break-all font-mono text-xs font-bold text-ink">{receipt.verification_code}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-[11px] font-semibold text-ink/45">Receipt hash (SHA-256)</dt>
                  <dd className="mt-0.5 break-all font-mono text-[11px] text-ink/70">{receipt.receipt_hash}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-[11px] font-semibold text-ink/45">CKB anchor transaction</dt>
                  <dd className="mt-1 flex flex-wrap items-center gap-2">
                    <AnchorTxLink status={receipt.anchor_status} txHash={receipt.anchor_tx_hash} network={network} />
                    {receipt.anchored_at ? (
                      <span className="text-[11px] text-ink/45">{formatDateTime(receipt.anchored_at)}</span>
                    ) : null}
                    {receipt.environment === "simulation" ? (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                        Simulation receipt
                      </span>
                    ) : null}
                  </dd>
                </div>
                {ckbTx?.tx_hash ? (
                  <div className="sm:col-span-2">
                    <dt className="text-[11px] font-semibold text-ink/45">
                      CKB payment transaction
                      {ckbTx.status === "confirmed" ? (
                        <span className="ml-1.5 font-normal text-ink/40">
                          · {CKB_STATUS_LABELS[ckbTx.status]}
                        </span>
                      ) : ckbTx.status !== "simulated" ? (
                        <span className="ml-1.5 font-normal text-ink/40">
                          · {CKB_STATUS_LABELS[ckbTx.status]}
                        </span>
                      ) : null}
                    </dt>
                    <dd className="mt-0.5 flex flex-wrap items-center gap-2">
                      {ckbTx.status === "confirmed" ? (
                        <a
                          href={ckbTxExplorerUrl(ckbTx.tx_hash, ckbTx.network)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 break-all font-mono text-xs text-brand-strong hover:underline"
                        >
                          {ckbTx.tx_hash} <ExternalLink width={12} height={12} className="shrink-0" />
                        </a>
                      ) : (
                        <span className="break-all font-mono text-[11px] text-ink/60">{ckbTx.tx_hash}</span>
                      )}
                    </dd>
                  </div>
                ) : null}
              </dl>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href={`/verify?type=receipt&code=${encodeURIComponent(receipt.verification_code)}`}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-ink px-4 text-xs font-bold text-white hover:bg-ink-soft"
                >
                  <ShieldCheck width={14} height={14} /> Verify receipt publicly
                </Link>
                {firstEquipmentId ? (
                  <Link
                    href={`/equipment/${encodeURIComponent(firstEquipmentId)}`}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-line px-4 text-xs font-bold text-ink hover:border-ink/30"
                  >
                    <Fingerprint width={14} height={14} /> View equipment passport
                  </Link>
                ) : null}
              </div>
            </section>
          ) : null}

          <OrderActions
            orderId={order.id}
            status={order.status}
            isBuyer={isBuyer}
            isSeller={isSeller}
            review={order.review}
          />
        </div>

        <aside className="space-y-4">
          <section className="card p-5">
            <h2 className="font-display text-lg font-bold text-ink">Summary</h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-ink/55">Subtotal</dt>
                <dd className="font-semibold text-ink">{formatKes(order.subtotal_kes)}</dd>
              </div>
              {ckbTx && order.payment_method === "ckb" ? (
                <div className="flex items-center justify-between">
                  <dt className="text-ink/55">CKB amount</dt>
                  <dd className="font-semibold text-ink">{ckbTx.expected_amount_ckb} CKB</dd>
                </div>
              ) : null}
              <div className="flex items-center justify-between border-t border-line pt-3">
                <dt className="font-semibold text-ink/60">Total</dt>
                <dd className="font-display text-2xl font-extrabold text-ink">{formatKes(order.total_kes)}</dd>
              </div>
            </dl>
            <div className="mt-4 space-y-2 border-t border-line pt-4 text-xs text-ink/60">
              <p className="flex items-start gap-2">
                <CreditCard width={14} className="mt-0.5 shrink-0 text-ink/40" />
                <span>
                  <span className="font-semibold text-ink">{PAYMENT_METHOD_LABELS[order.payment_method]}</span> ·{" "}
                  {PAYMENT_STATUS_LABELS[order.payment_status]}
                  {order.paid_at ? ` · ${formatDateTime(order.paid_at)}` : ""}
                </span>
              </p>
              <p className="flex items-start gap-2">
                <MapPin width={14} className="mt-0.5 shrink-0 text-ink/40" />
                <span>
                  {DELIVERY_METHOD_LABELS[order.delivery_method]}
                  {order.delivery_address ? ` — ${order.delivery_address}` : ""}
                </span>
              </p>
              <p className="flex items-start gap-2">
                <Clock width={14} className="mt-0.5 shrink-0 text-ink/40" />
                <span>Placed {formatDateTime(order.created_at)}</span>
              </p>
              {order.completed_at ? (
                <p className="flex items-start gap-2">
                  <Clock width={14} className="mt-0.5 shrink-0 text-ink/40" />
                  <span>Completed {formatDateTime(order.completed_at)}</span>
                </p>
              ) : null}
            </div>
          </section>

          <section className="card p-5">
            <h2 className="font-display text-lg font-bold text-ink">Parties</h2>
            <div className="mt-3 space-y-4 text-xs">
              <div>
                <p className="flex items-center gap-1.5 font-semibold text-ink/45">
                  <User width={12} /> Buyer
                </p>
                <p className="mt-1 text-sm font-bold text-ink">{order.buyer.display_name}</p>
                {isSeller || user.role === "admin" ? (
                  <p className="mt-0.5 break-all text-ink/55">
                    {order.buyer.email}
                    {order.buyer.phone ? ` · ${order.buyer.phone}` : ""}
                  </p>
                ) : null}
              </div>
              <div>
                <p className="flex items-center gap-1.5 font-semibold text-ink/45">
                  <User width={12} /> Seller
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-sm font-bold text-ink">
                  {order.seller.business_slug ? (
                    <Link href={`/sellers/${order.seller.business_slug}`} className="hover:text-brand-strong">
                      {order.seller.display_name}
                    </Link>
                  ) : (
                    order.seller.display_name
                  )}
                </p>
                {order.seller.ckb_address ? (
                  <p className="mt-1 break-all font-mono text-[10px] text-ink/45" title={order.seller.ckb_address}>
                    <span className="font-sans">CKB wallet: </span>
                    {order.seller.ckb_address}
                  </p>
                ) : null}
              </div>
              {order.buyer_note ? (
                <div>
                  <p className="font-semibold text-ink/45">Note for the seller</p>
                  <p className="mt-1 whitespace-pre-line leading-relaxed text-ink/65">{order.buyer_note}</p>
                </div>
              ) : null}
              {order.dispute_reason ? (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3">
                  <p className="font-semibold text-red-700">Dispute reason</p>
                  <p className="mt-1 leading-relaxed text-red-800">{order.dispute_reason}</p>
                </div>
              ) : null}
            </div>
          </section>

          <section className="card p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-ink">
              <ShieldCheck width={16} className="text-emerald-600" /> CKB trust trail
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink/60">
              When payment settles, LensMarket anchors a tamper-evident receipt on CKB {network} and records the
              equipment ownership transfer in the same equipment passport.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link
                href={receipt ? `/verify?type=receipt&code=${encodeURIComponent(receipt.verification_code)}` : "/verify"}
                className="inline-flex h-9 items-center rounded-xl border border-line px-3 text-[11px] font-bold text-ink hover:border-ink/30"
              >
                Public verification
              </Link>
              {firstEquipmentId ? (
                <Link
                  href={`/equipment/${encodeURIComponent(firstEquipmentId)}`}
                  className="inline-flex h-9 items-center rounded-xl border border-line px-3 text-[11px] font-bold text-ink hover:border-ink/30"
                >
                  Equipment passport
                </Link>
              ) : null}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
