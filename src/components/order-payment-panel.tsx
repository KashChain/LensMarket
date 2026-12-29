"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ccc, useCcc, useSigner } from "@ckb-ccc/connector-react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Loader2,
  PlugZap,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Unplug,
  Wallet,
} from "lucide-react";
import { paymentAction } from "@/app/actions/orders";
import { FormAlert } from "./form-controls";
import { shortAddress } from "@/lib/utils";
import type {
  CkbNetwork,
  CkbStatus,
  MpesaStatus,
  OrderStatus,
  PaymentEnvironment,
  PaymentMethod,
  PaymentStatus,
} from "@/lib/types";

export interface OrderCkbPaymentInfo {
  toAddress: string;
  expectedAmountCkb: string;
  expectedShannon: string;
  network: CkbNetwork;
  txHash: string | null;
  fromAddress: string | null;
  status: CkbStatus;
}

export interface OrderMpesaInfo {
  status: MpesaStatus;
  phoneNumber: string;
  checkoutRequestId: string;
  mpesaReceiptNumber: string | null;
  resultDesc: string | null;
}

export function OrderPaymentPanel({
  orderId,
  orderStatus,
  paymentMethod,
  paymentStatus,
  paymentEnvironment,
  totalKes,
  ckb,
  mpesa,
  mpesaMode,
  simulationAllowed,
  isBuyer,
}: {
  orderId: string;
  orderStatus: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentEnvironment: PaymentEnvironment;
  totalKes: number;
  ckb: OrderCkbPaymentInfo | null;
  mpesa: OrderMpesaInfo | null;
  mpesaMode: "daraja" | "simulation" | "unavailable";
  simulationAllowed: boolean;
  isBuyer: boolean;
}) {
  const router = useRouter();
  const { open, disconnect, client } = useCcc();
  const signer = useSigner();
  const [state, formAction, pending] = useActionState(paymentAction, null);

  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [walletBusy, setWalletBusy] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [walletMessage, setWalletMessage] = useState<string | null>(null);
  const [sentTxHash, setSentTxHash] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (state?.ok) router.refresh();
  }, [state, router]);

  useEffect(() => {
    let cancelled = false;
    if (!signer) {
      setWalletAddress(null);
      return;
    }
    signer
      .getRecommendedAddress()
      .then((address) => {
        if (!cancelled) setWalletAddress(address);
      })
      .catch(() => {
        if (!cancelled) setWalletAddress(null);
      });
    return () => {
      cancelled = true;
    };
  }, [signer]);

  const awaitingPayment = orderStatus === "pending_payment" && paymentStatus !== "successful";
  const expectedPrefix = ckb?.network === "mainnet" ? "ckb1" : "ckt1";
  const wrongNetwork = Boolean(walletAddress && !walletAddress.startsWith(expectedPrefix));
  const activeTxHash = sentTxHash ?? ckb?.txHash ?? null;

  async function verifyCkbHash(txHash: string) {
    setVerifying(true);
    setWalletError(null);
    try {
      const response = await fetch("/api/payments/ckb/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, txHash }),
      });
      const data = (await response.json()) as { ok: boolean; error?: string; message?: string };
      if (data.ok) {
        setWalletMessage(data.message ?? "CKB payment verified.");
        router.refresh();
      } else {
        setWalletError(data.error ?? "The CKB transaction could not be verified.");
      }
    } catch {
      setWalletError(
        "Could not reach LensMarket to verify the transaction. Check your connection, or paste the transaction hash in the manual verification field below.",
      );
    } finally {
      setVerifying(false);
    }
  }

  async function payWithWallet() {
    if (!ckb) return;
    setWalletError(null);
    setWalletMessage(null);
    if (!signer) {
      open();
      return;
    }
    if (!walletAddress) {
      setWalletError("Waiting for your wallet address. Reconnect your CKB wallet and try again.");
      return;
    }
    if (wrongNetwork) {
      setWalletError(
        `Your connected wallet is not on CKB ${ckb.network}. Switch networks in your wallet, reconnect, and try again.`,
      );
      return;
    }
    setWalletBusy(true);
    try {
      const recipient = await ccc.Address.fromString(ckb.toAddress, client);
      const tx = ccc.Transaction.from({
        outputs: [{ capacity: BigInt(ckb.expectedShannon), lock: recipient.script }],
        outputsData: ["0x"],
      });
      await tx.completeInputsByCapacity(signer);
      await tx.completeFeeBy(signer);
      const txHash = await signer.sendTransaction(tx);
      setSentTxHash(txHash);
      setWalletMessage(`Transaction ${txHash.slice(0, 18)}… broadcast. Verifying on CKB ${ckb.network}…`);
      await verifyCkbHash(txHash);
    } catch (error) {
      setWalletError(
        `Your wallet could not send the CKB payment: ${error instanceof Error ? error.message : "unknown error"}`,
      );
    } finally {
      setWalletBusy(false);
    }
  }

  async function copyAddress() {
    if (!ckb) return;
    try {
      await navigator.clipboard.writeText(ckb.toAddress);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable */
    }
  }

  return (
    <section className="card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-display text-xl font-bold text-ink">
          {paymentMethod === "ckb" ? <Wallet width={18} className="text-brand-strong" /> : <Smartphone width={18} className="text-brand-strong" />}
          Payment
        </h2>
        {paymentEnvironment === "simulation" ? (
          <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
            Simulation environment
          </span>
        ) : null}
      </div>

      {paymentStatus === "successful" ? (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <CheckCircle2 width={18} height={18} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-bold">Payment received</p>
            <p className="mt-0.5 text-xs leading-relaxed">
              {paymentEnvironment === "simulation"
                ? "This order was settled in development simulation mode. No real money moved."
                : paymentMethod === "ckb"
                  ? "Your CKB payment was verified on-chain. The purchase is anchored on CKB."
                  : "Your M-Pesa payment was confirmed. The purchase is anchored on CKB."}
            </p>
          </div>
        </div>
      ) : null}

      {!awaitingPayment && paymentStatus !== "successful" ? (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-line bg-paper-warm/50 p-4 text-xs leading-relaxed text-ink/60">
          <AlertTriangle width={16} height={16} className="mt-0.5 shrink-0" />
          This order is {orderStatus.replaceAll("_", " ")} and is no longer awaiting payment.
        </div>
      ) : null}

      {awaitingPayment && !isBuyer ? (
        <p className="mt-4 text-sm text-ink/60">Waiting for the buyer to complete payment.</p>
      ) : null}

      {awaitingPayment && isBuyer ? (
        <div className="mt-4 space-y-5">
          <div className="flex items-center justify-between rounded-xl bg-paper-warm/50 px-4 py-3">
            <span className="text-xs font-semibold text-ink/55">
              {paymentMethod === "ckb" ? "Amount due in CKB" : "Amount due via M-Pesa"}
            </span>
            <span className="text-right">
              {paymentMethod === "ckb" && ckb ? (
                <>
                  <span className="block font-display text-lg font-extrabold text-ink">{ckb.expectedAmountCkb} CKB</span>
                  <span className="block text-[11px] text-ink/50">≈ KES {totalKes.toLocaleString("en-KE")}</span>
                </>
              ) : (
                <span className="font-display text-lg font-extrabold text-ink">KES {totalKes.toLocaleString("en-KE")}</span>
              )}
            </span>
          </div>

          {paymentMethod === "ckb" ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-line p-4">
                <p className="text-xs font-semibold text-ink/55">Pay native CKB on CKB {ckb?.network ?? "testnet"}</p>
                <p className="mt-1 text-xs leading-relaxed text-ink/55">
                  Send exactly at least <span className="font-semibold text-ink">{ckb?.expectedAmountCkb} CKB</span> to
                  the seller&apos;s verified wallet address below from your own CKB wallet. LensMarket verifies the
                  committed on-chain transaction before marking the order paid.
                </p>
                {ckb ? (
                  <>
                    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-paper-warm/60 px-3 py-2">
                      <span className="text-[11px] font-semibold text-ink/45">Seller address</span>
                      <code className="break-all font-mono text-[11px] text-ink" title={ckb.toAddress}>
                        {ckb.toAddress}
                      </code>
                      <button
                        type="button"
                        onClick={copyAddress}
                        className="ml-auto inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2 py-1 text-[11px] font-semibold text-ink/70 hover:border-ink/30"
                      >
                        <Copy width={12} height={12} /> {copied ? "Copied" : "Copy"}
                      </button>
                    </div>

                    {signer ? (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line px-3 py-2">
                        <div className="flex items-center gap-2 text-xs">
                          <PlugZap width={14} className="text-emerald-600" />
                          <span className="font-semibold text-ink">Wallet connected</span>
                          {walletAddress ? (
                            <span className="font-mono text-[11px] text-ink/55" title={walletAddress}>
                              {shortAddress(walletAddress, 12)}
                            </span>
                          ) : (
                            <Loader2 width={13} height={13} className="animate-spin text-ink/40" />
                          )}
                          {wrongNetwork ? (
                            <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700">
                              Wrong network
                            </span>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={() => disconnect()}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink/50 hover:text-ink"
                        >
                          <Unplug width={12} height={12} /> Disconnect
                        </button>
                      </div>
                    ) : null}

                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      {signer ? (
                        <button
                          type="button"
                          onClick={payWithWallet}
                          disabled={walletBusy || verifying || wrongNetwork || !walletAddress}
                          className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-ink px-4 text-sm font-bold text-white hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {walletBusy || verifying ? (
                            <>
                              <Loader2 width={16} height={16} className="animate-spin" /> Sending / verifying…
                            </>
                          ) : (
                            <>
                              <Wallet width={16} height={16} /> Pay {ckb.expectedAmountCkb} CKB with wallet
                            </>
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => open()}
                          className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-ink px-4 text-sm font-bold text-white hover:bg-ink-soft"
                        >
                          <PlugZap width={16} height={16} /> Connect CKB wallet
                        </button>
                      )}
                      {activeTxHash && !verifying ? (
                        <button
                          type="button"
                          onClick={() => verifyCkbHash(activeTxHash)}
                          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-line px-4 text-xs font-bold text-ink hover:border-ink/30"
                        >
                          <RefreshCw width={14} height={14} /> Re-check transaction
                        </button>
                      ) : null}
                    </div>

                    {walletMessage ? (
                      <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                        <CheckCircle2 width={14} height={14} className="mt-0.5 shrink-0" /> {walletMessage}
                      </p>
                    ) : null}
                    {walletError ? (
                      <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800" role="alert">
                        <AlertTriangle width={14} height={14} className="mt-0.5 shrink-0" /> {walletError}
                      </p>
                    ) : null}
                    {sentTxHash || ckb.txHash ? (
                      <p className="mt-2 break-all font-mono text-[10px] text-ink/45">
                        Transaction: {sentTxHash ?? ckb.txHash}
                        {ckb.status === "submitted" ? " · awaiting confirmation" : ""}
                      </p>
                    ) : null}
                  </>
                ) : (
                  <p className="mt-3 text-xs text-red-700">CKB payment details are missing for this order.</p>
                )}
              </div>

              <form action={formAction} className="rounded-xl border border-line p-4">
                <input type="hidden" name="orderId" value={orderId} />
                <label htmlFor="ckb-tx-hash" className="label">
                  Already paid from another wallet? Verify the transaction hash
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="ckb-tx-hash"
                    name="txHash"
                    placeholder="0x… 64 hex characters"
                    className="field flex-1 font-mono text-xs"
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <button
                    type="submit"
                    name="intent"
                    value="ckb_submit"
                    disabled={pending || verifying}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-ink px-4 text-xs font-bold text-ink hover:bg-paper-warm disabled:opacity-60"
                  >
                    {pending ? <Loader2 width={14} height={14} className="animate-spin" /> : <ShieldCheck width={14} height={14} />}
                    Verify on-chain
                  </button>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-ink/45">
                  LensMarket re-checks the transaction on a CKB node and requires a committed output paying the
                  seller&apos;s exact address at least the expected amount.
                </p>
              </form>

              {simulationAllowed ? (
                <form action={formAction} className="rounded-xl border border-dashed border-amber-300 bg-amber-50/60 p-4">
                  <input type="hidden" name="orderId" value={orderId} />
                  <p className="text-xs font-bold text-amber-900">Development simulation</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-amber-800/80">
                    Marks this CKB order as paid without broadcasting anything to CKB. Only available in local
                    development mode for simulated orders.
                  </p>
                  <button
                    type="submit"
                    name="intent"
                    value="ckb_simulate"
                    disabled={pending}
                    className="mt-3 inline-flex h-9 items-center gap-2 rounded-xl border border-amber-300 bg-white px-3 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
                  >
                    {pending ? <Loader2 width={13} height={13} className="animate-spin" /> : null}
                    Simulate successful CKB payment
                  </button>
                </form>
              ) : null}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-line p-4">
                <p className="text-xs font-semibold text-ink/55">Pay with M-Pesa</p>
                {mpesa ? (
                  <div className="mt-2 space-y-1 text-xs text-ink/60">
                    <p>
                      Phone: <span className="font-semibold text-ink">{mpesa.phoneNumber}</span>
                    </p>
                    <p>
                      Status:{" "}
                      <span className="font-semibold capitalize text-ink">{mpesa.status.replaceAll("_", " ")}</span>
                    </p>
                    {mpesa.mpesaReceiptNumber ? (
                      <p>
                        M-Pesa receipt: <span className="font-mono font-semibold text-ink">{mpesa.mpesaReceiptNumber}</span>
                      </p>
                    ) : null}
                    {mpesa.resultDesc ? <p className="text-ink/50">{mpesa.resultDesc}</p> : null}
                  </div>
                ) : (
                  <p className="mt-1 text-xs leading-relaxed text-ink/55">
                    An STK push prompt is sent to your M-Pesa phone. Enter your PIN to complete payment.
                  </p>
                )}

                <form action={formAction} className="mt-3 flex flex-wrap gap-2">
                  <input type="hidden" name="orderId" value={orderId} />
                  {mpesaMode === "unavailable" ? (
                    <p className="text-xs text-red-700">
                      M-Pesa is not configured on this deployment and payment simulation is disabled.
                    </p>
                  ) : null}
                  {(!mpesa || mpesa.status !== "pending") && mpesaMode !== "unavailable" ? (
                    <button
                      type="submit"
                      name="intent"
                      value="mpesa_initiate"
                      disabled={pending}
                      className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-4 text-xs font-bold text-white hover:bg-ink-soft disabled:opacity-60"
                    >
                      {pending ? <Loader2 width={14} height={14} className="animate-spin" /> : <Smartphone width={14} height={14} />}
                      {mpesaMode === "simulation" ? "Create simulated STK push" : "Send M-Pesa STK push"}
                    </button>
                  ) : null}
                  {mpesa && mpesa.status === "pending" ? (
                    <button
                      type="submit"
                      name="intent"
                      value="mpesa_reconcile"
                      disabled={pending}
                      className="inline-flex h-10 items-center gap-2 rounded-xl border border-line px-4 text-xs font-bold text-ink hover:border-ink/30 disabled:opacity-60"
                    >
                      {pending ? <Loader2 width={14} height={14} className="animate-spin" /> : <RefreshCw width={14} height={14} />}
                      Check payment status
                    </button>
                  ) : null}
                </form>

                {simulationAllowed ? (
                  <form action={formAction} className="mt-4 rounded-xl border border-dashed border-amber-300 bg-amber-50/60 p-3">
                    <input type="hidden" name="orderId" value={orderId} />
                    <p className="text-[11px] font-bold text-amber-900">Development simulation controls</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-amber-800/80">
                      Choose the outcome of the simulated STK push. Nothing is sent to Safaricom.
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <button
                        type="submit"
                        name="intent"
                        value="mpesa_simulate_success"
                        disabled={pending || mpesa?.status !== "pending"}
                        className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
                      >
                        Simulate success
                      </button>
                      <button
                        type="submit"
                        name="intent"
                        value="mpesa_simulate_fail"
                        disabled={pending || mpesa?.status !== "pending"}
                        className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-[11px] font-bold text-red-800 hover:bg-red-50 disabled:opacity-50"
                      >
                        Simulate failure
                      </button>
                      <button
                        type="submit"
                        name="intent"
                        value="mpesa_simulate_cancel"
                        disabled={pending || mpesa?.status !== "pending"}
                        className="rounded-lg border border-line bg-white px-3 py-1.5 text-[11px] font-bold text-ink/70 hover:bg-paper-warm disabled:opacity-50"
                      >
                        Simulate cancel
                      </button>
                    </div>
                  </form>
                ) : null}
              </div>
            </div>
          )}
        </div>
      ) : null}

      {state ? <FormAlert state={state} className="mt-4" /> : null}
    </section>
  );
}
