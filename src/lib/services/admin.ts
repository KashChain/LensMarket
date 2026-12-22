import type { DataStore } from "../store";
import type {
  AdminAnalytics,
  AuditLogRow,
  BusinessProfileRow,
  BusinessVerificationRow,
  ContactMessageRow,
  IndividualProfileRow,
  OrderRow,
  OrderWithDetails,
  PaymentRow,
  ReportRow,
  ReportStatus,
  SessionUser,
  UserRow,
} from "../types";
import {
  listAnchorQueue,
  type AnchorQueueItem,
  anchorEquipmentRecord,
  anchorOwnershipEvent,
  anchorReceipt,
  checkSubmittedAnchor,
} from "./trust";
import { getOrderForViewer, notifyUser, nowIso, writeAuditLog } from "./orders";
import { ServiceError } from "./users";

function requireAdmin(admin: SessionUser): void {
  if (admin.role !== "admin") throw new ServiceError("Administrator access is required.");
}

/* -------------------------------- Analytics ------------------------------- */

export async function getAdminAnalytics(store: DataStore): Promise<AdminAnalytics> {
  const [users, businesses, individuals, products, reports, orders, payments] = await Promise.all([
    store.all("users"),
    store.all("business_profiles"),
    store.all("individual_profiles"),
    store.all("products"),
    store.all("reports"),
    store.all("orders"),
    store.all("payments"),
  ]);
  const successfulPayments = payments.filter((payment) => payment.status === "successful");
  return {
    totalUsers: users.length,
    photographers: users.filter((user) => user.role === "photographer").length,
    shops: users.filter((user) => user.role === "camera_shop").length,
    suspendedUsers: users.filter((user) => user.status === "suspended").length,
    pendingShops: businesses.filter((b) => b.verification_status === "pending").length,
    verifiedShops: businesses.filter((b) => b.verification_status === "verified").length,
    verifiedPhotographers: individuals.filter((p) => p.verification_status === "verified").length,
    activeListings: products.filter((p) => p.availability_status === "in_stock").length,
    outOfStockListings: products.filter((p) => p.availability_status === "out_of_stock").length,
    removedListings: products.filter((p) => p.availability_status === "removed").length,
    openReports: reports.filter((r) => r.status === "open" || r.status === "reviewing").length,
    openDisputes: orders.filter((o) => o.status === "disputed").length,
    totalOrders: orders.length,
    paidOrders: orders.filter((o) => o.payment_status === "successful").length,
    completedOrders: orders.filter((o) => o.status === "completed").length,
    grossMerchandiseValueKes: orders
      .filter((o) => o.payment_status === "successful" || o.payment_status === "refunded")
      .reduce((sum, o) => sum + o.total_kes, 0),
    mpesaPayments: successfulPayments.filter((p) => p.method === "mpesa").length,
    ckbPayments: successfulPayments.filter((p) => p.method === "ckb").length,
    simulatedPayments: successfulPayments.filter((p) => p.environment === "simulation").length,
  };
}

/* ----------------------------- Dashboard data ----------------------------- */

export interface PendingShopView {
  user: UserRow;
  business: BusinessProfileRow;
  documents: BusinessVerificationRow[];
}

export interface PhotographerView {
  user: UserRow;
  profile: IndividualProfileRow;
}

export interface RefundablePaymentView {
  payment: PaymentRow;
  order: OrderRow | null;
  buyerName: string;
  method: string;
}

export interface ReportView extends ReportRow {
  reporterName: string | null;
  reporterEmail: string | null;
}

export interface AdminUserView {
  user: UserRow;
  display_name: string;
  verification: string;
  has_wallet: boolean;
}

export interface AdminDashboardData {
  analytics: AdminAnalytics;
  pendingShops: PendingShopView[];
  allShops: PendingShopView[];
  photographers: PhotographerView[];
  disputes: OrderWithDetails[];
  refundablePayments: RefundablePaymentView[];
  reports: ReportView[];
  contactMessages: ContactMessageRow[];
  anchorQueue: AnchorQueueItem[];
  users: AdminUserView[];
  recentAudit: AuditLogRow[];
}

