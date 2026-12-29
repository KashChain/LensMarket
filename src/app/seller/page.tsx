import type { Metadata } from "next";
import Link from "next/link";
import { requireRoleUser } from "@/lib/auth";
import { getCkbNetwork } from "@/lib/backend";
import { listOrdersForUser } from "@/lib/services/orders";
import { listSellerProducts } from "@/lib/services/seller";
import { listUserWallets } from "@/lib/services/wallet";
import { withStore } from "@/lib/store";
import { formatKes } from "@/lib/utils";
import { ORDER_STATUS_LABELS } from "@/lib/constants";
import { WalletPanel } from "@/components/wallet-panel";

export const metadata: Metadata = { title: "Seller studio" };

export default async function SellerPage() {
  const user = await requireRoleUser(["photographer", "camera_shop"], "/seller");
  const [products, orders, wallets] = await Promise.all([
    withStore((store) => listSellerProducts(store, user.id)),
    withStore((store) => listOrdersForUser(store, user.id)),
    withStore((store) => listUserWallets(store, user.id)),
  ]);
  const network = getCkbNetwork();

  const canSell = user.role === "photographer" || user.shop_verification_status === "verified";

  return (
    <div className="container-page py-8 sm:py-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow mb-2 text-brand-strong">{user.role === "camera_shop" ? "Camera shop studio" : "Seller studio"}</p>
          <h1 className="font-display text-3xl font-extrabold text-ink">{user.display_name}</h1>
        </div>
        {canSell ? (
          <Link href="/seller/new" className="inline-flex h-11 items-center justify-center rounded-xl bg-ink px-4 text-sm font-bold text-white">Add listing</Link>
        ) : (
          <span className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-800">Awaiting shop verification</span>
        )}
      </div>

      <div className="mt-6 grid gap-5 sm:grid-cols-3">
        <div className="card p-5"><p className="text-xs text-ink/50">Listings</p><p className="mt-1 font-display text-3xl font-bold">{products.length}</p></div>
        <div className="card p-5"><p className="text-xs text-ink/50">Active orders</p><p className="mt-1 font-display text-3xl font-bold">{orders.selling.filter((o) => !["completed", "cancelled"].includes(o.status)).length}</p></div>
        <div className="card p-5"><p className="text-xs text-ink/50">Completed sales</p><p className="mt-1 font-display text-3xl font-bold">{orders.selling.filter((o) => o.status === "completed").length}</p></div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_380px]">
        <section>
          <h2 className="mb-4 font-display text-xl font-bold text-ink">Listings</h2>
          {products.length === 0 ? (
            <div className="card p-8 text-center text-sm text-ink/55">{canSell ? "No listings yet." : "Listings become available after verification."}</div>
          ) : (
            <div className="space-y-3">
              {products.map((product) => (
                <Link key={product.id} href={`/seller/products/${product.id}/edit`} className="card flex items-center gap-4 p-4 hover:border-ink/30">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {product.images[0]?.url ? <img src={product.images[0].url} alt="" className="h-16 w-16 rounded-xl object-cover" /> : <div className="h-16 w-16 rounded-xl bg-paper-warm" />}
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-ink">{product.title}</p><p className="mt-1 text-xs text-ink/50">{product.category_name} · {product.availability_status.replaceAll("_", " ")}</p></div>
                  <p className="text-sm font-bold text-ink">{formatKes(product.price_kes)}</p>
                </Link>
              ))}
            </div>
          )}
        </section>
        <aside className="space-y-6">
          <WalletPanel wallets={wallets} network={network} />
          <div>
            <h2 className="mb-4 font-display text-xl font-bold text-ink">Incoming orders</h2>
            {orders.selling.length === 0 ? (
              <div className="card p-6 text-center text-sm text-ink/55">No incoming orders.</div>
            ) : (
              <div className="space-y-3">
                {orders.selling.slice(0, 8).map((order) => (
                  <Link key={order.id} href={`/orders/${order.id}`} className="card block p-4 hover:border-ink/30">
                    <p className="font-mono text-[11px] text-ink/50">{order.order_number}</p>
                    <p className="mt-1 text-sm font-bold text-ink">{order.items[0]?.title_snapshot ?? "LensMarket order"}</p>
                    <div className="mt-2 flex justify-between text-xs"><span className="text-ink/50">{ORDER_STATUS_LABELS[order.status]}</span><span className="font-bold text-ink">{formatKes(order.total_kes)}</span></div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
