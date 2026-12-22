import type { Metadata } from "next";
import { requireSessionUser } from "@/lib/auth";
import { getOrderForViewer } from "@/lib/services/orders";
import { withStore } from "@/lib/store";
import { notFound } from "next/navigation";
import { formatKes } from "@/lib/utils";
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS } from "@/lib/constants";

export const metadata: Metadata = { title: "Order details" };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireSessionUser(`/orders/${id}`);
  const order = await withStore((store) => getOrderForViewer(store, id, user));
  if (!order) notFound();

  return (
    <div className="container-page py-8 sm:py-12">
      <p className="eyebrow mb-2 text-brand-strong">Order details</p>
      <h1 className="font-display text-3xl font-extrabold text-ink">{order.order_number}</h1>
      <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_340px]">
        <section className="card p-5 sm:p-6">
          <h2 className="font-display text-xl font-bold text-ink">Items</h2>
          <div className="mt-4 space-y-3">
            {order.items.map((item) => (
              <div key={item.id} className="flex items-center justify-between border-b border-line pb-3 last:border-0">
                <div><p className="text-sm font-bold text-ink">{item.title_snapshot}</p><p className="mt-1 text-xs text-ink/50">Qty {item.quantity}</p></div>
                <p className="text-sm font-bold text-ink">{formatKes(item.line_total_kes)}</p>
              </div>
            ))}
          </div>
        </section>
        <aside className="card h-fit p-5">
          <p className="text-xs text-ink/50">Status</p><p className="mt-1 text-sm font-bold text-ink">{ORDER_STATUS_LABELS[order.status]}</p>
          <p className="mt-4 text-xs text-ink/50">Payment</p><p className="mt-1 text-sm font-bold text-ink">{PAYMENT_STATUS_LABELS[order.payment_status]}</p>
          <p className="mt-4 text-xs text-ink/50">Total</p><p className="mt-1 font-display text-2xl font-extrabold text-ink">{formatKes(order.total_kes)}</p>
          {order.receipt ? (
            <a href={`/verify?code=${encodeURIComponent(order.receipt.verification_code)}`} className="mt-5 flex h-10 items-center justify-center rounded-xl border border-line text-xs font-bold text-ink hover:border-ink/30">Verify receipt</a>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