export async function getAdminDashboardData(store: DataStore, admin: SessionUser): Promise<AdminDashboardData> {
  requireAdmin(admin);
  const [
    analytics,
    users,
    businesses,
    individuals,
    verifications,
    orders,
    payments,
    reports,
    contactMessages,
    anchorQueue,
    auditLogs,
    wallets,
  ] = await Promise.all([
    getAdminAnalytics(store),
    store.all("users"),
    store.all("business_profiles"),
    store.all("individual_profiles"),
    store.all("business_verifications"),
    store.all("orders"),
    store.all("payments"),
    store.all("reports"),
    store.all("contact_messages"),
    listAnchorQueue(store),
    store.all("audit_logs"),
    store.all("wallet_connections"),
  ]);

  const shopViews: PendingShopView[] = businesses
    .map((business) => {
      const user = users.find((row) => row.id === business.user_id);
      if (!user) return null;
      return {
        user,
        business,
        documents: verifications.filter((doc) => doc.business_id === business.user_id),
      };
    })
    .filter((view): view is PendingShopView => Boolean(view))
    .sort((a, b) => (b.business.submitted_at ?? "").localeCompare(a.business.submitted_at ?? ""));

  const pendingShops = shopViews.filter((view) => view.business.verification_status === "pending");

  const photographerViews: PhotographerView[] = individuals
    .map((profile) => {
      const user = users.find((row) => row.id === profile.user_id);
      return user ? { user, profile } : null;
    })
    .filter((view): view is PhotographerView => Boolean(view))
    .sort((a, b) => a.profile.verification_status.localeCompare(b.profile.verification_status));

  const disputedOrders = orders
    .filter((order) => order.status === "disputed")
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const disputes: OrderWithDetails[] = [];
  for (const order of disputedOrders) {
    const view = await getOrderForViewer(store, order.id, admin);
    if (view) disputes.push(view);
  }

  const refundablePayments: RefundablePaymentView[] = payments
    .filter((payment) => payment.status === "successful")
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((payment) => {
      const order = orders.find((row) => row.id === payment.order_id) ?? null;
      const buyer = order ? users.find((row) => row.id === order.buyer_id) : undefined;
      return {
        payment,
        order,
        buyerName: buyer?.full_name ?? "Unknown buyer",
        method: payment.method,
      };
    });

  const reportViews: ReportView[] = [...reports]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((report) => {
      const reporter = report.reporter_id ? users.find((row) => row.id === report.reporter_id) : undefined;
      return {
        ...report,
        reporterName: reporter?.full_name ?? null,
        reporterEmail: reporter?.email ?? null,
      };
    });

  const userViews: AdminUserView[] = users.map((user) => {
    const individual = individuals.find((row) => row.user_id === user.id);
    const business = businesses.find((row) => row.user_id === user.id);
    return {
      user,
      display_name: business?.business_name ?? individual?.display_name ?? user.full_name,
      verification: business?.verification_status ?? individual?.verification_status ?? "n/a",
      has_wallet: wallets.some((wallet) => wallet.user_id === user.id),
    };
  });

  return {
    analytics,
    pendingShops,
    allShops: shopViews,
    photographers: photographerViews,
    disputes,
    refundablePayments,
    reports: reportViews,
    contactMessages: [...contactMessages].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    anchorQueue,
    users: userViews,
    recentAudit: [...auditLogs].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 40),
  };
}

/* --------------------------- Verification reviews ------------------------- */

export async function reviewShopVerification(
  store: DataStore,
  admin: SessionUser,
  shopUserId: string,
  decision: "verified" | "rejected",
  notes: string,
): Promise<void> {
  requireAdmin(admin);
  const business = await store.get("business_profiles", shopUserId);
  if (!business) throw new ServiceError("Camera shop not found.");
  if (business.verification_status === decision) {
    throw new ServiceError(`This shop is already ${decision}.`);
  }
  const trimmed = notes.trim();
  if (decision === "rejected" && trimmed.length < 5) {
    throw new ServiceError("Add a short reason so the shop knows what to fix.", "notes");
  }
  const now = nowIso();
  await store.update("business_profiles", shopUserId, {
    verification_status: decision,
    verification_notes: trimmed || null,
    verified_at: decision === "verified" ? now : null,
    verified_by: decision === "verified" ? admin.id : null,
    updated_at: now,
  });
  for (const doc of (await store.all("business_verifications")).filter((row) => row.business_id === shopUserId)) {
    await store.update("business_verifications", doc.id, {
      reviewed_by: admin.id,
      reviewed_at: now,
      notes: trimmed || null,
    });
  }
  await notifyUser(
    store,
    shopUserId,
    decision === "verified" ? "shop_verified" : "shop_rejected",
    decision === "verified" ? "Your shop is verified" : "Shop verification needs attention",
    decision === "verified"
      ? "Your camera shop has been approved. Your listings and verified badge are now live on LensMarket."
      : `Your shop verification was rejected. ${trimmed}`,
    "/seller",
  );
  await writeAuditLog(store, admin.id, `shop.${decision}`, "business_profile", shopUserId, {
    notes: trimmed.slice(0, 500),
    previous: business.verification_status,
  });
}

