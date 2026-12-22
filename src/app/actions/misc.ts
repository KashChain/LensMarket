"use server";

import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { enforceRateLimit, rateLimitMessage } from "@/lib/rate-limit";
import {
  markAllNotificationsRead,
  markNotificationRead,
  submitContactMessage,
} from "@/lib/services/misc";
import { withStore } from "@/lib/store";
import type { ActionState } from "@/lib/types";
import { failureState, formString, parseWithSchema } from "@/lib/action-utils";
import { contactSchema } from "@/lib/validation";

export async function contactAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const limit = await enforceRateLimit("contact", 5, 30 * 60 * 1000);
  if (!limit.allowed) return { ok: false, error: rateLimitMessage(limit) };

  const parsed = parseWithSchema(contactSchema, {
    name: formString(formData, "name"),
    email: formString(formData, "email"),
    subject: formString(formData, "subject"),
    message: formString(formData, "message"),
  });
  if (!parsed.ok) return parsed.state;

  try {
    await withStore((store) => submitContactMessage(store, parsed.data));
    return {
      ok: true,
      message: "Thanks for getting in touch. Your message has been delivered to the LensMarket team and we will reply by email.",
    };
  } catch (error) {
    return failureState(error, "We could not send your message right now. Please try again shortly.");
  }
}

export async function markAllNotificationsReadAction(): Promise<ActionState> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Please sign in first." };
  try {
    await withStore((store) => markAllNotificationsRead(store, user.id));
    revalidatePath("/dashboard");
    revalidatePath("/notifications");
    return { ok: true, message: "All notifications marked as read." };
  } catch (error) {
    return failureState(error);
  }
}

export async function markNotificationReadAction(formData: FormData): Promise<void> {
  const user = await getSessionUser();
  if (!user) return;
  const id = formString(formData, "notificationId");
  if (!id) return;
  await withStore((store) => markNotificationRead(store, user.id, id));
  revalidatePath("/dashboard");
  revalidatePath("/notifications");
}
