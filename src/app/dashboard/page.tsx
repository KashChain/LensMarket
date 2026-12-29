import type { Metadata } from "next";
import Link from "next/link";
import { requireSessionUser } from "@/lib/auth";
import { getCkbNetwork } from "@/lib/backend";
import { listOrdersForUser } from "@/lib/services/orders";
import { listUserWallets } from "@/lib/services/wallet";
import { withStore } from "@/lib/store";
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS } from "@/lib/constants";
import { formatKes } from "@/lib/utils";
import { WalletPanel } from "@/components/wallet-panel";

export const metadata: Metadata = { title: "Buyer dashboard" };

export default async function DashboardPage() {
  const user = await requireSessionUser("/dashboard");
  const [{ buying }, wallets] = await Promise.all([
    withStore((store) => listOrdersForUser(store, user.id)),
    withStore((store) => listUserWallets(store, user.id)),
  ]);
  const network = getCkbNetwork();

  return (
    <div className="container-page py-8 sm:py-12">
      <p className="eyebrow mb-2 text-brand-strong">Your account</p>
      <h1 className="font-display text-3xl font-extrabold text-ink">Buyer dashboard</h1>
      <div className="mt-6 grid gap-5 sm:grid-cols-3">
        <div className="card p-5"><p className="text-xs text-ink/50">Orders</p><p className="mt-1 font-display text-3xl font-bold">{buying.length}</p></div>
        <div className="card p-5"><p className="text-xs text-ink/50">Completed</p><p className="mt-1 font-display text-3xl font-bold">{buying.filter((o) => o.status === "completed").length}</p></div>
        <div className="card p-5"><p className="text-xs text-ink/50">In progress</p><p className="mt-1 font-display text-3xl font-bold">{buying.filter((o) => !["completed", "cancelled"].includes(o.status)).length}</p></div>
      </div>
      <div className="mt-8">
        <WalletPanel wallets={wallets} network={network} />
      </div>
      <section className="mt-8">
        <div className="mb-4 flex items-center justify-between"><h2 className="font-display text-xl font-bold text-ink">Recent orders</h2><Link href="/marketplace" className="text-sm font-semibold text-brand-strong">Continue shopping</Link></div>
        {buying.length === 0 ? (
          <div className="card p-8 text-center text-sm text-ink/55">You have not placed an order yet.</div>
        ) : (
          <div className="space-y-3">
            {buying.map((order) => (
              <Link key={order.id} href={`/orders/${order.id}`} className="card flex flex-col gap-3 p-4 transition-colors hover:border-ink/30 sm:flex-row sm:items-center">
                <div className="flex-1"><p className="font-mono text-xs text-ink/50">{order.order_number}</p><p className="mt-1 text-sm font-bold text-ink">{order.items[0]?.title_snapshot ?? "LensMarket order"}</p></div>
                <p className="text-sm font-bold text-ink">{formatKes(order.total_kes)}</p>
                <span className="rounded-full border border-line px-2.5 py-1 text-[11px] font-semibold text-ink/70">{ORDER_STATUS_LABELS[order.status]}</span>
                <span className="text-xs text-ink/50">{PAYMENT_STATUS_LABELS[order.payment_status]}</span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
