"use client";

import Link from "next/link";
import { Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useCart } from "@/components/cart-context";
import { formatKes } from "@/lib/utils";

export default function CartPage() {
  const { items, subtotal, count, hydrated, updateQuantity, removeItem, clearCart } = useCart();

  return (
    <div className="container-page py-8 sm:py-12">
      <div className="mb-6 flex items-end justify-between">
        <div>
          <p className="eyebrow mb-2 text-brand-strong">Your selection</p>
          <h1 className="font-display text-3xl font-extrabold text-ink">Shopping cart</h1>
        </div>
        {items.length > 0 ? (
          <button type="button" onClick={clearCart} className="text-xs font-semibold text-ink/55 hover:text-danger">
            Clear cart
          </button>
        ) : null}
      </div>

      {!hydrated ? (
        <div className="card p-10 text-sm text-ink/55">Loading your cart…</div>
      ) : items.length === 0 ? (
        <div className="card flex flex-col items-center px-6 py-14 text-center">
          <ShoppingBag width={28} height={28} className="text-ink/30" />
          <h2 className="mt-4 font-display text-xl font-bold text-ink">Your cart is empty</h2>
          <p className="mt-1 text-sm text-ink/55">Browse verified photography equipment and add gear to get started.</p>
          <Link href="/marketplace" className="mt-5 rounded-xl bg-ink px-4 py-2.5 text-sm font-bold text-white">Explore marketplace</Link>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
          <div className="space-y-3">
            {items.map((item) => (
              <article key={item.productId} className="card flex gap-4 p-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {item.image ? <img src={item.image} alt="" className="h-24 w-24 rounded-xl object-cover" /> : <div className="h-24 w-24 rounded-xl bg-paper-warm" />}
                <div className="min-w-0 flex-1">
                  <Link href={`/marketplace/${item.slug}`} className="line-clamp-2 text-sm font-bold text-ink hover:text-brand-strong">{item.title}</Link>
                  <p className="mt-1 text-xs text-ink/50">{item.location}</p>
                  <p className="mt-2 font-display text-base font-extrabold text-ink">{formatKes(item.price_kes)}</p>
                  <div className="mt-3 flex items-center gap-2">
                    <div className="flex items-center rounded-lg border border-line">
                      <button type="button" onClick={() => updateQuantity(item.productId, item.quantity - 1)} className="flex h-8 w-8 items-center justify-center" aria-label="Decrease quantity"><Minus width={13} /></button>
                      <span className="w-8 text-center text-xs font-bold">{item.quantity}</span>
                      <button type="button" onClick={() => updateQuantity(item.productId, item.quantity + 1)} className="flex h-8 w-8 items-center justify-center" aria-label="Increase quantity"><Plus width={13} /></button>
                    </div>
                    <button type="button" onClick={() => removeItem(item.productId)} className="ml-auto inline-flex items-center gap-1 text-xs text-ink/50 hover:text-danger"><Trash2 width={13} /> Remove</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
          <aside className="card h-fit p-5">
            <h2 className="font-display text-xl font-bold text-ink">Summary</h2>
            <div className="mt-4 flex justify-between text-sm">
              <span className="text-ink/60">{count} {count === 1 ? "item" : "items"}</span>
              <span className="font-bold text-ink">{formatKes(subtotal)}</span>
            </div>
            <Link href="/checkout" className="mt-5 flex h-11 items-center justify-center rounded-xl bg-ink text-sm font-bold text-white hover:bg-ink-soft">Proceed to checkout</Link>
          </aside>
        </div>
      )}
    </div>
  );
}
