"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Smartphone, Wallet } from "lucide-react";
import { placeOrderAction } from "@/app/actions/checkout";
import { useCart } from "./cart-context";
import { FormAlert, SubmitButton } from "./form-controls";
import { formatKes } from "@/lib/utils";

export function CheckoutForm({ phone }: { phone: string }) {
  const { seller, items, subtotal, clearCart, hydrated } = useCart();
  const [state, formAction, pending] = useActionState(placeOrderAction, null);
  const router = useRouter();

  useEffect(() => {
    if (state?.ok) {
      clearCart();
      if (state.redirectTo) {
        router.push(state.redirectTo);
        router.refresh();
      }
    }
  }, [clearCart, router, state]);

  const orderItems = hydrated
    ? items.map((item) => ({ product_id: item.productId, quantity: item.quantity }))
    : [];

  return (
    <form action={formAction} className="grid gap-6 lg:grid-cols-[1fr_360px]" noValidate>
      <input type="hidden" name="items" value={JSON.stringify(orderItems)} />
      <div className="space-y-6">
        <FormAlert state={state} />
        <section className="card p-5 sm:p-6">
          <h2 className="font-display text-xl font-bold text-ink">Delivery</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="rounded-xl border border-line p-4">
              <input type="radio" name="delivery_method" value="pickup" defaultChecked className="mr-2" />
              <span className="text-sm font-bold text-ink">Pickup / meet the seller</span>
            </label>
            <label className="rounded-xl border border-line p-4">
              <input type="radio" name="delivery_method" value="delivery" className="mr-2" />
              <span className="text-sm font-bold text-ink">Delivery</span>
            </label>
          </div>
          <div className="mt-4">
            <label htmlFor="delivery-address" className="label">Delivery address</label>
            <input id="delivery-address" name="delivery_address" className="field" placeholder="Road, building, area, town" />
          </div>
          <div className="mt-4">
            <label htmlFor="buyer-phone" className="label">M-Pesa phone number</label>
            <input id="buyer-phone" name="buyer_phone" type="tel" defaultValue={phone} className="field" required />
          </div>
          <div className="mt-4">
            <label htmlFor="buyer-note" className="label">Note for the seller</label>
            <textarea id="buyer-note" name="buyer_note" rows={3} className="field" placeholder="Preferred collection time or item questions" />
          </div>
        </section>

        <section className="card p-5 sm:p-6">
          <h2 className="font-display text-xl font-bold text-ink">Payment method</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="rounded-xl border border-line p-4">
              <input type="radio" name="payment_method" value="ckb" defaultChecked className="mr-2" />
              <span className="inline-flex items-center gap-2 text-sm font-bold text-ink"><Wallet width={17} /> CKB</span>
              <span className="mt-1 block text-xs text-ink/55">
                Native CKB payment verified on-chain. Your receipt and ownership transfer are anchored on CKB. Recommended.
              </span>
            </label>
            <label className="rounded-xl border border-line p-4">
              <input type="radio" name="payment_method" value="mpesa" className="mr-2" />
              <span className="inline-flex items-center gap-2 text-sm font-bold text-ink"><Smartphone width={17} /> M-Pesa</span>
              <span className="mt-1 block text-xs text-ink/55">Daraja STK Push in production; simulation in local mode. Your purchase is still anchored on CKB.</span>
            </label>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-ink/45">
            CKB orders require the seller to have a verified CKB wallet linked. If the seller has not linked one yet,
            choose M-Pesa where available.
          </p>
        </section>
      </div>

      <aside className="card h-fit p-5 sm:p-6">
        <h2 className="font-display text-xl font-bold text-ink">Order summary</h2>
        {!hydrated ? (
          <p className="mt-4 text-sm text-ink/55">Loading cart…</p>
        ) : items.length === 0 ? (
          <p className="mt-4 text-sm text-ink/55">Your cart is empty.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {items.map((item) => (
              <div key={item.productId} className="flex gap-3 border-b border-line pb-3 last:border-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {item.image ? <img src={item.image} alt="" className="h-14 w-14 rounded-lg object-cover" /> : <div className="h-14 w-14 rounded-lg bg-paper-warm" />}
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-xs font-bold text-ink">{item.title}</p>
                  <p className="mt-1 text-xs text-ink/50">Qty {item.quantity}</p>
                </div>
                <p className="text-xs font-bold text-ink">{formatKes(item.price_kes * item.quantity)}</p>
              </div>
            ))}
          </div>
        )}
        <div className="mt-4 flex items-center justify-between border-t border-line pt-4">
          <span className="text-sm font-semibold text-ink/60">Subtotal</span>
          <span className="font-display text-xl font-extrabold text-ink">{formatKes(subtotal)}</span>
        </div>
        {seller ? <p className="mt-3 text-xs text-ink/50">Buying from {seller.name}</p> : null}
        <SubmitButton pending={pending} disabled={!hydrated || items.length === 0} className="mt-5 w-full" pendingText="Creating order…">
          Place order
        </SubmitButton>
      </aside>
    </form>
  );
}
