"use server";

import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { enforceRateLimit, rateLimitMessage } from "@/lib/rate-limit";
import {
  adminSetProductRemoved,
  retryAnchor,
  reviewPhotographerVerification,
  reviewShopVerification,
  setContactMessageStatus,
  setUserStatus,
  updateReportStatus,
} from "@/lib/services/admin";
import { adminResolveDispute, markPaymentRefunded } from "@/lib/services/orders";
import { withStore } from "@/lib/store";
import type { ActionState, ReportStatus } from "@/lib/types";
import { failureState, formString } from "@/lib/action-utils";

const REPORT_STATUSES: ReportStatus[] = ["open", "reviewing", "resolved", "dismissed"];

function refreshAdminPaths() {
  revalidatePath("/admin");
  revalidatePath("/marketplace");
  revalidatePath("/");
}

export async function adminAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const admin = await getSessionUser();
  if (!admin) return { ok: false, error: "Please sign in as an administrator." };
  if (admin.role !== "admin") return { ok: false, error: "Administrator access is required." };

  const limit = await enforceRateLimit("admin-action", 120, 10 * 60 * 1000, admin.id);
  if (!limit.allowed) return { ok: false, error: rateLimitMessage(limit) };

  const intent = formString(formData, "intent");
  const notes = formString(formData, "notes") || formString(formData, "note");

  try {
    let message = "Saved.";
    switch (intent) {
      case "shop_verify":
      case "shop_reject": {
        const decision = intent === "shop_verify" ? "verified" : "rejected";
        await withStore((store) => reviewShopVerification(store, admin, formString(formData, "shopId"), decision, notes));
        message = decision === "verified" ? "Camera shop verified and badge enabled." : "Camera shop verification rejected.";
        break;
      }
      case "photographer_verify":
      case "photographer_reject": {
        const decision = intent === "photographer_verify" ? "verified" : "rejected";
        await withStore((store) =>
          reviewPhotographerVerification(store, admin, formString(formData, "photographerId"), decision, notes),
        );
        message = decision === "verified" ? "Photographer verified." : "Photographer verification rejected.";
        break;
      }
      case "user_suspend":
      case "user_reactivate": {
        const status = intent === "user_suspend" ? "suspended" : "active";
        await withStore((store) => setUserStatus(store, admin, formString(formData, "userId"), status));
        message = status === "suspended" ? "Account suspended. Listings are now hidden." : "Account reactivated.";
        break;
      }
      case "dispute_complete":
      case "dispute_cancel": {
        const outcome = intent === "dispute_complete" ? "completed" : "cancelled";
        const orderId = formString(formData, "orderId");
        await withStore((store) => adminResolveDispute(store, admin, orderId, outcome, notes));
        revalidatePath(`/orders/${orderId}`);
        message = outcome === "completed" ? "Dispute resolved: order completed." : "Dispute resolved: order cancelled and stock restored.";
        break;
      }
      case "payment_refund": {
        if (notes.trim().length < 5) {
          return { ok: false, error: "Add a short note confirming how the refund was sent.", fieldErrors: { note: ["Add a refund note (at least 5 characters)."] } };
        }
        const paymentId = formString(formData, "paymentId");
        await withStore((store) => markPaymentRefunded(store, admin, paymentId, notes));
        message = "Payment marked as refunded after manual refund.";
        break;
      }
      case "report_status": {
        const statusRaw = formString(formData, "status");
        if (!REPORT_STATUSES.includes(statusRaw as ReportStatus)) return { ok: false, error: "Unknown report status." };
        await withStore((store) => updateReportStatus(store, admin, formString(formData, "reportId"), statusRaw as ReportStatus, notes));
        message = "Report updated.";
        break;
      }
      case "contact_status": {
        const status = formString(formData, "status") === "read" ? "read" : "new";
        await withStore((store) => setContactMessageStatus(store, admin, formString(formData, "messageId"), status));
        message = status === "read" ? "Message marked as read." : "Message marked as new.";
        break;
      }
      case "anchor_retry":
      case "anchor_check": {
        const kindRaw = formString(formData, "kind");
        if (kindRaw !== "receipt" && kindRaw !== "equipment" && kindRaw !== "ownership") {
          return { ok: false, error: "Unknown anchor kind." };
        }
        const targetId = formString(formData, "targetId");
        const outcome = await withStore((store) => retryAnchor(store, admin, kindRaw, targetId));
        message = outcome.message;
        if (!outcome.ok) return { ok: false, error: outcome.message };
        break;
      }
      case "product_remove":
      case "product_restore": {
        const productId = formString(formData, "productId");
        await withStore((store) => adminSetProductRemoved(store, admin, productId, intent === "product_remove"));
        message = intent === "product_remove" ? "Listing removed from the marketplace." : "Listing restored.";
        break;
      }
      default:
        return { ok: false, error: "Unknown administrator action." };
    }
    refreshAdminPaths();
    return { ok: true, message };
  } catch (error) {
    return failureState(error, "The administrator action failed. Please check the details and try again.");
  }
}
