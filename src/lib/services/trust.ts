import { getAnchorMode, getCkbNetwork } from "../backend";
import { hashRecord, newId, newReceiptNumber, sha256Hex } from "../crypto";
import type { DataStore } from "../store";
import type {
  AnchorResult,
  AnchorStatus,
  CkbNetwork,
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
  const recordId = newId();
  const anchor = await anchorHash("equipment", recordId, recordHash);
  const record: EquipmentRecordRow = {
    id: recordId,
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
  const listedId = newId();
  const listedAnchor = await anchorHash("ownership", listedId, listedHash);
  const listedEvent: OwnershipEventRow = {
    id: listedId,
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

export interface AnchorChainCheck {
  checked: boolean;
  verified: boolean | null;
  note: string;
}

interface AnchorCheckRequest {
  status: AnchorStatus;
  txHash: string | null;
  expectedHash: string;
  /** Human label for the hashed value, e.g. "receipt hash". */
  label: string;
  /** Human label for the thing itself, e.g. "receipt". */
  subject: string;
}

/**
 * Checks whether a SHA-256 hex hash is embedded in raw CKB transaction output
 * data. Anchors embed the hash as UTF-8 text (hex-encoded inside the data
 * field), while raw-bytes anchors contain the hash hex directly. Both forms
 * are recognised; hex encoding the literal hash as text (the earlier bug)
 * would never match because CKB returns outputsData as hex bytes.
 */
export function anchorDataContainsHash(outputsData: unknown, expectedHash: string): boolean {
  const needle = expectedHash.trim().toLowerCase().replace(/^0x/, "");
  if (!/^[0-9a-f]+$/.test(needle)) return false;
  const encodedNeedle = Buffer.from(needle, "utf8").toString("hex");
  const entries = Array.isArray(outputsData) ? outputsData : [outputsData];
  for (const entry of entries) {
    if (typeof entry !== "string" || entry.length === 0) continue;
    const hex = entry.toLowerCase().replace(/^0x/, "");
    if (!/^[0-9a-f]*$/.test(hex) || hex.length % 2 !== 0) continue;
    if (hex.includes(encodedNeedle)) return true;
    if (hex.includes(needle)) return true;
    if (Buffer.from(hex, "hex").toString("utf8").toLowerCase().includes(needle)) return true;
  }
  return false;
}

function unverifiedAnchorCheck(request: AnchorCheckRequest): AnchorChainCheck | null {
  if (request.status === "confirmed" && request.txHash) return null;
  if (request.status === "confirmed") {
    return {
      checked: false,
      verified: null,
      note: `This ${request.subject} is marked as anchored, but no CKB transaction hash was recorded.`,
    };
  }
  if (request.status === "submitted") {
    // A submitted anchor still has a real transaction hash, so it is re-checked
    // against the node: it may have been committed (or rejected) since it was
    // recorded. Without a hash there is nothing to look up.
    if (request.txHash) return null;
    return {
      checked: false,
      verified: null,
      note: `The anchor transaction for this ${request.subject} was submitted, but its transaction hash is missing.`,
    };
  }
  if (request.status === "simulated") {
    return {
      checked: false,
      verified: null,
      note: `Simulated anchor (development). This ${request.subject} was never broadcast to CKB; the anchor transaction hash is a placeholder, not a real transaction.`,
    };
  }
  if (request.status === "failed") {
    return {
      checked: false,
      verified: null,
      note: `The on-chain anchor attempt for this ${request.subject} failed. Its ${request.label} is stored off-chain only.`,
    };
  }
  return {
    checked: false,
    verified: null,
    note: `This ${request.subject} is stored off-chain only (unanchored). Its ${request.label} is not recorded on CKB.`,
  };
}

/**
 * Re-checks one or more anchor records against the CKB node. Confirmed and
 * submitted anchors with a transaction hash are fetched, so a broadcast that
 * has since committed (or been rejected) is reported truthfully. Unanchored,
 * simulated and failed records get an explanatory note and never count as
 * verified. A single client is opened and all transactions are queried in
 * parallel.
 */
async function checkAnchorsOnChain(
  requests: AnchorCheckRequest[],
  network: CkbNetwork = getCkbNetwork(),
): Promise<AnchorChainCheck[]> {
  const results: Array<AnchorChainCheck | null> = requests.map((request) => unverifiedAnchorCheck(request));
  const pending = requests
    .map((request, index) => ({ request, index }))
    .filter(({ index }) => results[index] === null);
  if (pending.length === 0) return results as AnchorChainCheck[];

  try {
    const { ccc } = await import("@ckb-ccc/shell");
    const owner = network === "mainnet" ? ccc.ClientPublicMainnet.open() : ccc.ClientPublicTestnet.open();
    try {
      await Promise.all(
        pending.map(async ({ request, index }) => {
          const txHash = request.txHash ?? "";
          if (!/^0x[0-9a-f]{64}$/i.test(txHash)) {
            results[index] = {
              checked: false,
              verified: false,
              note: `The recorded anchor transaction hash for this ${request.subject} is not a valid CKB transaction hash.`,
            };
            return;
          }
          try {
            const response = await owner.value.getTransaction(txHash);
            if (!response) {
              results[index] = classifyAnchorTxResponse({
                txHash,
                found: false,
                status: null,
                hashPresent: null,
                network,
                label: request.label,
                subject: request.subject,
                recordedStatus: request.status,
              });
              return;
            }
            const raw = response.transaction as {
              outputsData?: unknown;
              transaction?: { outputsData?: unknown };
            };
            const outputsData = raw.outputsData ?? raw.transaction?.outputsData;
            results[index] = classifyAnchorTxResponse({
              txHash,
              found: true,
              status: response.status as AnchorTxStatus,
              hashPresent:
                response.status === "committed" && outputsData !== undefined && outputsData !== null
                  ? anchorDataContainsHash(outputsData, request.expectedHash)
                  : null,
              network,
              label: request.label,
              subject: request.subject,
              recordedStatus: request.status,
            });
          } catch (error) {
            results[index] = {
              checked: false,
              verified: null,
              note: `Could not re-check the anchor on CKB ${network}: ${(error as Error).message}`,
            };
          }
        }),
      );
    } finally {
      await owner.dispose();
    }
  } catch (error) {
    const note = `Could not reach a CKB ${network} node to re-check the anchor: ${(error as Error).message}`;
    for (const { index } of pending) {
      results[index] = { checked: false, verified: null, note };
    }
  }
  return results as AnchorChainCheck[];
}

function localAnchorCheck(request: AnchorCheckRequest, network: CkbNetwork): AnchorChainCheck {
  const known = unverifiedAnchorCheck(request);
  if (known) return known;
  if (request.status === "submitted") {
    return {
      checked: false,
      verified: null,
      note: `Anchor transaction ${request.txHash?.slice(0, 14)}… for this ${request.subject} was broadcast to CKB ${network} and is awaiting confirmation.`,
    };
  }
  return {
    checked: false,
    verified: null,
    note: `Recorded as anchored on CKB ${network}. Open the verification page to re-check the committed transaction.`,
  };
}

export type AnchorTxStatus = "sent" | "pending" | "proposed" | "committed" | "unknown" | "rejected";

export interface AnchorTxObservation {
  txHash: string;
  /** True when the CKB node returned a transaction for this hash. */
  found: boolean;
  /** Status reported by the node; null when the transaction was not found. */
  status: AnchorTxStatus | null;
  /** Result of looking for the hash in the transaction output data; null when it could not be read. */
  hashPresent: boolean | null;
  network: CkbNetwork;
  /** Human label for the hashed value, e.g. "receipt hash". */
  label: string;
  /** Human label for the thing itself, e.g. "receipt". */
  subject: string;
  /** Anchor status stored on the record, used to explain a stale status. */
  recordedStatus?: AnchorStatus;
}

/**
 * Turns one CKB node observation into a verification result. Only a committed
 * transaction whose output data contains the expected hash counts as verified;
 * pending, rejected, missing and unreadable transactions never do.
 */
export function classifyAnchorTxResponse(observation: AnchorTxObservation): AnchorChainCheck {
  const { txHash, found, status, hashPresent, network, label, subject, recordedStatus } = observation;
  const short = `${txHash.slice(0, 14)}…`;

  if (!found) {
    return {
      checked: true,
      verified: null,
      note: `Transaction ${short} was not found on CKB ${network}. It may have been rejected, dropped, or not indexed yet, so this ${subject} is not confirmed on chain.`,
    };
  }

  if (status === "committed") {
    if (hashPresent === true) {
      const stale =
        recordedStatus === "submitted"
          ? " The stored record still says submitted; refresh the anchor status to update it."
          : "";
      return {
        checked: true,
        verified: true,
        note: `The ${label} was found in committed CKB ${network} transaction data.${stale}`,
      };
    }
    if (hashPresent === false) {
      return {
        checked: true,
        verified: false,
        note: `The transaction is committed on CKB ${network}, but the ${label} was not found in its output data.`,
      };
    }
    return {
      checked: false,
      verified: null,
      note: `The transaction is committed on CKB ${network}, but its output data could not be read.`,
    };
  }

  if (status === "rejected") {
    return {
      checked: true,
      verified: false,
      note: `CKB ${network} rejected transaction ${short}. Nothing was anchored for this ${subject}.`,
    };
  }

  if (status === "sent" || status === "pending" || status === "proposed") {
    return {
      checked: true,
      verified: null,
      note: `Transaction ${short} is ${status} on CKB ${network}, not committed yet. This ${subject} is not confirmed on chain.`,
    };
  }

  return {
    checked: false,
    verified: null,
    note: `Transaction ${short} has an unknown status on CKB ${network}, so this ${subject} cannot be confirmed on chain.`,
  };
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

  const [chain] = await checkAnchorsOnChain([
    {
      status: receipt.anchor_status,
      txHash: receipt.anchor_tx_hash,
      expectedHash: receipt.receipt_hash,
      label: "receipt hash",
      subject: "receipt",
    },
  ]);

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

/* ------------------------- Equipment verification ------------------------ */

export interface OwnershipEventVerification {
  event: OwnershipEventRow;
  from_name: string | null;
  to_name: string | null;
  order_number: string | null;
  integrity: {
    recomputedHash: string;
    matches: boolean;
    chainLinkMatches: boolean;
    recordHashMatches: boolean;
    expectedPreviousHash: string | null;
  };
  chain: AnchorChainCheck;
}

export interface EquipmentVerification {
  query: string;
  found: boolean;
  record: EquipmentRecordRow | null;
  product: ProductRow | null;
  categoryName: string | null;
  currentOwnerName: string | null;
  events: OwnershipEventVerification[];
  recordIntegrity: { recomputedHash: string | null; matches: boolean };
  recordChain: AnchorChainCheck;
  /** True when the equipment record and the whole ownership chain pass every integrity check. */
  chainIntact: boolean;
}

/**
 * Verifies an equipment record by equipment ID, record hash, record ID or the
 * hash/ID of one of its ownership events. Recomputes every stored hash from
 * its canonical payload, checks the previous_event_hash chain, and (unless
 * disabled) re-checks confirmed anchors against the CKB node.
 */
export async function verifyEquipmentById(
  store: DataStore,
  rawQuery: string,
  options: { checkChain?: boolean } = {},
): Promise<EquipmentVerification> {
  const query = rawQuery.trim();
  const empty: EquipmentVerification = {
    query,
    found: false,
    record: null,
    product: null,
    categoryName: null,
    currentOwnerName: null,
    events: [],
    recordIntegrity: { recomputedHash: null, matches: false },
    recordChain: { checked: false, verified: null, note: "" },
    chainIntact: false,
  };
  if (!query) return empty;

  const [records, allEvents] = await Promise.all([
    store.all("equipment_records"),
    store.all("ownership_events"),
  ]);
  const needle = query.toLowerCase();
  let record =
    records.find(
      (row) =>
        row.equipment_id.toLowerCase() === needle ||
        row.record_hash.toLowerCase() === needle ||
        row.id.toLowerCase() === needle,
    ) ?? null;
  if (!record) {
    const viaEvent = allEvents.find(
      (row) => row.event_hash.toLowerCase() === needle || row.id.toLowerCase() === needle,
    );
    if (viaEvent) {
      record =
        records.find((row) => row.id === viaEvent.equipment_record_id) ??
        records.find((row) => row.equipment_id === viaEvent.equipment_id) ??
        null;
    }
  }
  if (!record) return empty;

  const [products, categories, users, individuals, businesses, orders] = await Promise.all([
    store.all("products"),
    store.all("categories"),
    store.all("users"),
    store.all("individual_profiles"),
    store.all("business_profiles"),
    store.all("orders"),
  ]);
  const product = products.find((row) => row.id === record.product_id) ?? null;
  const categoryName = categories.find((row) => row.id === record.category_id)?.name ?? null;

  const businessNames = new Map(businesses.map((row) => [row.user_id, row.business_name]));
  const individualNames = new Map(individuals.map((row) => [row.user_id, row.display_name]));
  const userNames = new Map(users.map((row) => [row.id, row.full_name]));
  const orderNumbers = new Map(orders.map((row) => [row.id, row.order_number]));
  const nameFor = (userId: string | null | undefined): string | null => {
    if (!userId) return null;
    return businessNames.get(userId) ?? individualNames.get(userId) ?? userNames.get(userId) ?? null;
  };

  const recordRecomputed = hashRecord(record.record_payload);
  const recordMatches = recordRecomputed === record.record_hash;

  const sortedEvents = allEvents
    .filter(
      (event) =>
        event.equipment_record_id === record.id || event.equipment_id === record.equipment_id,
    )
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  const requests: AnchorCheckRequest[] = [
    {
      status: record.anchor_status,
      txHash: record.anchor_tx_hash,
      expectedHash: record.record_hash,
      label: "equipment record hash",
      subject: "equipment record",
    },
    ...sortedEvents.map((event) => ({
      status: event.anchor_status,
      txHash: event.anchor_tx_hash,
      expectedHash: event.event_hash,
      label: "ownership event hash",
      subject: "ownership event",
    })),
  ];
  const network = getCkbNetwork();
  const checks =
    options.checkChain === false
      ? requests.map((request) => localAnchorCheck(request, network))
      : await checkAnchorsOnChain(requests, network);
  const recordChain = checks[0];
  const eventChains = checks.slice(1);

  const events: OwnershipEventVerification[] = sortedEvents.map((event, index) => {
    const recomputedHash = hashRecord(event.payload);
    const expectedPreviousHash = index === 0 ? null : sortedEvents[index - 1].event_hash;
    const payload = event.payload as {
      previous_event_hash?: unknown;
      record_hash?: unknown;
    };
    const actualPreviousHash =
      typeof payload.previous_event_hash === "string" ? payload.previous_event_hash : null;
    const payloadRecordHash = typeof payload.record_hash === "string" ? payload.record_hash : null;
    return {
      event,
      from_name: nameFor(event.from_user_id),
      to_name: nameFor(event.to_user_id),
      order_number: event.order_id ? orderNumbers.get(event.order_id) ?? null : null,
      integrity: {
        recomputedHash,
        matches: recomputedHash === event.event_hash,
        chainLinkMatches: actualPreviousHash === expectedPreviousHash,
        recordHashMatches: payloadRecordHash === record.record_hash,
        expectedPreviousHash,
      },
      chain: eventChains[index],
    };
  });

  // A record with no ownership events has no chain to verify, so it cannot be
  // reported as intact even when its own hash matches.
  const chainIntact =
    recordMatches &&
    events.length > 0 &&
    events.every(
      (entry) =>
        entry.integrity.matches &&
        entry.integrity.chainLinkMatches &&
        entry.integrity.recordHashMatches,
    );

  return {
    query,
    found: true,
    record,
    product,
    categoryName,
    currentOwnerName: nameFor(record.current_owner_id),
    events,
    recordIntegrity: { recomputedHash: recordRecomputed, matches: recordMatches },
    recordChain,
    chainIntact,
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
