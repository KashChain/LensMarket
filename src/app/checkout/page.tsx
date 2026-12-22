import type { Metadata } from "next";
import Link from "next/link";
import { requireSessionUser } from "@/lib/auth";
import { CheckoutForm } from "@/components/checkout-form";

export const metadata: Metadata = { title: "Checkout" };

export default async function CheckoutPage() {
  const user = await requireSessionUser("/checkout");
  if (user.role === "admin") {
    return (
      <div className="container-page py-16">
        <div className="card mx-auto max-w-lg p-8 text-center">
          <h1 className="font-display text-2xl font-bold text-ink">Administrator accounts cannot checkout</h1>
          <Link href="/marketplace" className="mt-5 inline-flex rounded-xl bg-ink px-4 py-2.5 text-sm font-bold text-white">Browse marketplace</Link>
        </div>
      </div>
    );
  }
  return (
    <div className="container-page py-8 sm:py-12">
      <p className="eyebrow mb-2 text-brand-strong">Secure checkout</p>
      <h1 className="mb-6 font-display text-3xl font-extrabold text-ink">Complete your order</h1>
      <CheckoutForm phone={user.phone ?? ""} />
    </div>
  );
}
