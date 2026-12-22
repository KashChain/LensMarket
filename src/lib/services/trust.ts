import { getAnchorMode, getCkbNetwork } from "../backend";
import { hashRecord, newId, newReceiptNumber, sha256Hex } from "../crypto";
import type { DataStore } from "../store";
import type {
  AnchorResult,
  AnchorStatus,
  CkbTransactionRow,
  EquipmentRecordRow,
  MpesaTransactionRow,
  OrderItemRow,
  OrderRow,
  OwnershipEventRow,
  PaymentRow,
  ProductRow,
  SellerReputationRow,
  TransactionReceiptRow,
} from "../types";

type AnchorKind = "receipt" | "equipment" | "ownership";

function simulatedTxHash(kind: AnchorKind, id: string, hashHex: string): string {
  return `0x${sha256Hex(`lensmarket-simulated-anchor:${kind}:${id}:${hashHex}`)}`;
}

/**
 * Attempts to anchor a hash on CKB according to CKB_ANCHOR_MODE:
 *  - live:      publish a data cell containing the hash using the operator key
 *  - simulated: record a clearly-labelled simulated anchor (never broadcast)
 *  - off:       leave the record off-chain (unanchored)
 */
export async function anchorHash(
  kind: AnchorKind,
  id: string,
  hashHex: string,
): Promise<AnchorResult> {
  const mode = getAnchorMode();
  const now = new Date().toISOString();

  if (mode === "off") {
    return {
      status: "unanchored",
      txHash: null,
      anchoredAt: null,
      note: "On-chain anchoring is disabled (CKB_ANCHOR_MODE=off). The record hash is stored off-chain only.",
    };
  }

  if (mode === "simulated") {
    return {
      status: "simulated",
      txHash: simulatedTxHash(kind, id, hashHex),
      anchoredAt: now,
      note: "Simulated anchor for development. Nothing was broadcast to CKB and this hash is not a real transaction.",
    };
  }

  // Live anchoring
  try {
    const privateKeyRaw = process.env.CKB_ANCHOR_PRIVATE_KEY?.trim();
    if (!privateKeyRaw) throw new Error("CKB_ANCHOR_PRIVATE_KEY is not configured.");
    const privateKey = privateKeyRaw.startsWith("0x") ? privateKeyRaw : `0x${privateKeyRaw}`;
    const { ccc } = await import("@ckb-ccc/shell");
    const network = getCkbNetwork();
    const owner = network === "mainnet" ? ccc.ClientPublicMainnet.open() : ccc.ClientPublicTestnet.open();
    try {
      const client = owner.value;
      const signer = new ccc.SignerCkbPrivateKey(client, privateKey);
      const addresses = await signer.getAddresses();
      const anchorAddress = addresses[0];
      if (!anchorAddress) throw new Error("The anchoring key does not have a CKB address.");
      const { script: lock } = await ccc.Address.fromString(anchorAddress, client);
      const dataHex = ccc.hexFrom(new TextEncoder().encode(`LensMarket|${kind}|${id}|${hashHex}`));
      const output = ccc.CellOutput.from({ lock }, dataHex);
      const tx = ccc.Transaction.from({ outputs: [output], outputsData: [dataHex] });
      await tx.completeInputsByCapacity(signer);
      await tx.completeFeeBy(signer);
      const txHash = await signer.sendTransaction(tx);
      try {
        await client.waitTransaction(txHash, 1, 40_000);
        return {
          status: "confirmed",
          txHash,
          anchoredAt: new Date().toISOString(),
          note: `Anchored on CKB ${network} in a committed transaction.`,
        };
      } catch {
        return {
          status: "submitted",
          txHash,
          anchoredAt: null,
          note: `Transaction broadcast to CKB ${network}; waiting for confirmation. Use "Check confirmation" to refresh.`,
        };
      }
    } finally {
      await owner.dispose();
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown anchoring error";
    console.error("[LensMarket] CKB anchor failed:", message);
    return {
      status: "failed",
      txHash: null,
      anchoredAt: null,
      note: `Anchoring failed: ${message}. An administrator can retry from the admin dashboard.`,
    };
  }
}

async function applyAnchorResult(
  store: DataStore,
  kind: AnchorKind,
  id: string,
  hashHex: string,
  result: AnchorResult,
): Promise<void> {
  if (kind === "receipt") {
    await store.update("transaction_receipts", id, {
      anchor_status: result.status,
      anchor_tx_hash: result.txHash,
      anchored_at: result.anchoredAt,
    });
  } else if (kind === "equipment") {
    await store.update("equipment_records", id, {
      anchor_status: result.status,
      anchor_tx_hash: result.txHash,
      anchored_at: result.anchoredAt,
      updated_at: new Date().toISOString(),
    });
  } else {
    await store.update("ownership_events", id, {
      anchor_status: result.status,
      anchor_tx_hash: result.txHash,
      anchored_at: result.anchoredAt,
    });
  }
}

export async function anchorEquipmentRecord(store: DataStore, recordId: string): Promise<AnchorResult> {
  const record = await store.get("equipment_records", recordId);
  if (!record) throw new Error("Equipment record not found.");
  const result = await anchorHash("equipment", record.id, record.record_hash);
  await applyAnchorResult(store, "equipment", record.id, record.record_hash, result);
  return result;
}

export async function anchorOwnershipEvent(store: DataStore, eventId: string): Promise<AnchorResult> {
  const event = await store.get("ownership_events", eventId);
  if (!event) throw new Error("Ownership event not found.");
  const result = await anchorHash("ownership", event.id, event.event_hash);
  await applyAnchorResult(store, "ownership", event.id, event.event_hash, result);
  return result;
}

export async function anchorReceipt(store: DataStore, receiptId: string): Promise<AnchorResult> {
  const receipt = await store.get("transaction_receipts", receiptId);
  if (!receipt) throw new Error("Receipt not found.");
  const result = await anchorHash("receipt", receipt.id, receipt.receipt_hash);
  await applyAnchorResult(store, "receipt", receipt.id, receipt.receipt_hash, result);
  return result;
}

/** Re-checks a previously submitted live anchor and promotes it once committed. */
export async function checkSubmittedAnchor(kind: AnchorKind, txHash: string): Promise<AnchorResult> {
  try {
    const { ccc } = await import("@ckb-ccc/shell");
    const network = getCkbNetwork();
    const owner = network === "mainnet" ? ccc.ClientPublicMainnet.open() : ccc.ClientPublicTestnet.open();
    try {
      const response = await owner.value.getTransaction(txHash);
      if (response && response.status === "committed") {
        return {
          status: "confirmed",
          txHash,
          anchoredAt: new Date().toISOString(),
          note: `Confirmed on CKB ${network}.`,
        };
      }
      return {
        status: "submitted",
        txHash,
        anchoredAt: null,
        note: `Still pending on CKB ${network}. Check again in a moment.`,
      };
    } finally {
      await owner.dispose();
    }
  } catch (error) {
    return {
      status: "submitted",
      txHash,
      anchoredAt: null,
      note: `Could not refresh confirmation yet: ${(error as Error).message}`,
    };
  }
}

/* --------------------------- Equipment records --------------------------- */

/**
 * Creates the equipment record and the initial "listed" ownership event for a
 * newly created product, then attempts to anchor both.
 */
export async function createEquipmentForProduct(
  store: DataStore,
  product: ProductRow,
): Promise<{ record: EquipmentRecordRow; listedEvent: OwnershipEventRow }> {
  const now = product.created_at;
  const category = await store.get("categories", product.category_id);
  const existingRecords = await store.all("equipment_records");
  if (existingRecords.some((record) => record.product_id === product.id)) {
    throw new Error("An equipment record already exists for this product.");
  }
  const payload = {
    type: "equipment_record_v1",
    equipment_id: product.equipment_id,
    product_id: product.id,
    seller_id: product.seller_id,
    category_slug: category?.slug ?? null,
    model: product.model,
    title: product.title,
    condition: product.condition,
    recorded_at: now,
  };
  const recordHash = hashRecord(payload);
  const anchor = await anchorHash("equipment", product.id, recordHash);
  const record: EquipmentRecordRow = {
    id: newId(),
    equipment_id: product.equipment_id,
    product_id: product.id,
    model: product.model,
    category_id: product.category_id,
    seller_id: product.seller_id,
    current_owner_id: product.seller_id,
    condition: product.condition,
    record_hash: recordHash,
    record_payload: payload,
    anchor_status: anchor.status,
    anchor_tx_hash: anchor.txHash,
    anchored_at: anchor.anchoredAt,
    created_at: now,
    updated_at: now,
  };
  await store.insert("equipment_records", record);

  const listedPayload = {
    type: "ownership_event_v1",
    event_type: "listed",
    equipment_id: product.equipment_id,
    record_hash: recordHash,
    from_user_id: null,
    to_user_id: product.seller_id,
    order_id: null,
    previous_event_hash: null,
    created_at: now,
  };
  const listedHash = hashRecord(listedPayload);
  const listedAnchor = await anchorHash("ownership", record.id, listedHash);
  const listedEvent: OwnershipEventRow = {
    id: newId(),
    equipment_record_id: record.id,
    equipment_id: product.equipment_id,
    event_type: "listed",
    from_user_id: null,
    to_user_id: product.seller_id,
    order_id: null,
    event_hash: listedHash,
    payload: listedPayload,
    anchor_status: listedAnchor.status,
    anchor_tx_hash: listedAnchor.txHash,
    anchored_at: listedAnchor.anchoredAt,
    created_at: now,
  };
  await store.insert("ownership_events", listedEvent);
  return { record, listedEvent };
}

/**
 * Records the transfer of an equipment record from seller to buyer once an
 * order is paid. Chained to the previous ownership event hash.
 */
export async function transferEquipmentOwnership(
  store: DataStore,
  input: {
    order: OrderRow;
    product: ProductRow;
    fromUserId: string;
    toUserId: string;
    at: string;
    /** True when the buyer becomes the holder of the equipment record (stock reaches zero). */
    makeCurrentOwner?: boolean;
  },
): Promise<OwnershipEventRow | null> {
  const records = await store.all("equipment_records");
  const record = records.find((item) => item.product_id === input.product.id);
  if (!record) return null;
  // Idempotency: one transfer event per order.
  const events = await store.all("ownership_events");
  if (events.some((event) => event.order_id === input.order.id && event.event_type === "transferred")) {
    return events.find((event) => event.order_id === input.order.id && event.event_type === "transferred") ?? null;
  }
  const previous = events
    .filter((event) => event.equipment_record_id === record.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];

  const payload = {
    type: "ownership_event_v1",
    event_type: "transferred",
    equipment_id: record.equipment_id,
    record_hash: record.record_hash,
    from_user_id: input.fromUserId,
    to_user_id: input.toUserId,
    order_id: input.order.id,
    previous_event_hash: previous?.event_hash ?? null,
    created_at: input.at,
  };
  const eventHash = hashRecord(payload);
  const eventId = newId();
  const anchor = await anchorHash("ownership", eventId, eventHash);
  const event: OwnershipEventRow = {
    id: eventId,
    equipment_record_id: record.id,
    equipment_id: record.equipment_id,
    event_type: "transferred",
    from_user_id: input.fromUserId,
    to_user_id: input.toUserId,
    order_id: input.order.id,
    event_hash: eventHash,
    payload,
    anchor_status: anchor.status,
    anchor_tx_hash: anchor.txHash,
    anchored_at: anchor.anchoredAt,
    created_at: input.at,
  };
  await store.insert("ownership_events", event);
  if (input.makeCurrentOwner !== false) {
    await store.update("equipment_records", record.id, {
      current_owner_id: input.toUserId,
      updated_at: input.at,
    });
  }
  return event;
}

/* -------------------------------- Receipts ------------------------------- */

export interface ReceiptPayloadInput {
  order: OrderRow;
  payment: PaymentRow;
  items: OrderItemRow[];
  buyerDisplayName: string;
  seller: { id: string; display_name: string; verification_status: string };
}

export function buildReceiptPayload(input: ReceiptPayloadInput) {
  const { order, payment, items } = input;
  return {
    type: "transaction_receipt_v1",
    receipt_number: "PENDING",
    verification_code: order.verification_code,
    order_id: order.id,
    order_number: order.order_number,
    order_status: order.status,
    issued_at: payment.completed_at ?? new Date().toISOString(),
    currency: "KES",
    is_demo: order.is_demo,
    payment_environment: payment.environment,
    payment: {
      method: payment.method,
      status: payment.status,
      environment: payment.environment,
      provider_ref: payment.provider_ref,
      amount_kes: payment.amount_kes,
      amount_ckb: payment.amount_ckb,
    },
    items: items.map((item) => ({
      title: item.title_snapshot,
      condition: item.condition_snapshot,
      quantity: item.quantity,
      unit_price_kes: item.unit_price_kes,
      line_total_kes: item.line_total_kes,
      equipment_id: item.equipment_id,
    })),
    totals: {
      subtotal_kes: order.subtotal_kes,
      total_kes: order.total_kes,
    },
    buyer: { id: order.buyer_id, display_name: input.buyerDisplayName },
    seller: input.seller,
  };
}

/**
 * Creates the immutable payment receipt for a paid order and anchors its hash.
 * Idempotent: an order has at most one receipt.
 */
export async function createReceiptForOrder(
  store: DataStore,
  input: ReceiptPayloadInput,
): Promise<TransactionReceiptRow> {
  const existing = (await store.all("transaction_receipts")).find((row) => row.order_id === input.order.id);
  if (existing) return existing;

  const receiptNumber = newReceiptNumber(new Date(input.payment.completed_at ?? Date.now()));
  const payload = { ...buildReceiptPayload(input), receipt_number: receiptNumber };
  const receiptHash = hashRecord(payload);
  const receiptId = newId();
  const anchor = await anchorHash("receipt", receiptId, receiptHash);
  const receipt: TransactionReceiptRow = {
    id: receiptId,
    order_id: input.order.id,
    receipt_number: receiptNumber,
    verification_code: input.order.verification_code,
    payload,
    receipt_hash: receiptHash,
    anchor_status: anchor.status,
    anchor_tx_hash: anchor.txHash,
    anchored_at: anchor.anchoredAt,
    environment: input.payment.environment,
    is_demo: input.order.is_demo,
    created_at: input.payment.completed_at ?? new Date().toISOString(),
  };
  await store.insert("transaction_receipts", receipt);
  return receipt;
}

/* ------------------------------ Reputation ------------------------------- */

export async function recomputeSellerReputation(
  store: DataStore,
  sellerId: string,
): Promise<SellerReputationRow> {
  const [reviews, orders, existing] = await Promise.all([
    store.all("seller_reviews"),
    store.all("orders"),
    store.all("seller_reputation"),
  ]);
  const sellerReviews = reviews.filter((review) => review.seller_id === sellerId);
  const sellerOrders = orders.filter((order) => order.seller_id === sellerId);
  const now = new Date().toISOString();
  const reputation: SellerReputationRow = {
    seller_id: sellerId,
    rating_avg: sellerReviews.length
      ? Math.round((sellerReviews.reduce((sum, review) => sum + review.rating, 0) / sellerReviews.length) * 100) / 100
      : 0,
    rating_count: sellerReviews.length,
    verified_reviews: sellerReviews.filter((review) => review.verified_purchase).length,
    completed_orders: sellerOrders.filter((order) => order.status === "completed").length,
    disputes_count: sellerOrders.filter((order) => order.status === "disputed").length,
    updated_at: now,
  };
  const current = existing.find((row) => row.seller_id === sellerId);
  if (current) {
    await store.update("seller_reputation", sellerId, reputation);
  } else {
    await store.insert("seller_reputation", reputation);
  }
  return reputation;
}

/* --------------------------- Receipt verification ------------------------ */

export interface ReceiptVerification {
  query: string;
  found: boolean;
  receipt: TransactionReceiptRow | null;
  order: OrderRow | null;
  items: OrderItemRow[];
  payment: PaymentRow | null;
  ckbTransaction: CkbTransactionRow | null;
  mpesaTransaction: MpesaTransactionRow | null;
  integrity: { recomputedHash: string | null; matches: boolean };
  chain: { checked: boolean; verified: boolean | null; note: string };
  paymentConfirmed: boolean;
  orderStatus: OrderRow["status"] | null;
}

async function verifyLiveAnchorOnChain(
  txHash: string,
  expectedHash: string,
): Promise<{ checked: boolean; verified: boolean | null; note: string }> {
  try {
    const { ccc } = await import("@ckb-ccc/shell");
    const network = getCkbNetwork();
    const owner = network === "mainnet" ? ccc.ClientPublicMainnet.open() : ccc.ClientPublicTestnet.open();
    try {
      const response = await owner.value.getTransaction(txHash);
      if (!response || response.status !== "committed") {
        return {
          checked: true,
          verified: false,
          note: `Transaction ${txHash.slice(0, 14)}… is not committed on CKB ${network} yet.`,
        };
      }
      const raw = response.transaction;
      let outputsData: unknown = (raw as { outputsData?: unknown }).outputsData;
      if (!outputsData) {
        const inner = (raw as { transaction?: { outputsData?: unknown } }).transaction;
        outputsData = inner?.outputsData;
      }
      const serialized = JSON.stringify(outputsData ?? []).toLowerCase();
      const present = serialized.includes(expectedHash.toLowerCase().replace(/^0x/, ""));
      return {
        checked: true,
        verified: present,
        note: present
          ? `The receipt hash was found in committed CKB ${network} transaction data.`
          : `The transaction is committed on CKB ${network}, but the receipt hash was not found in its output data.`,
      };
    } finally {
      await owner.dispose();
    }
  } catch (error) {
    return {
      checked: false,
      verified: null,
      note: `Could not reach a CKB ${getCkbNetwork()} node to re-check the anchor: ${(error as Error).message}`,
    };
  }
}

export async function verifyReceiptByCode(store: DataStore, rawQuery: string): Promise<ReceiptVerification> {
  const query = rawQuery.trim();
  const empty: ReceiptVerification = {
    query,
    found: false,
    receipt: null,
    order: null,
    items: [],
    payment: null,
    ckbTransaction: null,
    mpesaTransaction: null,
    integrity: { recomputedHash: null, matches: false },
    chain: { checked: false, verified: null, note: "" },
    paymentConfirmed: false,
    orderStatus: null,
  };
  if (!query) return empty;

  const [receipts, orders] = await Promise.all([
    store.all("transaction_receipts"),
    store.all("orders"),
  ]);
  const needle = query.toLowerCase();
  let receipt = receipts.find(
    (row) =>
      row.verification_code.toLowerCase() === needle || row.receipt_number.toLowerCase() === needle,
  );
  if (!receipt) {
    const order = orders.find((row) => row.order_number.toLowerCase() === needle);
    if (order) receipt = receipts.find((row) => row.order_id === order.id);
  }
  if (!receipt) return empty;

  const order = orders.find((row) => row.id === receipt.order_id) ?? null;
  const [items, payments, ckbTxs, mpesaTxs] = await Promise.all([
    store.all("order_items"),
    store.all("payments"),
    store.all("ckb_transactions"),
    store.all("mpesa_transactions"),
  ]);
  const orderItems = items.filter((item) => item.order_id === receipt.order_id);
  const payment =
    [...payments]
      .filter((row) => row.order_id === receipt.order_id && row.status === "successful")
      .sort((a, b) => (b.completed_at ?? b.created_at).localeCompare(a.completed_at ?? a.created_at))[0] ??
    null;
  const ckbTransaction = ckbTxs.find((row) => row.order_id === receipt.order_id) ?? null;
  const mpesaTransaction = mpesaTxs.find((row) => row.order_id === receipt.order_id) ?? null;

  const recomputedHash = hashRecord(receipt.payload);
  const matches = recomputedHash === receipt.receipt_hash;

  let chain: ReceiptVerification["chain"];
  if (receipt.anchor_status === "confirmed" && receipt.anchor_tx_hash) {
    chain = await verifyLiveAnchorOnChain(receipt.anchor_tx_hash, receipt.receipt_hash);
  } else if (receipt.anchor_status === "submitted" && receipt.anchor_tx_hash) {
    chain = {
      checked: false,
      verified: null,
      note: `Anchor transaction ${receipt.anchor_tx_hash.slice(0, 14)}… was broadcast and is awaiting confirmation.`,
    };
  } else if (receipt.anchor_status === "simulated") {
    chain = {
      checked: false,
      verified: null,
      note: "Simulated anchor (development). This receipt was never broadcast to CKB; the anchor hash is a placeholder, not a real transaction.",
    };
  } else if (receipt.anchor_status === "failed") {
    chain = {
      checked: false,
      verified: null,
      note: "The on-chain anchor attempt failed. The receipt hash is stored off-chain only.",
    };
  } else {
    chain = {
      checked: false,
      verified: null,
      note: "This receipt is stored off-chain only (unanchored). Its hash is not recorded on CKB.",
    };
  }

  return {
    query,
    found: true,
    receipt,
    order,
    items: orderItems,
    payment,
    ckbTransaction,
    mpesaTransaction,
    integrity: { recomputedHash, matches },
    chain,
    paymentConfirmed: payment?.status === "successful",
    orderStatus: order?.status ?? null,
  };
}

/* --------------------------- Admin anchor queue -------------------------- */

export interface AnchorQueueItem {
  kind: AnchorKind;
  id: string;
  label: string;
  reference: string;
  status: AnchorStatus;
  txHash: string | null;
  createdAt: string;
}

export async function listAnchorQueue(store: DataStore): Promise<AnchorQueueItem[]> {
  const [receipts, events, records] = await Promise.all([
    store.all("transaction_receipts"),
    store.all("ownership_events"),
    store.all("equipment_records"),
  ]);
  const items: AnchorQueueItem[] = [];
  for (const receipt of receipts) {
    items.push({
      kind: "receipt",
      id: receipt.id,
      label: `Receipt ${receipt.receipt_number}`,
      reference: receipt.order_id,
      status: receipt.anchor_status,
      txHash: receipt.anchor_tx_hash,
      createdAt: receipt.created_at,
    });
  }
  for (const event of events) {
    items.push({
      kind: "ownership",
      id: event.id,
      label: `Ownership · ${event.event_type} · ${event.equipment_id}`,
      reference: event.equipment_id,
      status: event.anchor_status,
      txHash: event.anchor_tx_hash,
      createdAt: event.created_at,
    });
  }
  for (const record of records) {
    items.push({
      kind: "equipment",
      id: record.id,
      label: `Equipment record · ${record.equipment_id}`,
      reference: record.model,
      status: record.anchor_status,
      txHash: record.anchor_tx_hash,
      createdAt: record.created_at,
    });
  }
  const priority: Record<AnchorStatus, number> = {
    failed: 0,
    unanchored: 1,
    submitted: 2,
    simulated: 3,
    confirmed: 4,
  };
  return items.sort(
    (a, b) => priority[a.status] - priority[b.status] || b.createdAt.localeCompare(a.createdAt),
  );
}
