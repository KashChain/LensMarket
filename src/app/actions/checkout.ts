"use server";

import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { enforceRateLimit, rateLimitMessage } from "@/lib/rate-limit";
import { placeOrder } from "@/lib/services/orders";
import type { ActionState } from "@/lib/types";
import { failureState, formString, parseWithSchema } from "@/lib/action-utils";
import { checkoutSchema } from "@/lib/validation";
import type { DeliveryMethod, PaymentMethod } from "@/lib/types";

export async function placeOrderAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const user = await getSessionUser();
  if (!user) {
    return { ok: false, error: "Please sign in to place an order.", redirectTo: "/login?next=/checkout" };
  }
  if (user.role === "admin") {
    return { ok: false, error: "Administrator accounts cannot place orders. Use a buyer account for testing." };
  }
  const limit = await enforceRateLimit("place-order", 15, 10 * 60 * 1000, user.id);
  if (!limit.allowed) return { ok: false, error: rateLimitMessage(limit) };

  let items: unknown;
  try {
    items = JSON.parse(formString(formData, "items") || "[]");
  } catch {
    return { ok: false, error: "Your cart could not be read. Please clear it and add items again." };
  }

  const raw = {
    items,
    delivery_method: formString(formData, "delivery_method"),
    delivery_address: formString(formData, "delivery_address"),
    buyer_phone: formString(formData, "buyer_phone"),
    buyer_note: formString(formData, "buyer_note"),
    payment_method: formString(formData, "payment_method"),
  };
  const parsed = parseWithSchema(checkoutSchema, raw);
  if (!parsed.ok) return parsed.state;

  try {
    const order = await placeOrder(user, {
      items: parsed.data.items,
      delivery_method: parsed.data.delivery_method as DeliveryMethod,
      delivery_address: parsed.data.delivery_address || undefined,
      buyer_phone: parsed.data.buyer_phone,
      buyer_note: parsed.data.buyer_note || undefined,
      payment_method: parsed.data.payment_method as PaymentMethod,
    });
    revalidatePath("/orders");
    revalidatePath("/marketplace");
    return {
      ok: true,
      message: "Order created. Complete payment to confirm it.",
      redirectTo: `/orders/${order.orderId}?new=1`,
    };
  } catch (error) {
    return failureState(error, "We could not create your order right now. Please review your cart and try again.");
  }
}