export async function reviewPhotographerVerification(
  store: DataStore,
  admin: SessionUser,
  photographerId: string,
  decision: "verified" | "rejected",
  notes: string,
): Promise<void> {
  requireAdmin(admin);
  const user = await store.get("users", photographerId);
  if (!user || user.role !== "photographer") throw new ServiceError("Photographer not found.");
  const profile = (await store.all("individual_profiles")).find((row) => row.user_id === photographerId);
  if (!profile) throw new ServiceError("Photographer profile not found.");
  if (profile.verification_status === decision) throw new ServiceError(`This photographer is already ${decision}.`);
  const trimmed = notes.trim();
  if (decision === "rejected" && trimmed.length < 5) {
    throw new ServiceError("Add a short reason for the photographer.", "notes");
  }
  const now = nowIso();
  await store.update("individual_profiles", photographerId, {
    verification_status: decision,
    verified_at: decision === "verified" ? now : null,
    verified_by: decision === "verified" ? admin.id : null,
    updated_at: now,
  });
  await notifyUser(
    store,
    photographerId,
    decision === "verified" ? "photographer_verified" : "photographer_rejected",
    decision === "verified" ? "Profile verified" : "Profile verification update",
    decision === "verified"
      ? "Your photographer profile now carries the verified badge."
      : `Your verification request was not approved. ${trimmed}`,
    "/dashboard",
  );
  await writeAuditLog(store, admin.id, `photographer.${decision}`, "individual_profile", photographerId, {
    notes: trimmed.slice(0, 500),
  });
}

export async function setUserStatus(
  store: DataStore,
  admin: SessionUser,
  userId: string,
  status: "active" | "suspended",
): Promise<void> {
  requireAdmin(admin);
  if (userId === admin.id) throw new ServiceError("You cannot suspend your own administrator account.");
  const user = await store.get("users", userId);
  if (!user) throw new ServiceError("User not found.");
  if (user.role === "admin") throw new ServiceError("Administrator accounts cannot be suspended here.");
  if (user.status === status) throw new ServiceError(`This account is already ${status}.`);
  await store.update("users", userId, { status, updated_at: nowIso() });
  await notifyUser(
    store,
    userId,
    status === "suspended" ? "account_suspended" : "account_reactivated",
    status === "suspended" ? "Account suspended" : "Account reactivated",
    status === "suspended"
      ? "Your LensMarket account has been suspended. Contact support for details. Your listings are hidden while suspended."
      : "Your LensMarket account has been reactivated.",
    "/dashboard",
  );
  await writeAuditLog(store, admin.id, `user.${status}`, "user", userId, { role: user.role });
}

/* ------------------------------ Reports / inbox ---------------------------- */

export async function updateReportStatus(
  store: DataStore,
  admin: SessionUser,
  reportId: string,
  status: ReportStatus,
  note: string,
): Promise<void> {
  requireAdmin(admin);
  const report = await store.get("reports", reportId);
  if (!report) throw new ServiceError("Report not found.");
  const trimmed = note.trim();
  if ((status === "resolved" || status === "dismissed") && trimmed.length < 3) {
    throw new ServiceError("Add a short resolution note.", "note");
  }
  const now = nowIso();
  await store.update("reports", reportId, {
    status,
    resolution_note: trimmed || report.resolution_note,
    reviewed_by: admin.id,
    reviewed_at: now,
    updated_at: now,
  });
  if (report.reporter_id && (status === "resolved" || status === "dismissed")) {
    await notifyUser(
      store,
      report.reporter_id,
      "report_update",
      status === "resolved" ? "Your report was resolved" : "Your report was reviewed",
      status === "resolved"
        ? `Our team acted on your report. Note: ${trimmed}`
        : `Our team reviewed your report and closed it. Note: ${trimmed}`,
      null,
    );
  }
  await writeAuditLog(store, admin.id, `report.${status}`, "report", reportId, { note: trimmed.slice(0, 400) });
}

