import { getCkbKesRate, getCkbNetwork, getMpesaMode, isPaymentSimulationAllowed } from "../backend";
import {
  ADMIN_TRANSITIONS,
  BUYER_TRANSITIONS,
  ORDER_STATUS_LABELS,
  SELLER_TRANSITIONS,
} from "../constants";
import { newId, newOrderNumber, newVerificationCode } from "../crypto";
import { withStore, type DataStore } from "../store";
import type {
  CkbTransactionRow,
  DeliveryMethod,
  MpesaTransactionRow,
  OrderItemRow,
  OrderRow,
  OrderStatus,
  OrderWithDetails,
  PaymentEnvironment,
  PaymentMethod,
  PaymentRow,
  ProductRow,
  PublicSeller,
  SessionUser,
} from "../types";
import { ckbToShannon, kesToCkb } from "../utils";
import { createReceiptForOrder, recomputeSellerReputation, transferEquipmentOwnership } from "./trust";
import { ServiceError, getPublicSeller } from "./users";

export function nowIso(): string {
  return new Date().toISOString();
}

/* ----------------------------- Side effects ------------------------------ */

export async function notifyUser(
  store: DataStore,
  userId: string,
  type: string,
  title: string,
  body: string,
  link: string | null,
): Promise<void> {
  await store.insert("notifications", {
    id: newId(),
    user_id: userId,
    type,
    title,
    body,
    link,
    is_read: false,
    created_at: nowIso(),
  });
}

export async function notifyAdmins(
  store: DataStore,
  type: string,
  title: string,
  body: string,
  link: string | null,
): Promise<void> {
  const users = await store.all("users");
  for (const user of users) {
    if (user.role === "admin" && user.status === "active") {
      await notifyUser(store, user.id, type, title, body, link);
    }
  }
}

export async function writeAuditLog(
  store: DataStore,
  actorId: string | null,
  action: string,
  entityType: string,
  entityId: string | null,
  metadata: Record<string, unknown> | null = null,
): Promise<void> {
  await store.insert("audit_logs", {
    id: newId(),
    actor_id: actorId,
    action,
    entity_type: entityType,
    entity_id: entityId,
    metadata,
    created_at: nowIso(),
  });
}

/** Restores reserved stock for an order that is being cancelled. */
export async function restoreStockForOrder(store: DataStore, orderId: string, at: string): Promise<void> {
  const items = (await store.all("order_items")).filter((item) => item.order_id === orderId);
  for (const item of items) {
    const product = await store.get("products", item.product_id);
    if (!product) continue;
    const nextStock = product.stock + item.quantity;
    const nextAvailability =
      product.availability_status === "removed"
        ? "removed"
        : nextStock > 0
          ? "in_stock"
          : "out_of_stock";
    await store.update("products", product.id, {
      stock: nextStock,
      availability_status: nextAvailability,
      updated_at: at,
    });
  }
}

/* ------------------------------ Order reads ------------------------------ */

