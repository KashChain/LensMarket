import { getMpesaMode, isPaymentSimulationAllowed } from "../backend";
import { verifyCkbPaymentOnChain } from "../ckb-server";
import { ORDER_STATUS_LABELS } from "../constants";
import { newId, randomCode, safeEqual, sha256Hex } from "../crypto";
import { MpesaError, initiateStkPush, queryStkStatus } from "../mpesa";
import { withStore, type DataStore } from "../store";
import type {
  MpesaStatus,
  OrderStatus,
  PaymentEnvironment,
  PaymentMethod,
  PaymentStatus,
  SessionUser,
} from "../types";
import {
  notifyAdmins,
  nowIso,
  settleSuccessfulPayment,
  writeAuditLog,
} from "./orders";

export interface PaymentState {
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  latestMethod: PaymentMethod;
  providerRef: string | null;
  failureReason: string | null;
  environment: PaymentEnvironment;
  hasPendingAttempt: boolean;
  pendingAttemptEnvironment: PaymentEnvironment | null;
  pendingAttemptId: string | null;
}

export interface PaymentActionState {
  ok: boolean;
  error?: string;
  message?: string;
  simulated?: boolean;
  state?: PaymentState | null;
}

export async function getPaymentState(store: DataStore, orderId: string): Promise<PaymentState | null> {
  const order = await store.get("orders", orderId);
  if (!order) return null;
  const payments = (await store.all("payments"))
    .filter((payment) => payment.order_id === orderId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const successful = payments.find((payment) => payment.status === "successful") ?? null;
  const pending = payments.find((payment) => payment.status === "pending") ?? null;
  const latest = successful ?? pending ?? payments[0] ?? null;
  return {
    orderStatus: order.status,
    paymentStatus: order.payment_status,
    paymentMethod: order.payment_method,
    latestMethod: latest?.method ?? order.payment_method,
    providerRef: successful?.provider_ref ?? pending?.provider_ref ?? latest?.provider_ref ?? null,
    failureReason: pending ? null : (latest?.failure_reason ?? null),
    environment: order.payment_environment,
    hasPendingAttempt: Boolean(pending),
    pendingAttemptEnvironment: pending?.environment ?? null,
    pendingAttemptId: pending?.id ?? null,
  };
}

/* ------------------------------ M-Pesa flow ------------------------------ */

export async function initiateMpesaPayment(
  store: DataStore,
  buyer: SessionUser,
  orderId: string,
): Promise<PaymentActionState> {
  const order = await store.get("orders", orderId);
  if (!order) return { ok: false, error: "Order not found." };
  if (order.buyer_id !== buyer.id) {
    return { ok: false, error: "You do not have permission to pay for this order." };
  }
  if (order.payment_method !== "mpesa") {
    return { ok: false, error: "This order is set to be paid with CKB, not M-Pesa." };
  }
  if (order.status !== "pending_payment") {
    return {
      ok: false,
      error: `This order is already "${ORDER_STATUS_LABELS[order.status]}" and cannot be paid again.`,
    };
  }
  const mode = getMpesaMode();
  if (mode === "unavailable") {
    return {
      ok: false,
      error:
        "M-Pesa is not configured on this deployment (Daraja credentials are missing) and payment simulation is switched off. Choose CKB or contact the seller.",
    };
  }

  const [allPayments, allMpesa] = await Promise.all([
    store.all("payments"),
    store.all("mpesa_transactions"),
  ]);
  const payments = allPayments
    .filter((payment) => payment.order_id === order.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const now = nowIso();

  const cancelPendingAttempts = async (reason: string) => {
    for (const payment of payments) {
      if (payment.status !== "pending") continue;
      await store.update("payments", payment.id, {
        status: "cancelled",
        failure_reason: reason,
        updated_at: now,
      });
      for (const tx of allMpesa) {
        if (tx.payment_id === payment.id && tx.status === "pending") {
          await store.update("mpesa_transactions", tx.id, {
            status: "cancelled",
            result_desc: reason,
            updated_at: now,
          });
        }
      }
    }
  };

  /* --------------------------- Simulation mode --------------------------- */
  if (mode === "simulation") {
    if (!isPaymentSimulationAllowed()) {
      return { ok: false, error: "M-Pesa is unavailable and payment simulation is disabled." };
    }
    if (order.payment_environment !== "simulation") {
      return {
        ok: false,
        error: "This order requires a live payment and cannot be paid with simulated money.",
      };
    }
    await cancelPendingAttempts("Superseded by a new simulated payment attempt.");
    const paymentId = newId();
    await store.insert("payments", {
      id: paymentId,
      order_id: order.id,
      method: "mpesa",
      amount_kes: order.total_kes,
      amount_ckb: null,
      status: "pending",
      environment: "simulation",
      provider_ref: null,
      failure_reason: null,
      created_at: now,
      updated_at: now,
      completed_at: null,
    });
    const checkoutRequestId = `ws_CO_SIM_${randomCode(14)}`;
    await store.insert("mpesa_transactions", {
      id: newId(),
      order_id: order.id,
      payment_id: paymentId,
      merchant_request_id: `SIM-MR-${randomCode(8)}`,
      checkout_request_id: checkoutRequestId,
      phone_number: order.buyer_phone,
      amount_kes: order.total_kes,
      account_reference: order.order_number.slice(0, 12),
      transaction_desc: `LensMarket order ${order.order_number}`,
      status: "pending",
      result_code: null,
      result_desc: null,
      mpesa_receipt_number: null,
      environment: "simulation",
      callback_payload: { simulated: true, note: "Simulated STK attempt — not sent to Safaricom." },
      reconciled_at: null,
      created_at: now,
      updated_at: now,
    });
    await store.update("payments", paymentId, { provider_ref: checkoutRequestId });
    await store.update("orders", order.id, {
      payment_status: "pending",
      payment_environment: "simulation",
      updated_at: now,
    });
    return {
      ok: true,
      simulated: true,
      message:
        "Simulated STK push created (development mode). Nothing was sent to Safaricom — use the simulation controls below to choose the outcome.",
      state: (await getPaymentState(store, order.id)) ?? undefined,
    };
  }

  /* ------------------------------ Daraja mode ---------------------------- */
  // Avoid firing duplicate prompts when a fresh STK request is still pending.
  const existingPending = payments.find(
    (payment) => payment.status === "pending" && payment.environment === "production",
  );
  if (existingPending) {
    const existingTx = allMpesa
      .filter((tx) => tx.payment_id === existingPending.id && tx.status === "pending")
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (existingTx && Date.now() - new Date(existingTx.created_at).getTime() < 90_000) {
      return {
        ok: true,
        simulated: false,
        message:
          "An M-Pesa prompt was already sent to your phone. Enter your M-Pesa PIN to complete payment. If you did not receive it, wait a minute and try again.",
        state: (await getPaymentState(store, order.id)) ?? undefined,
      };
    }
  }
  await cancelPendingAttempts("Superseded by a new M-Pesa payment attempt.");

  const paymentId = newId();
  await store.insert("payments", {
    id: paymentId,
    order_id: order.id,
    method: "mpesa",
    amount_kes: order.total_kes,
    amount_ckb: null,
    status: "pending",
    environment: "production",
    provider_ref: null,
    failure_reason: null,
    created_at: now,
    updated_at: now,
    completed_at: null,
  });

  try {
    const stk = await initiateStkPush({
      phone: order.buyer_phone,
      amountKes: order.total_kes,
      accountReference: order.order_number.slice(0, 12),
      description: `LensMarket order ${order.order_number}`,
    });
    await store.insert("mpesa_transactions", {
      id: newId(),
      order_id: order.id,
      payment_id: paymentId,
      merchant_request_id: stk.merchantRequestId,
      checkout_request_id: stk.checkoutRequestId,
      phone_number: order.buyer_phone,
      amount_kes: order.total_kes,
      account_reference: order.order_number.slice(0, 12),
      transaction_desc: `LensMarket order ${order.order_number}`,
      status: "pending",
      result_code: null,
      result_desc: null,
      mpesa_receipt_number: null,
      environment: "production",
      callback_payload: null,
      reconciled_at: null,
      created_at: now,
      updated_at: now,
    });
    await store.update("payments", paymentId, { provider_ref: stk.checkoutRequestId });
    await store.update("orders", order.id, {
      payment_status: "pending",
      payment_environment: "production",
      updated_at: now,
    });
    return {
      ok: true,
      simulated: false,
      message: stk.customerMessage,
      state: (await getPaymentState(store, order.id)) ?? undefined,
    };
  } catch (error) {
    const message =
      error instanceof MpesaError
        ? error.message
        : `Could not start the M-Pesa request: ${(error as Error).message}`;
    const failedAt = nowIso();
    await store.update("payments", paymentId, {
      status: "failed",
      failure_reason: message.slice(0, 400),
      updated_at: failedAt,
    });
    await store.insert("mpesa_transactions", {
      id: newId(),
      order_id: order.id,
      payment_id: paymentId,
      merchant_request_id: null,
      checkout_request_id: `STK_FAILED_${randomCode(10)}`,
      phone_number: order.buyer_phone,
      amount_kes: order.total_kes,
      account_reference: order.order_number.slice(0, 12),
      transaction_desc: `LensMarket order ${order.order_number}`,
      status: "failed",
      result_code: null,
      result_desc: message.slice(0, 400),
      mpesa_receipt_number: null,
      environment: "production",
      callback_payload: null,
      reconciled_at: failedAt,
      created_at: now,
      updated_at: failedAt,
    });
    await store.update("orders", order.id, { payment_status: "failed", updated_at: failedAt });
    return {
      ok: false,
      error: message,
      state: (await getPaymentState(store, order.id)) ?? undefined,
    };
  }
}

export async function simulateMpesaOutcome(
  store: DataStore,
  buyer: SessionUser,
  orderId: string,
  outcome: "success" | "fail" | "cancel",
): Promise<PaymentActionState> {
  if (!isPaymentSimulationAllowed()) {
    return { ok: false, error: "Payment simulation is disabled in this environment." };
  }
  const order = await store.get("orders", orderId);
  if (!order) return { ok: false, error: "Order not found." };
  if (order.buyer_id !== buyer.id) {
    return { ok: false, error: "You do not have permission to pay for this order." };
  }
  if (order.payment_method !== "mpesa") {
    return { ok: false, error: "This order is not an M-Pesa order." };
  }
  if (order.payment_environment !== "simulation") {
    return { ok: false, error: "Simulated payment cannot settle a live production order." };
  }
  if (order.status !== "pending_payment") {
    return { ok: false, error: `This order is already "${ORDER_STATUS_LABELS[order.status]}".` };
  }
  const [allPayments, allMpesa] = await Promise.all([
    store.all("payments"),
    store.all("mpesa_transactions"),
  ]);
  const payment = allPayments
    .filter(
      (row) =>
        row.order_id === order.id &&
        row.method === "mpesa" &&
        row.status === "pending" &&
        row.environment === "simulation",
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (!payment) {
    return {
      ok: false,
      error: "No simulated M-Pesa attempt is waiting. Create a simulated STK push first.",
    };
  }
  const mpesa = allMpesa
    .filter((row) => row.payment_id === payment.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (!mpesa || mpesa.environment !== "simulation") {
    return { ok: false, error: "Simulation is only available for simulated payment attempts." };
  }
  const now = nowIso();

  if (outcome === "success") {
    const receipt = `SIM${randomCode(7)}`;
    await store.update("mpesa_transactions", mpesa.id, {
      status: "successful",
      result_code: 0,
      result_desc: "Simulated successful payment (development only — not a real M-Pesa transaction).",
      mpesa_receipt_number: receipt,
      callback_payload: {
        simulated: true,
        result_code: 0,
        note: "Simulated M-Pesa success. No money moved.",
      },
      reconciled_at: now,
      updated_at: now,
    });
    const result = await settleSuccessfulPayment(store, {
      orderId: order.id,
      paymentId: payment.id,
      providerRef: receipt,
      environment: "simulation",
    });
    return {
      ok: result.settled,
      simulated: true,
      error: result.settled ? undefined : result.reason,
      message: result.settled
        ? "Simulated payment completed. The order is marked paid in simulation mode and clearly labelled as simulated."
        : "The payment was recorded, but the order was no longer awaiting payment.",
      state: (await getPaymentState(store, order.id)) ?? undefined,
    };
  }

  const failure: { status: MpesaStatus; code: number; desc: string } =
    outcome === "cancel"
      ? {
          status: "cancelled",
          code: 1032,
          desc: "Simulated cancellation: the user cancelled the prompt (development only).",
        }
      : {
          status: "failed",
          code: 1,
          desc: "Simulated failure: insufficient funds (development only).",
        };
  await store.update("mpesa_transactions", mpesa.id, {
    status: failure.status,
    result_code: failure.code,
    result_desc: failure.desc,
    callback_payload: { simulated: true, result_code: failure.code, note: "Simulated M-Pesa outcome. No money moved." },
    reconciled_at: now,
    updated_at: now,
  });
  await store.update("payments", payment.id, {
    status: failure.status,
    failure_reason: failure.desc,
    updated_at: now,
  });
  await store.update("orders", order.id, { payment_status: failure.status, updated_at: now });
  return {
    ok: true,
    simulated: true,
    message: failure.desc,
    state: (await getPaymentState(store, order.id)) ?? undefined,
  };
}

function extractCallbackAmount(payload: Record<string, unknown> | null): number | null {
  if (!payload) return null;
  try {
    const body = payload.Body as { stkCallback?: { CallbackMetadata?: { Item?: Array<{ Name?: string; Value?: unknown }> } } };
    const items = body?.stkCallback?.CallbackMetadata?.Item ?? [];
    const amountItem = items.find((item) => item.Name === "Amount");
    if (!amountItem) return null;
    const amount = Number(amountItem.Value);
    return Number.isFinite(amount) ? amount : null;
  } catch {
    return null;
  }
}

/** Applies the authoritative result of a Daraja STK Query to the order. */
async function applyMpesaQueryResult(
  store: DataStore,
  params: { orderId: string; paymentId: string; mpesaId: string; resultCode: number; resultDesc: string },
): Promise<void> {
  const [order, payment, mpesa] = await Promise.all([
    store.get("orders", params.orderId),
    store.get("payments", params.paymentId),
    store.get("mpesa_transactions", params.mpesaId),
  ]);
  if (!order || !payment || !mpesa) return;
  const now = nowIso();
  const resultCode = params.resultCode;
  const resultDesc = params.resultDesc;

  if (payment.status === "successful" || payment.status === "refunded") {
    await store.update("mpesa_transactions", mpesa.id, {
      result_code: resultCode,
      result_desc: resultDesc,
      reconciled_at: now,
      updated_at: now,
    });
    return;
  }

  if (resultCode === 0) {
    const callbackAmount = extractCallbackAmount(mpesa.callback_payload);
    if (callbackAmount !== null && callbackAmount !== payment.amount_kes) {
      const desc = `Amount mismatch: order expects KES ${payment.amount_kes}, callback reported KES ${callbackAmount}.`;
      await store.update("mpesa_transactions", mpesa.id, {
        status: "failed",
        result_code: resultCode,
        result_desc: desc,
        reconciled_at: now,
        updated_at: now,
      });
      if (payment.status === "pending") {
        await store.update("payments", payment.id, { status: "failed", failure_reason: desc, updated_at: now });
      }
      if (order.status === "pending_payment") {
        await store.update("orders", order.id, { payment_status: "failed", updated_at: now });
      }
      await notifyAdmins(
        store,
        "payment_mismatch",
        "M-Pesa payment amount mismatch",
        `Order ${order.order_number}: ${desc} The order was not marked paid.`,
        "/admin?tab=disputes",
      );
      return;
    }

    await store.update("mpesa_transactions", mpesa.id, {
      status: "successful",
      result_code: 0,
      result_desc: resultDesc || "The process completed successfully.",
      reconciled_at: now,
      updated_at: now,
    });

    if (order.status === "pending_payment" && payment.status === "pending") {
      const providerRef = mpesa.mpesa_receipt_number ?? mpesa.checkout_request_id;
      await settleSuccessfulPayment(store, {
        orderId: order.id,
        paymentId: payment.id,
        providerRef,
        environment: "production",
      });
    } else {
      const note =
        "M-Pesa payment confirmed after the order was no longer awaiting payment. Manual review and possibly a refund are required.";
      await store.update("payments", payment.id, {
        failure_reason: note,
        updated_at: now,
      });
      await notifyAdmins(
        store,
        "late_payment",
        "Late M-Pesa payment needs review",
        `Order ${order.order_number} (status: ${ORDER_STATUS_LABELS[order.status]}): ${note}`,
        "/admin?tab=disputes",
      );
      await writeAuditLog(store, null, "payment.late_mpesa", "order", order.id, {
        payment_id: payment.id,
        mpesa_id: mpesa.id,
        result_code: resultCode,
      });
    }
    return;
  }

  if (resultCode === 1032) {
    const desc = resultDesc || "The M-Pesa request was cancelled by the user.";
    await store.update("mpesa_transactions", mpesa.id, {
      status: "cancelled",
      result_code: resultCode,
      result_desc: desc,
      reconciled_at: now,
      updated_at: now,
    });
    if (payment.status === "pending") {
      await store.update("payments", payment.id, { status: "cancelled", failure_reason: desc, updated_at: now });
      if (order.status === "pending_payment" && order.payment_status === "pending") {
        await store.update("orders", order.id, { payment_status: "cancelled", updated_at: now });
      }
    }
    return;
  }

  const desc = resultDesc || "The M-Pesa request failed.";
  await store.update("mpesa_transactions", mpesa.id, {
    status: "failed",
    result_code: resultCode,
    result_desc: desc,
    reconciled_at: now,
    updated_at: now,
  });
  if (payment.status === "pending") {
    await store.update("payments", payment.id, { status: "failed", failure_reason: desc, updated_at: now });
    if (order.status === "pending_payment" && order.payment_status === "pending") {
      await store.update("orders", order.id, { payment_status: "failed", updated_at: now });
    }
  }
}

/**
 * Polling reconciliation used by the checkout page. In Daraja mode it calls
 * STK Query; a payment is never marked successful from the frontend.
 */
export async function reconcileMpesaPayment(
  store: DataStore,
  buyer: SessionUser,
  orderId: string,
): Promise<PaymentActionState> {
  const order = await store.get("orders", orderId);
  if (!order) return { ok: false, error: "Order not found." };
  if (order.buyer_id !== buyer.id) {
    return { ok: false, error: "You do not have permission to view this payment." };
  }
  const state = await getPaymentState(store, order.id);
  if (order.status !== "pending_payment" || !state) {
    return { ok: true, state };
  }
  const [allPayments, allMpesa] = await Promise.all([
    store.all("payments"),
    store.all("mpesa_transactions"),
  ]);
  const payment = allPayments
    .filter((row) => row.order_id === order.id && row.status === "pending" && row.method === "mpesa")
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (!payment) return { ok: true, state };
  const mpesa = allMpesa
    .filter((row) => row.payment_id === payment.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (!mpesa) return { ok: true, state };

  if (payment.environment === "simulation" || mpesa.environment === "simulation") {
    return {
      ok: true,
      simulated: true,
      state,
      message: "Simulated payment is waiting for you to choose an outcome below.",
    };
  }
  if (getMpesaMode() !== "daraja") {
    return {
      ok: false,
      error: "M-Pesa Daraja is not configured, so this payment cannot be confirmed. Contact support.",
      state,
    };
  }
  try {
    const result = await queryStkStatus(mpesa.checkout_request_id);
    if (result.pending || result.resultCode === null) {
      return {
        ok: true,
        state,
        message: "M-Pesa is still processing. Keep this page open — we check again automatically.",
      };
    }
    // Re-read order & payment so the state check inside apply is fresh.
    await applyMpesaQueryResult(store, {
      orderId: order.id,
      paymentId: payment.id,
      mpesaId: mpesa.id,
      resultCode: result.resultCode,
      resultDesc: result.resultDesc,
    });
    return { ok: true, state: (await getPaymentState(store, order.id)) ?? state };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof MpesaError
          ? `Could not check M-Pesa status: ${error.message}`
          : `Could not check M-Pesa status: ${(error as Error).message}`,
      state,
    };
  }
}

interface ParsedStkCallback {
  merchantRequestId: string | null;
  checkoutRequestId: string;
  resultCode: number;
  resultDesc: string;
  receiptNumber: string | null;
}

export function extractStkCallback(payload: unknown): ParsedStkCallback | null {
  if (!payload || typeof payload !== "object") return null;
  const body = (payload as { Body?: { stkCallback?: Record<string, unknown> } }).Body;
  const callback = body?.stkCallback;
  if (!callback || typeof callback !== "object") return null;
  const checkoutRequestId = callback.CheckoutRequestID;
  if (typeof checkoutRequestId !== "string" || !checkoutRequestId) return null;
  const resultCodeRaw = callback.ResultCode;
  const resultCode =
    typeof resultCodeRaw === "number" ? resultCodeRaw : Number.parseInt(String(resultCodeRaw ?? ""), 10);
  if (!Number.isFinite(resultCode)) return null;
  let receiptNumber: string | null = null;
  const metadata = callback.CallbackMetadata as { Item?: Array<{ Name?: string; Value?: unknown }> } | undefined;
  const receiptItem = metadata?.Item?.find((item) => item.Name === "MpesaReceiptNumber");
  if (receiptItem && receiptItem.Value !== undefined && receiptItem.Value !== null) {
    receiptNumber = String(receiptItem.Value);
  }
  return {
    merchantRequestId:
      typeof callback.MerchantRequestID === "string" ? callback.MerchantRequestID : null,
    checkoutRequestId,
    resultCode,
    resultDesc: typeof callback.ResultDesc === "string" ? callback.ResultDesc : "",
    receiptNumber,
  };
}

export interface MpesaCallbackHttpResult {
  httpStatus: number;
  body: Record<string, unknown>;
}

/**
 * Optional source-IP allowlist for the callback endpoint. Daraja does not sign
 * callback payloads, so operators can restrict callers to Safaricom IP ranges
 * with MPESA_CALLBACK_ALLOWED_IPS (comma-separated).
 */
function isCallbackIpAllowed(ip: string | null | undefined): boolean {
  const configured = process.env.MPESA_CALLBACK_ALLOWED_IPS?.trim();
  if (!configured) return true;
  if (!ip) return false;
  const allowed = configured
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return allowed.includes(ip.trim());
}

/**
 * Handles a Daraja STK callback. The callback is authenticated with the shared
 * secret token (and an optional IP allowlist), and it NEVER settles an order
 * directly: it stores the payload and reconciles through STK Query before
 * money is considered received.
 */
export async function processMpesaCallback(
  token: string | null,
  payload: unknown,
  options: { ip?: string | null } = {},
): Promise<MpesaCallbackHttpResult> {
  const secret = process.env.MPESA_CALLBACK_SECRET?.trim();
  if (!secret) {
    return { httpStatus: 503, body: { ResultCode: 1, ResultDesc: "Callback secret is not configured." } };
  }
  if (!token || !safeEqual(token, secret)) {
    return { httpStatus: 401, body: { ResultCode: 1, ResultDesc: "Unauthorized callback." } };
  }
  if (!isCallbackIpAllowed(options.ip)) {
    return { httpStatus: 401, body: { ResultCode: 1, ResultDesc: "Unauthorized callback source." } };
  }
  const parsed = extractStkCallback(payload);
  if (!parsed) {
    return { httpStatus: 400, body: { ResultCode: 1, ResultDesc: "Malformed callback payload." } };
  }

  return withStore(async (store) => {
    const mpesaRows = await store.all("mpesa_transactions");
    const mpesa = mpesaRows.find((row) => row.checkout_request_id === parsed.checkoutRequestId);
    if (!mpesa) {
      return { httpStatus: 200, body: { ResultCode: 0, ResultDesc: "Accepted (unknown CheckoutRequestID)." } };
    }
    const now = nowIso();
    await store.update("mpesa_transactions", mpesa.id, {
      merchant_request_id: parsed.merchantRequestId ?? mpesa.merchant_request_id,
      callback_payload: payload as Record<string, unknown>,
      result_code: parsed.resultCode,
      result_desc: parsed.resultDesc,
      mpesa_receipt_number: parsed.receiptNumber ?? mpesa.mpesa_receipt_number,
      updated_at: now,
    });
    if (mpesa.environment === "simulation") {
      return { httpStatus: 200, body: { ResultCode: 0, ResultDesc: "Accepted (simulated transaction unchanged)." } };
    }
    if (mpesa.status === "successful" || mpesa.status === "failed" || mpesa.status === "cancelled") {
      return { httpStatus: 200, body: { ResultCode: 0, ResultDesc: "Accepted (already reconciled)." } };
    }
    if (getMpesaMode() !== "daraja") {
      return { httpStatus: 200, body: { ResultCode: 0, ResultDesc: "Accepted; reconciliation deferred." } };
    }
    try {
      const result = await queryStkStatus(mpesa.checkout_request_id);
      if (!result.pending && result.resultCode !== null) {
        await applyMpesaQueryResult(store, {
          orderId: mpesa.order_id,
          paymentId: mpesa.payment_id,
          mpesaId: mpesa.id,
          resultCode: result.resultCode,
          resultDesc: result.resultDesc,
        });
      }
    } catch (error) {
      console.warn(
        "[LensMarket] M-Pesa callback stored, but STK Query reconciliation failed:",
        (error as Error).message,
      );
    }
    return { httpStatus: 200, body: { ResultCode: 0, ResultDesc: "Accepted" } };
  });
}

/* ------------------------------- CKB flow -------------------------------- */

export async function submitCkbTransactionHash(
  store: DataStore,
  buyer: SessionUser,
  orderId: string,
  rawTxHash: string,
): Promise<PaymentActionState> {
  const order = await store.get("orders", orderId);
  if (!order) return { ok: false, error: "Order not found." };
  if (order.buyer_id !== buyer.id) {
    return { ok: false, error: "You do not have permission to pay for this order." };
  }
  if (order.payment_method !== "ckb") {
    return { ok: false, error: "This order is set to be paid with M-Pesa, not CKB." };
  }
  const txHash = rawTxHash.trim().toLowerCase();
  if (!/^0x[0-9a-f]{64}$/.test(txHash)) {
    return {
      ok: false,
      error: "Enter a valid CKB transaction hash (0x followed by 64 hex characters).",
    };
  }
  const [allPayments, allCkb] = await Promise.all([
    store.all("payments"),
    store.all("ckb_transactions"),
  ]);
  const orderPayments = allPayments
    .filter((payment) => payment.order_id === order.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const alreadyVerified = allCkb.find(
    (row) => row.order_id === order.id && row.tx_hash === txHash && row.status === "confirmed",
  );
  if (alreadyVerified) {
    return {
      ok: true,
      message: "This CKB transaction has already been verified for this order.",
      state: (await getPaymentState(store, order.id)) ?? undefined,
    };
  }
  if (order.status !== "pending_payment") {
    return {
      ok: false,
      error: `This order is already "${ORDER_STATUS_LABELS[order.status]}" and cannot be paid again.`,
    };
  }
  const payment = orderPayments.find((row) => row.status === "pending");
  if (!payment) return { ok: false, error: "No pending CKB payment was found for this order." };
  const ckb = allCkb
    .filter((row) => row.payment_id === payment.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (!ckb) return { ok: false, error: "CKB payment details are missing for this order." };

  const reused = allCkb.find(
    (row) =>
      row.tx_hash === txHash &&
      row.payment_id !== payment.id &&
      (row.status === "confirmed" || row.status === "submitted" || row.status === "simulated"),
  );
  if (reused) {
    return { ok: false, error: "This transaction hash has already been used for another payment." };
  }

  let expected: bigint;
  try {
    expected = BigInt(ckb.expected_amount_shannon);
  } catch {
    return { ok: false, error: "The expected CKB amount for this order is invalid." };
  }

  const verification = await verifyCkbPaymentOnChain({
    txHash,
    toAddress: ckb.to_address,
    expectedShannon: expected,
    network: ckb.network,
  });
  const now = nowIso();
  if (!verification.ok) {
    if (verification.status === "pending") {
      await store.update("ckb_transactions", ckb.id, {
        tx_hash: txHash,
        status: "submitted",
        environment: "production",
        updated_at: now,
      });
    }
    return {
      ok: false,
      error: verification.error ?? "The CKB transaction could not be verified.",
      state: (await getPaymentState(store, order.id)) ?? undefined,
    };
  }

  await store.update("ckb_transactions", ckb.id, {
    tx_hash: txHash,
    from_address: verification.fromAddress ?? ckb.from_address,
    status: "confirmed",
    confirmations: verification.confirmations ?? 1,
    block_number: verification.blockNumber ?? null,
    environment: "production",
    verified_at: now,
    updated_at: now,
  });
  const settlement = await settleSuccessfulPayment(store, {
    orderId: order.id,
    paymentId: payment.id,
    providerRef: txHash,
    environment: "production",
  });
  return {
    ok: settlement.settled,
    error: settlement.settled ? undefined : settlement.reason,
    message: settlement.settled
      ? "CKB payment confirmed on-chain. Your order is now marked as paid."
      : undefined,
    state: (await getPaymentState(store, order.id)) ?? undefined,
  };
}

/** Development-only simulated CKB payment. Permanently labelled as simulation. */
export async function simulateCkbPayment(
  store: DataStore,
  buyer: SessionUser,
  orderId: string,
): Promise<PaymentActionState> {
  if (!isPaymentSimulationAllowed()) {
    return { ok: false, error: "Payment simulation is disabled in this environment." };
  }
  const order = await store.get("orders", orderId);
  if (!order) return { ok: false, error: "Order not found." };
  if (order.buyer_id !== buyer.id) {
    return { ok: false, error: "You do not have permission to pay for this order." };
  }
  if (order.payment_method !== "ckb") {
    return { ok: false, error: "This order is not a CKB order." };
  }
  if (order.payment_environment !== "simulation") {
    return { ok: false, error: "Simulated payment cannot settle a live production order." };
  }
  if (order.status !== "pending_payment") {
    return { ok: false, error: `This order is already "${ORDER_STATUS_LABELS[order.status]}".` };
  }
  const [allPayments, allCkb] = await Promise.all([
    store.all("payments"),
    store.all("ckb_transactions"),
  ]);
  const payment = allPayments
    .filter((row) => row.order_id === order.id && row.status === "pending" && row.method === "ckb")
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (!payment) return { ok: false, error: "No pending CKB payment was found for this order." };
  const ckb = allCkb
    .filter((row) => row.payment_id === payment.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (!ckb) return { ok: false, error: "CKB payment details are missing for this order." };

  const now = nowIso();
  const fakeTxHash = `0x${sha256Hex(`lensmarket-simulated-ckb:${order.id}:${payment.id}:${now}:${randomCode(8)}`)}`;
  await store.update("ckb_transactions", ckb.id, {
    tx_hash: fakeTxHash,
    from_address: null,
    status: "simulated",
    confirmations: 0,
    block_number: null,
    environment: "simulation",
    verified_at: now,
    updated_at: now,
  });
  const settlement = await settleSuccessfulPayment(store, {
    orderId: order.id,
    paymentId: payment.id,
    providerRef: fakeTxHash,
    environment: "simulation",
  });
  return {
    ok: settlement.settled,
    simulated: true,
    error: settlement.settled ? undefined : settlement.reason,
    message: settlement.settled
      ? "Simulated CKB payment recorded (development mode). Nothing was broadcast to CKB — the order is marked paid in simulation mode."
      : undefined,
    state: (await getPaymentState(store, order.id)) ?? undefined,
  };
}
