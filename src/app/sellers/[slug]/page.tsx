import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getPublicSellerPage } from "@/lib/services/catalog";
import { withStore } from "@/lib/store";
import { ProductCard } from "@/components/product-card";
import { StarRating, VerifiedBadge } from "@/components/ui";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const viewer = await getSessionUser();
  const data = await withStore((store) => getPublicSellerPage(store, slug, viewer));
  return data ? { title: data.seller.display_name, description: data.seller.bio ?? undefined } : { title: "Seller not found" };
}

export default async function SellerProfilePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const viewer = await getSessionUser();
  const data = await withStore((store) => getPublicSellerPage(store, slug, viewer));
  if (!data) notFound();

  return (
    <div className="container-page py-8 sm:py-12">
      <div className="card flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-7">
        <div className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-ink font-display text-lg font-bold text-brand">
          {data.seller.display_name.slice(0, 2).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl font-extrabold text-ink">{data.seller.display_name}</h1>
            <VerifiedBadge verified={data.seller.is_verified} label={data.seller.is_verified ? "Verified shop" : "Seller"} />
          </div>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink/60">{data.seller.bio ?? "Photography seller on LensMarket."}</p>
          <div className="mt-3 flex items-center gap-3 text-xs text-ink/50">
            <span>{data.seller.location ?? "Kenya"}</span>
            <StarRating rating={data.reputation.rating_avg} showValue />
            <span>{data.reputation.completed_orders} completed sales</span>
          </div>
        </div>
      </div>

      <section className="mt-8">
        <h2 className="mb-5 font-display text-2xl font-extrabold text-ink">Current listings</h2>
        {data.products.length === 0 ? (
          <div className="card p-8 text-center text-sm text-ink/55">This seller has no active listings.</div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {data.products.map((product) => <ProductCard key={product.id} product={product} />)}
          </div>
        )}
      </section>
    </div>
  );
}