async function decorateOrders(store: DataStore, orderRows: OrderRow[]): Promise<OrderWithDetails[]> {
  if (orderRows.length === 0) return [];
  const [items, payments, receipts, ckbTxs, mpesaTxs, reviews, users, individuals, businesses] =
    await Promise.all([
      store.all("order_items"),
      store.all("payments"),
      store.all("transaction_receipts"),
      store.all("ckb_transactions"),
      store.all("mpesa_transactions"),
      store.all("seller_reviews"),
      store.all("users"),
      store.all("individual_profiles"),
      store.all("business_profiles"),
    ]);

  const sellerCache = new Map<string, PublicSeller | null>();
  const results: OrderWithDetails[] = [];

  for (const order of orderRows) {
    if (!sellerCache.has(order.seller_id)) {
      sellerCache.set(order.seller_id, await getPublicSeller(store, order.seller_id));
    }
    const seller = sellerCache.get(order.seller_id);
    if (!seller) continue;

    const buyerUser = users.find((user) => user.id === order.buyer_id);
    const buyerIndividual = individuals.find((p) => p.user_id === order.buyer_id);
    const orderPayments = payments
      .filter((payment) => payment.order_id === order.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const payment =
      orderPayments.find((row) => row.status === "successful") ?? orderPayments[0] ?? null;
    const orderCkb = ckbTxs
      .filter((row) => row.order_id === order.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
    const orderMpesa = mpesaTxs
      .filter((row) => row.order_id === order.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
    const orderItems = items
      .filter((item) => item.order_id === order.id)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));

    results.push({
      ...order,
      items: orderItems,
      buyer: {
        id: order.buyer_id,
        display_name:
          buyerIndividual?.display_name ?? buyerUser?.full_name ?? "LensMarket customer",
        email: buyerUser?.email ?? "",
        phone: buyerUser?.phone ?? null,
        avatar_url: buyerIndividual?.avatar_url ?? null,
      },
      seller,
      payment,
      receipt: receipts.find((row) => row.order_id === order.id) ?? null,
      ckb_transaction: orderCkb,
      mpesa_transaction: orderMpesa,
      review: reviews.find((row) => row.order_id === order.id) ?? null,
    });
  }
  return results;
}

export async function getOrderForViewer(
  store: DataStore,
  orderId: string,
  viewer: SessionUser,
): Promise<OrderWithDetails | null> {
  const order = await store.get("orders", orderId);
  if (!order) return null;
  const isOwner = viewer.id === order.buyer_id || viewer.id === order.seller_id;
  if (viewer.role !== "admin" && !isOwner) return null;
  const [details] = await decorateOrders(store, [order]);
  return details ?? null;
}

export async function listOrdersForUser(
  store: DataStore,
  userId: string,
): Promise<{ buying: OrderWithDetails[]; selling: OrderWithDetails[] }> {
  const orders = await store.all("orders");
  const buyingRows = orders
    .filter((order) => order.buyer_id === userId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const sellingRows = orders
    .filter((order) => order.seller_id === userId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const [buying, selling] = await Promise.all([
    decorateOrders(store, buyingRows),
    decorateOrders(store, sellingRows),
  ]);
  return { buying, selling };
}

/* ------------------------------ Order creation --------------------------- */

export interface CreateOrderInput {
  items: Array<{ product_id: string; quantity: number }>;
  delivery_method: DeliveryMethod;
  delivery_address?: string;
  buyer_phone: string;
  buyer_note?: string;
  payment_method: PaymentMethod;
}

export async function createOrder(
  store: DataStore,
  buyer: SessionUser,
  input: CreateOrderInput,
): Promise<{ orderId: string; orderNumber: string }> {
  const merged = new Map<string, number>();
  for (const item of input.items) {
    merged.set(item.product_id, (merged.get(item.product_id) ?? 0) + item.quantity);
  }
  if (merged.size === 0) throw new ServiceError("Your cart is empty.");

  const [products, images, users, individuals, businesses, wallets] = await Promise.all([
    store.all("products"),
    store.all("product_images"),
    store.all("users"),
    store.all("individual_profiles"),
    store.all("business_profiles"),
    store.all("wallet_connections"),
  ]);

  let sellerId: string | null = null;
  const priced: Array<{
    product: ProductRow;
    quantity: number;
    lineTotal: number;
    imageUrl: string | null;
  }> = [];

  for (const [productId, quantity] of merged) {
    if (quantity < 1 || quantity > 20) throw new ServiceError("Invalid quantity in cart.");
    const product = products.find((row) => row.id === productId);
    if (!product || product.availability_status === "removed") {
      throw new ServiceError("One of the items in your cart is no longer available. Please review your cart.");
    }
    const seller = users.find((user) => user.id === product.seller_id);
    if (!seller || seller.status !== "active") {
      throw new ServiceError(`The seller of "${product.title}" is not currently active.`);
    }
    if (seller.id === buyer.id) {
      throw new ServiceError("You cannot buy your own listing.");
    }
    if (seller.role === "camera_shop") {
      const business = businesses.find((row) => row.user_id === seller.id);
      if (business?.verification_status !== "verified") {
        throw new ServiceError(`The shop selling "${product.title}" is not verified.`);
      }
    }
    if (seller.role === "photographer" && !individuals.some((row) => row.user_id === seller.id)) {
      throw new ServiceError(`The seller of "${product.title}" does not have an active profile.`);
    }
    if (product.availability_status !== "in_stock" || product.stock < quantity) {
      throw new ServiceError(
        product.stock > 0
          ? `Only ${product.stock} unit(s) of "${product.title}" remain. Please update your cart.`
          : `"${product.title}" just sold out. Please remove it from your cart.`,
      );
    }
    if (sellerId === null) sellerId = seller.id;
    else if (sellerId !== seller.id) {
      throw new ServiceError(
        "Your cart can only contain items from one seller at a time. Please check out separately.",
      );
    }
    const firstImage = images
      .filter((image) => image.product_id === product.id)
      .sort((a, b) => a.display_order - b.display_order)[0];
    priced.push({
      product,
      quantity,
      lineTotal: product.price_kes * quantity,
      imageUrl: firstImage?.url ?? null,
    });
  }
  if (!sellerId) throw new ServiceError("Seller could not be resolved.");

  const subtotal = priced.reduce((sum, item) => sum + item.lineTotal, 0);
  const total = subtotal;
  const now = nowIso();
  const paymentMethod = input.payment_method;
  const mpesaMode = getMpesaMode();
  const network = getCkbNetwork();
  let paymentEnvironment: PaymentEnvironment;
  let amountCkb: string | null = null;
  let payoutWallet = null;

  if (paymentMethod === "mpesa") {
    if (mpesaMode === "unavailable") {
      throw new ServiceError(
        "M-Pesa is not available right now because Daraja is not configured and payment simulation is off. Choose CKB or contact the seller.",
      );
    }
    paymentEnvironment = mpesaMode === "daraja" ? "production" : "simulation";
  } else {
    payoutWallet =
      wallets.find((wallet) => wallet.user_id === sellerId && wallet.network === network && wallet.is_primary) ??
      wallets.find((wallet) => wallet.user_id === sellerId && wallet.network === network) ??
      null;
    if (!payoutWallet) {
      throw new ServiceError(
        `This seller has not linked a CKB wallet on ${network}. Choose M-Pesa, or ask the seller to link a wallet from their dashboard.`,
        "payment_method",
      );
    }
    const payoutProofOk =
      payoutWallet.proof_type === "ckb-signature" ||
      (network === "testnet" && payoutWallet.proof_type === "seed-demo");
    if (!payoutProofOk) {
      throw new ServiceError(
        `This seller's CKB wallet is not verified for ${network} payouts. Choose M-Pesa instead.`,
        "payment_method",
      );
    }
    amountCkb = kesToCkb(total, getCkbKesRate());
    // In explicit development simulation mode, CKB orders are also marked as
    // simulated so a simulated settlement can never touch a live order.
    paymentEnvironment = isPaymentSimulationAllowed() ? "simulation" : "production";
  }

  const orderId = newId();
  const orderNumber = newOrderNumber();
  const order: OrderRow = {
    id: orderId,
    order_number: orderNumber,
    buyer_id: buyer.id,
    seller_id: sellerId,
    status: "pending_payment",
    payment_method: paymentMethod,
    payment_status: "pending",
    payment_environment: paymentEnvironment,
    subtotal_kes: subtotal,
    total_kes: total,
    delivery_method: input.delivery_method,
    delivery_address:
      input.delivery_method === "delivery" ? (input.delivery_address ?? "").trim() || null : null,
    buyer_phone: input.buyer_phone,
    buyer_note: (input.buyer_note ?? "").trim() || null,
    verification_code: newVerificationCode(),
    is_demo: false,
    paid_at: null,
    completed_at: null,
    cancelled_at: null,
    dispute_reason: null,
    created_at: now,
    updated_at: now,
  };
  await store.insert("orders", order);

  const itemRows: OrderItemRow[] = priced.map((entry) => ({
    id: newId(),
    order_id: orderId,
    product_id: entry.product.id,
    title_snapshot: entry.product.title,
    image_url_snapshot: entry.imageUrl,
    condition_snapshot: entry.product.condition,
    equipment_id: entry.product.equipment_id,
    unit_price_kes: entry.product.price_kes,
    quantity: entry.quantity,
    line_total_kes: entry.lineTotal,
    created_at: now,
  }));
  await store.insertMany("order_items", itemRows);

  // Reserve stock at order creation. It is restored if the order is cancelled.
  for (const entry of priced) {
    const nextStock = entry.product.stock - entry.quantity;
    await store.update("products", entry.product.id, {
      stock: nextStock,
      availability_status: nextStock > 0 ? "in_stock" : "out_of_stock",
      updated_at: now,
    });
  }

  const paymentId = newId();
  const payment: PaymentRow = {
    id: paymentId,
    order_id: orderId,
    method: paymentMethod,
    amount_kes: total,
    amount_ckb: amountCkb,
    status: "pending",
    environment: paymentEnvironment,
    provider_ref: null,
    failure_reason: null,
    created_at: now,
    updated_at: now,
    completed_at: null,
  };
  await store.insert("payments", payment);

  if (paymentMethod === "ckb" && payoutWallet && amountCkb) {
    const ckbRow: CkbTransactionRow = {
      id: newId(),
      order_id: orderId,
      payment_id: paymentId,
      tx_hash: null,
      from_address: null,
      to_address: payoutWallet.address,
      expected_amount_ckb: amountCkb,
      expected_amount_shannon: ckbToShannon(amountCkb).toString(),
      network,
      status: "pending",
      confirmations: 0,
      block_number: null,
      environment: paymentEnvironment,
      verified_at: null,
      created_at: now,
      updated_at: now,
    };
    await store.insert("ckb_transactions", ckbRow);
  }

  await notifyUser(
    store,
    sellerId,
    "order_created",
    "New order awaiting payment",
    `Order ${orderNumber} was placed and stock is reserved until payment is completed.`,
    `/orders/${orderId}`,
  );
  await writeAuditLog(store, buyer.id, "order.created", "order", orderId, {
    order_number: orderNumber,
    total_kes: total,
    payment_method: paymentMethod,
    payment_environment: paymentEnvironment,
  });

  return { orderId, orderNumber };
}

/* ------------------------- Payment settlement ---------------------------- */

export interface SettlePaymentResult {
  settled: boolean;
  alreadySettled?: boolean;
  reason?: string;
  receiptId?: string;
}

/**
 * Marks an order as paid after the payment has been independently verified
 * (Daraja STK Query, committed CKB transaction, or an explicit development
 * simulation). Never call this from client input directly.
 */
export async function settleSuccessfulPayment(
  store: DataStore,
  input: {
    orderId: string;
    paymentId: string;
    providerRef: string | null;
    environment: PaymentEnvironment;
  },
): Promise<SettlePaymentResult> {
  const [order, payment] = await Promise.all([
    store.get("orders", input.orderId),
    store.get("payments", input.paymentId),
  ]);
  if (!order || !payment || payment.order_id !== order.id) {
    throw new ServiceError("Payment or order not found.");
  }
  if (payment.status === "successful") {
    return { settled: true, alreadySettled: true };
  }
  if (payment.status !== "pending") {
    return { settled: false, reason: "This payment attempt is no longer pending." };
  }

  // Duplicate-processing guard: one successful payment per order, even if two
  // attempts are settled at the same time.
  const existingSuccessful = (await store.all("payments")).find(
    (row) => row.order_id === order.id && row.id !== payment.id && row.status === "successful",
  );
  if (existingSuccessful || order.payment_status === "successful") {
    return { settled: true, alreadySettled: true };
  }
  if (order.status !== "pending_payment") {
    return { settled: false, reason: "Order is no longer awaiting payment." };
  }

  // A simulated settlement must only touch an explicitly simulated order, and
  // simulation must be enabled. A live settlement must never touch a simulated
  // order. This blocks production orders from being settled by simulation.
  if (input.environment === "simulation") {
    if (!isPaymentSimulationAllowed()) {
      throw new ServiceError("Payment simulation is disabled in this environment.");
    }
    if (order.payment_environment !== "simulation" || payment.environment !== "simulation") {
      throw new ServiceError("A simulated payment cannot settle a live production order.");
    }
  } else {
    if (payment.environment !== "production" || order.payment_environment !== "production") {
      throw new ServiceError("A live payment cannot settle a simulated order.");
    }
  }

  const now = nowIso();
  await store.update("payments", payment.id, {
    status: "successful",
    environment: input.environment,
    provider_ref: input.providerRef ?? payment.provider_ref,
    failure_reason: null,
    completed_at: now,
    updated_at: now,
  });
  await store.update("orders", order.id, {
    status: "paid",
    payment_status: "successful",
    payment_environment: input.environment,
    paid_at: now,
    updated_at: now,
  });

  // Supersede any other pending payment attempts for this order.
  const payments = await store.all("payments");
  const mpesaRows = await store.all("mpesa_transactions");
  for (const other of payments) {
    if (other.order_id !== order.id || other.id === payment.id || other.status !== "pending") continue;
    await store.update("payments", other.id, {
      status: "cancelled",
      failure_reason: "Superseded by another completed payment.",
      updated_at: now,
    });
    for (const mpesa of mpesaRows) {
      if (mpesa.payment_id === other.id && mpesa.status === "pending") {
        await store.update("mpesa_transactions", mpesa.id, {
          status: "cancelled",
          result_desc: "Superseded by another completed payment.",
          updated_at: now,
        });
      }
    }
  }

  const items = (await store.all("order_items")).filter((item) => item.order_id === order.id);
  const products = await store.all("products");
  for (const item of items) {
    const product = products.find((row) => row.id === item.product_id);
    if (!product) continue;
    await transferEquipmentOwnership(store, {
      order,
      product,
      fromUserId: order.seller_id,
      toUserId: order.buyer_id,
      at: now,
      makeCurrentOwner: product.stock === 0,
    });
  }

  const [users, individuals, businesses] = await Promise.all([
    store.all("users"),
    store.all("individual_profiles"),
    store.all("business_profiles"),
  ]);
  const buyerUser = users.find((user) => user.id === order.buyer_id);
  const buyerIndividual = individuals.find((row) => row.user_id === order.buyer_id);
  const sellerIndividual = individuals.find((row) => row.user_id === order.seller_id);
  const sellerBusiness = businesses.find((row) => row.user_id === order.seller_id);
  const buyerDisplayName = buyerIndividual?.display_name ?? buyerUser?.full_name ?? "LensMarket customer";
  const sellerDisplayName =
    sellerBusiness?.business_name ?? sellerIndividual?.display_name ?? "LensMarket seller";
  const sellerVerification =
    sellerBusiness?.verification_status ?? sellerIndividual?.verification_status ?? "unverified";

  const updatedPayment = (await store.get("payments", payment.id)) ?? payment;
  const updatedOrder = (await store.get("orders", order.id)) ?? order;
  const receipt = await createReceiptForOrder(store, {
    order: updatedOrder,
    payment: updatedPayment,
    items,
    buyerDisplayName,
    seller: {
      id: order.seller_id,
      display_name: sellerDisplayName,
      verification_status: sellerVerification,
    },
  });

  await notifyUser(
    store,
    order.seller_id,
    "payment_received",
    "Payment verified — prepare the order",
    `Order ${order.order_number} has been paid (${updatedPayment.method === "mpesa" ? "M-Pesa" : "CKB"}). Please process it and keep the buyer updated.`,
    `/orders/${order.id}`,
  );
  await notifyUser(
    store,
    order.buyer_id,
    "payment_confirmed",
    "Payment confirmed",
    `We verified your payment for order ${order.order_number}. Your receipt ${receipt.receipt_number} is ready.`,
    `/orders/${order.id}`,
  );
  await writeAuditLog(store, null, "payment.settled", "order", order.id, {
    payment_id: payment.id,
    method: updatedPayment.method,
    environment: input.environment,
    provider_ref: updatedPayment.provider_ref,
    receipt_id: receipt.id,
  });

  return { settled: true, receiptId: receipt.id };
}

/* ---------------------------- Status transitions ------------------------ */

export type BuyerAction = "cancel" | "complete" | "dispute";

export async function buyerTransition(
  store: DataStore,
  buyer: SessionUser,
  orderId: string,
  action: BuyerAction,
  reason?: string,
): Promise<void> {
  const order = await store.get("orders", orderId);
  if (!order) throw new ServiceError("Order not found.");
  if (order.buyer_id !== buyer.id) {
    throw new ServiceError("You do not have permission to update this order.");
  }
  const target: OrderStatus = action === "cancel" ? "cancelled" : action === "complete" ? "completed" : "disputed";
  const allowed = BUYER_TRANSITIONS[order.status] ?? [];
  if (!allowed.includes(target)) {
    throw new ServiceError(
      `You cannot ${action === "complete" ? "confirm receipt" : action === "cancel" ? "cancel" : "dispute"} an order that is "${ORDER_STATUS_LABELS[order.status]}".`,
    );
  }
  const now = nowIso();

  if (target === "cancelled") {
    const payments = await store.all("payments");
    for (const payment of payments) {
      if (payment.order_id === order.id && payment.status === "pending") {
        await store.update("payments", payment.id, {
          status: "cancelled",
          failure_reason: "Order cancelled by buyer before payment.",
          updated_at: now,
        });
      }
    }
    await store.update("orders", order.id, {
      status: "cancelled",
      cancelled_at: now,
      payment_status: order.payment_status === "pending" ? "cancelled" : order.payment_status,
      updated_at: now,
    });
    await restoreStockForOrder(store, order.id, now);
    await notifyUser(
      store,
      order.seller_id,
      "order_cancelled",
      "Order cancelled",
      `Order ${order.order_number} was cancelled by the buyer before payment. Reserved stock has been released.`,
      `/orders/${order.id}`,
    );
  } else if (target === "completed") {
    await store.update("orders", order.id, { status: "completed", completed_at: now, updated_at: now });
    await recomputeSellerReputation(store, order.seller_id);
    await notifyUser(
      store,
      order.seller_id,
      "order_completed",
      "Order completed",
      `The buyer confirmed receipt for order ${order.order_number}.`,
      `/orders/${order.id}`,
    );
  } else {
    const trimmed = (reason ?? "").trim();
    if (trimmed.length < 10) {
      throw new ServiceError("Describe the problem in at least 10 characters.", "reason");
    }
    await store.update("orders", order.id, {
      status: "disputed",
      dispute_reason: trimmed,
      updated_at: now,
    });
    await recomputeSellerReputation(store, order.seller_id);
    await notifyUser(
      store,
      order.seller_id,
      "order_disputed",
      "Order disputed",
      `The buyer raised a dispute on order ${order.order_number}. LensMarket administrators will review it.`,
      `/orders/${order.id}`,
    );
    await notifyAdmins(
      store,
      "dispute_opened",
      "New order dispute",
      `Order ${order.order_number} was disputed: ${trimmed.slice(0, 140)}`,
      "/admin?tab=disputes",
    );
  }

  await writeAuditLog(store, buyer.id, `order.buyer.${action}`, "order", order.id, {
    from: order.status,
    to: target,
  });
}

export type SellerAction =
  | "processing"
  | "ready_for_collection"
  | "shipped"
  | "delivered"
  | "cancelled";

const SELLER_NOTIFICATIONS: Partial<Record<OrderStatus, string>> = {
  processing: "The seller is preparing your order.",
  ready_for_collection: "Your order is ready for collection.",
  shipped: "Your order has been shipped.",
  delivered: "Your order was marked as delivered. Please confirm receipt if all is well.",
  cancelled: "The seller cancelled this order.",
};

export async function sellerTransition(
  store: DataStore,
  seller: SessionUser,
  orderId: string,
  action: SellerAction,
): Promise<void> {
  const order = await store.get("orders", orderId);
  if (!order) throw new ServiceError("Order not found.");
  if (order.seller_id !== seller.id) {
    throw new ServiceError("You do not have permission to update this order.");
  }
  const target: OrderStatus = action;
  const allowed = SELLER_TRANSITIONS[order.status] ?? [];
  if (!allowed.includes(target)) {
    throw new ServiceError(
      `You cannot mark an order as "${ORDER_STATUS_LABELS[target]}" while it is "${ORDER_STATUS_LABELS[order.status]}".`,
    );
  }
  const now = nowIso();

  if (target === "cancelled") {
    await store.update("orders", order.id, { status: "cancelled", cancelled_at: now, updated_at: now });
    await restoreStockForOrder(store, order.id, now);
    await recomputeSellerReputation(store, order.seller_id);
    await notifyUser(
      store,
      order.buyer_id,
      "order_cancelled",
      "Order cancelled by seller",
      `The seller cancelled order ${order.order_number}.${
        order.payment_status === "successful"
          ? " Because it was already paid, our team will contact you about a manual refund."
          : " No payment was taken."
      }`,
      `/orders/${order.id}`,
    );
    if (order.payment_status === "successful") {
      await notifyAdmins(
        store,
        "refund_required",
        "Paid order cancelled — refund required",
        `Order ${order.order_number} was paid but cancelled by the seller. Process the refund manually, then mark it refunded.`,
        "/admin?tab=disputes",
      );
    }
  } else {
    await store.update("orders", order.id, { status: target, updated_at: now });
    await notifyUser(
      store,
      order.buyer_id,
      "order_status",
      `Order ${order.order_number}: ${ORDER_STATUS_LABELS[target]}`,
      SELLER_NOTIFICATIONS[target] ?? `Your order is now "${ORDER_STATUS_LABELS[target]}".`,
      `/orders/${order.id}`,
    );
    if (target === "delivered") {
      await notifyAdmins(
        store,
        "order_delivered",
        "Order delivered — awaiting buyer confirmation",
        `Order ${order.order_number} was marked delivered.`,
        `/orders/${order.id}`,
      );
    }
  }

  await writeAuditLog(store, seller.id, `order.seller.${action}`, "order", order.id, {
    from: order.status,
    to: target,
  });
}

export async function adminResolveDispute(
  store: DataStore,
  admin: SessionUser,
  orderId: string,
  outcome: "completed" | "cancelled",
  note: string,
): Promise<void> {
  if (admin.role !== "admin") throw new ServiceError("Administrator access is required.");
  const order = await store.get("orders", orderId);
  if (!order) throw new ServiceError("Order not found.");
  const allowed = ADMIN_TRANSITIONS[order.status] ?? [];
  if (!allowed.includes(outcome)) {
    throw new ServiceError("Only disputed orders can be resolved.");
  }
  const trimmed = note.trim();
  if (trimmed.length < 5) throw new ServiceError("Add a short resolution note (at least 5 characters).", "note");
  const now = nowIso();

  if (outcome === "completed") {
    await store.update("orders", order.id, {
      status: "completed",
      completed_at: now,
      updated_at: now,
    });
    await notifyUser(
      store,
      order.buyer_id,
      "dispute_resolved",
      "Dispute resolved — order completed",
      `Our team reviewed order ${order.order_number} and marked it completed. Note: ${trimmed}`,
      `/orders/${order.id}`,
    );
    await notifyUser(
      store,
      order.seller_id,
      "dispute_resolved",
      "Dispute resolved — order completed",
      `Our team reviewed order ${order.order_number} and marked it completed. Note: ${trimmed}`,
      `/orders/${order.id}`,
    );
  } else {
    await store.update("orders", order.id, { status: "cancelled", cancelled_at: now, updated_at: now });
    await restoreStockForOrder(store, order.id, now);
    await notifyUser(
      store,
      order.buyer_id,
      "dispute_resolved",
      "Dispute resolved — order cancelled",
      `Our team reviewed order ${order.order_number} and cancelled it.${
        order.payment_status === "successful"
          ? " If you paid, the LensMarket team will process your refund manually and mark it refunded."
          : ""
      } Note: ${trimmed}`,
      `/orders/${order.id}`,
    );
    await notifyUser(
      store,
      order.seller_id,
      "dispute_resolved",
      "Dispute resolved — order cancelled",
      `Our team reviewed order ${order.order_number} and cancelled it. Note: ${trimmed}`,
      `/orders/${order.id}`,
    );
    if (order.payment_status === "successful") {
      await notifyAdmins(
        store,
        "refund_required",
        "Disputed order cancelled — refund required",
        `Order ${order.order_number} was cancelled after review and was paid. Process the refund manually, then mark it refunded.`,
        "/admin?tab=disputes",
      );
    }
  }
  await recomputeSellerReputation(store, order.seller_id);
  await writeAuditLog(store, admin.id, "dispute.resolved", "order", order.id, {
    outcome,
    note: trimmed,
  });
}

/**
 * Marks a successful payment as refunded. This is an acknowledgement that the
 * administrator has already sent the money back manually — LensMarket never
 * automates M-Pesa or CKB reversals.
 */
export async function markPaymentRefunded(
  store: DataStore,
  admin: SessionUser,
  paymentId: string,
  note: string,
): Promise<void> {
  if (admin.role !== "admin") throw new ServiceError("Administrator access is required.");
  const payment = await store.get("payments", paymentId);
  if (!payment) throw new ServiceError("Payment not found.");
  if (payment.status !== "successful") {
    throw new ServiceError("Only successful payments can be marked as refunded.");
  }
  const order = await store.get("orders", payment.order_id);
  const now = nowIso();
  await store.update("payments", payment.id, {
    status: "refunded",
    failure_reason: null,
    updated_at: now,
  });
  if (order) {
    await store.update("orders", order.id, { payment_status: "refunded", updated_at: now });
    await notifyUser(
      store,
      order.buyer_id,
      "payment_refunded",
      "Refund marked as completed",
      `The LensMarket team has marked payment for order ${order.order_number} as refunded after processing it manually.`,
      `/orders/${order.id}`,
    );
  }
  await writeAuditLog(store, admin.id, "payment.refunded", "payment", payment.id, {
    order_id: payment.order_id,
    method: payment.method,
    amount_kes: payment.amount_kes,
    note: note.trim().slice(0, 500),
  });
}

/* --------------------------------- Reviews ------------------------------- */

export async function submitReview(
  store: DataStore,
  buyer: SessionUser,
  orderId: string,
  input: { rating: number; title?: string; comment: string },
): Promise<void> {
  const order = await store.get("orders", orderId);
  if (!order) throw new ServiceError("Order not found.");
  if (order.buyer_id !== buyer.id) throw new ServiceError("Only the buyer can review this order.");
  if (order.status !== "completed") {
    throw new ServiceError("You can review a seller only after the order is completed.");
  }
  const existing = await store.all("seller_reviews");
  if (existing.some((review) => review.order_id === order.id)) {
    throw new ServiceError("You have already reviewed this order.");
  }
  const rating = Math.round(input.rating);
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    throw new ServiceError("Choose a rating between 1 and 5 stars.", "rating");
  }
  const comment = input.comment.trim();
  if (comment.length < 10) throw new ServiceError("Write at least 10 characters.", "comment");
  if (comment.length > 1500) throw new ServiceError("Review must be 1500 characters or fewer.", "comment");
  const now = nowIso();
  const items = (await store.all("order_items")).filter((item) => item.order_id === order.id);
  const productId = items[0]?.product_id ?? "";
  await store.insert("seller_reviews", {
    id: newId(),
    order_id: order.id,
    product_id: productId,
    buyer_id: buyer.id,
    seller_id: order.seller_id,
    rating,
    title: input.title?.trim() ? input.title.trim().slice(0, 100) : null,
    comment,
    verified_purchase: true,
    created_at: now,
    updated_at: now,
  });
  await recomputeSellerReputation(store, order.seller_id);
  await notifyUser(
    store,
    order.seller_id,
    "review_received",
    `${rating}-star review received`,
    `A verified buyer reviewed order ${order.order_number}.`,
    `/orders/${order.id}`,
  );
  await writeAuditLog(store, buyer.id, "review.created", "order", order.id, { rating });
}

/** Convenience wrapper used by the checkout action. */
export async function placeOrder(buyer: SessionUser, input: CreateOrderInput) {
  return withStore((store) => createOrder(store, buyer, input));
}
