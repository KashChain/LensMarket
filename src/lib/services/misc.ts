import { newId } from "../crypto";
import type { DataStore } from "../store";
import type {
  ContactMessageRow,
  NotificationRow,
  ReportRow,
  ReportTargetType,
  SessionUser,
} from "../types";
import { notifyAdmins, nowIso, writeAuditLog } from "./orders";
import { ServiceError } from "./users";

/* ----------------------------- Notifications ------------------------------ */

export async function listNotifications(
  store: DataStore,
  userId: string,
  limit = 30,
): Promise<NotificationRow[]> {
  return (await store.all("notifications"))
    .filter((row) => row.user_id === userId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit);
}

export async function countUnreadNotifications(store: DataStore, userId: string): Promise<number> {
  return (await store.all("notifications")).filter((row) => row.user_id === userId && !row.is_read).length;
}

export async function markNotificationRead(store: DataStore, userId: string, notificationId: string): Promise<void> {
  const row = await store.get("notifications", notificationId);
  if (!row || row.user_id !== userId) return;
  if (!row.is_read) await store.update("notifications", notificationId, { is_read: true });
}

export async function markAllNotificationsRead(store: DataStore, userId: string): Promise<void> {
  const rows = (await store.all("notifications")).filter((row) => row.user_id === userId && !row.is_read);
  for (const row of rows) {
    await store.update("notifications", row.id, { is_read: true });
  }
}

/* ------------------------------ Contact form ------------------------------ */

export async function submitContactMessage(
  store: DataStore,
  input: { name: string; email: string; subject: string; message: string },
): Promise<ContactMessageRow> {
  const row: ContactMessageRow = {
    id: newId(),
    name: input.name,
    email: input.email,
    subject: input.subject,
    message: input.message,
    status: "new",
    created_at: nowIso(),
  };
  await store.insert("contact_messages", row);
  await notifyAdmins(
    store,
    "contact_message",
    "New contact message",
    `${input.name}: ${input.subject}`,
    "/admin?tab=messages",
  );
  return row;
}

/* -------------------------------- Reports -------------------------------- */

export async function submitReport(
  store: DataStore,
  reporter: SessionUser,
  input: {
    target_type: ReportTargetType;
    target_product_id?: string;
    target_user_id?: string;
    target_order_id?: string;
    reason: string;
    details?: string;
  },
): Promise<ReportRow> {
  let targetProductId: string | null = null;
  let targetUserId: string | null = null;
  let targetOrderId: string | null = null;

  if (input.target_type === "listing") {
    const product = input.target_product_id ? await store.get("products", input.target_product_id) : null;
    if (!product) throw new ServiceError("The listing you are reporting could not be found.");
    if (product.seller_id === reporter.id) throw new ServiceError("You cannot report your own listing.");
    targetProductId = product.id;
    targetUserId = product.seller_id;
  } else if (input.target_type === "user") {
    const target = input.target_user_id ? await store.get("users", input.target_user_id) : null;
    if (!target || target.role === "admin") throw new ServiceError("The seller you are reporting could not be found.");
    if (target.id === reporter.id) throw new ServiceError("You cannot report yourself.");
    targetUserId = target.id;
  } else {
    const order = input.target_order_id ? await store.get("orders", input.target_order_id) : null;
    if (!order) throw new ServiceError("The order you are reporting could not be found.");
    if (order.buyer_id !== reporter.id && order.seller_id !== reporter.id) {
      throw new ServiceError("You can only report an order you are part of.");
    }
    targetOrderId = order.id;
    targetUserId = order.buyer_id === reporter.id ? order.seller_id : order.buyer_id;
  }

  const existing = await store.all("reports");
  const duplicate = existing.some(
    (report) =>
      report.reporter_id === reporter.id &&
      report.status !== "resolved" &&
      report.status !== "dismissed" &&
      report.target_type === input.target_type &&
      report.target_product_id === targetProductId &&
      report.target_user_id === targetUserId &&
      report.target_order_id === targetOrderId,
  );
  if (duplicate) throw new ServiceError("You already have an open report for this. Our team will review it.");

  const now = nowIso();
  const report: ReportRow = {
    id: newId(),
    reporter_id: reporter.id,
    target_type: input.target_type,
    target_product_id: targetProductId,
    target_user_id: targetUserId,
    target_order_id: targetOrderId,
    reason: input.reason,
    details: input.details?.trim() ? input.details.trim() : null,
    status: "open",
    resolution_note: null,
    reviewed_by: null,
    reviewed_at: null,
    created_at: now,
    updated_at: now,
  };
  await store.insert("reports", report);
  await notifyAdmins(
    store,
    "report_created",
    "New report submitted",
    `${input.reason} (${input.target_type})`,
    "/admin?tab=reports",
  );
  await writeAuditLog(store, reporter.id, "report.created", "report", report.id, {
    target_type: input.target_type,
    reason: input.reason,
  });
  return report;
}