export async function setContactMessageStatus(
  store: DataStore,
  admin: SessionUser,
  messageId: string,
  status: "new" | "read",
): Promise<void> {
  requireAdmin(admin);
  const message = await store.get("contact_messages", messageId);
  if (!message) throw new ServiceError("Message not found.");
  await store.update("contact_messages", messageId, { status });
  await writeAuditLog(store, admin.id, "contact.status", "contact_message", messageId, { status });
}

/* --------------------------- Listing moderation --------------------------- */

export async function adminSetProductRemoved(
  store: DataStore,
  admin: SessionUser,
  productId: string,
  removed: boolean,
): Promise<void> {
  requireAdmin(admin);
  const product = await store.get("products", productId);
  if (!product) throw new ServiceError("Listing not found.");
  const now = nowIso();
  if (removed) {
    await store.update("products", product.id, {
      availability_status: "removed",
      updated_at: now,
    });
  } else {
    if (product.availability_status !== "removed") throw new ServiceError("This listing is not removed.");
    await store.update("products", product.id, {
      availability_status: product.stock > 0 ? "in_stock" : "out_of_stock",
      updated_at: now,
    });
  }
  await notifyUser(
    store,
    product.seller_id,
    removed ? "listing_removed" : "listing_restored",
    removed ? "Listing removed by LensMarket" : "Listing restored",
    removed
      ? `Your listing "${product.title}" was removed by an administrator after a moderation review.`
      : `Your listing "${product.title}" has been restored.`,
    "/seller",
  );
  await writeAuditLog(store, admin.id, removed ? "product.removed" : "product.restored", "product", product.id, {
    title: product.title,
  });
}

/* ----------------------------- Anchor recovery ---------------------------- */

export interface AnchorRetryOutcome {
  ok: boolean;
  message: string;
}

export async function retryAnchor(
  store: DataStore,
  admin: SessionUser,
  kind: "receipt" | "equipment" | "ownership",
  id: string,
): Promise<AnchorRetryOutcome> {
  requireAdmin(admin);
  let result;
  try {
    if (kind === "receipt") {
      const row = await store.get("transaction_receipts", id);
      if (!row) throw new ServiceError("Receipt not found.");
      result = row.anchor_status === "submitted" && row.anchor_tx_hash
        ? await refreshSubmitted(store, kind, id, row.anchor_tx_hash)
        : await anchorReceipt(store, id);
    } else if (kind === "equipment") {
      const row = await store.get("equipment_records", id);
      if (!row) throw new ServiceError("Equipment record not found.");
      result = row.anchor_status === "submitted" && row.anchor_tx_hash
        ? await refreshSubmitted(store, kind, id, row.anchor_tx_hash)
        : await anchorEquipmentRecord(store, id);
    } else {
      const row = await store.get("ownership_events", id);
      if (!row) throw new ServiceError("Ownership event not found.");
      result = row.anchor_status === "submitted" && row.anchor_tx_hash
        ? await refreshSubmitted(store, kind, id, row.anchor_tx_hash)
        : await anchorOwnershipEvent(store, id);
    }
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw new ServiceError(error instanceof Error ? error.message : "Anchor attempt failed.");
  }
  await writeAuditLog(store, admin.id, "anchor.retry", kind, id, {
    status: result.status,
    tx_hash: result.txHash,
  });
  return { ok: result.status !== "failed", message: result.note };
}

async function refreshSubmitted(
  store: DataStore,
  kind: "receipt" | "equipment" | "ownership",
  id: string,
  txHash: string,
) {
  const result = await checkSubmittedAnchor(kind, txHash);
  if (result.status === "confirmed") {
    const anchoredAt = result.anchoredAt ?? nowIso();
    if (kind === "receipt") {
      await store.update("transaction_receipts", id, {
        anchor_status: "confirmed",
        anchored_at: anchoredAt,
      });
    } else if (kind === "equipment") {
      await store.update("equipment_records", id, {
        anchor_status: "confirmed",
        anchored_at: anchoredAt,
        updated_at: nowIso(),
      });
    } else {
      await store.update("ownership_events", id, {
        anchor_status: "confirmed",
        anchored_at: anchoredAt,
      });
    }
  }
  return result;
}
