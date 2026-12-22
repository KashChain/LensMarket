import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin, PackageCheck, ShieldCheck } from "lucide-react";
import {
  CONDITION_DESCRIPTIONS,
  CONDITION_LABELS,
} from "@/lib/constants";
import { getProductDetail, getRelatedProducts } from "@/lib/services/catalog";
import { incrementProductViews } from "@/lib/services/catalog";
import { withStore } from "@/lib/store";
import { formatKes } from "@/lib/utils";
import { ProductGallery } from "@/components/product-gallery";
import { ProductPurchase } from "@/components/product-purchase";
import { ProductCard } from "@/components/product-card";
import { Pill, StarRating, VerifiedBadge } from "@/components/ui";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = await withStore((store) => getProductDetail(store, slug));
  return product ? { title: product.title, description: product.description.slice(0, 160) } : { title: "Listing not found" };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const data = await withStore(async (store) => {
    const product = await getProductDetail(store, slug);
    if (!product) return null;
    const related = await getRelatedProducts(store, product, 4);
    return { product, related };
  });
  if (!data) notFound();
  const { product, related } = data;
  await incrementProductViews(product.id);

  return (
    <div className="container-page py-8 sm:py-10">
      <nav className="mb-5 flex flex-wrap items-center gap-1.5 text-xs text-ink/50" aria-label="Breadcrumb">
        <Link href="/" className="hover:text-ink">Home</Link><span>/</span>
        <Link href="/marketplace" className="hover:text-ink">Marketplace</Link><span>/</span>
        <Link href={`/marketplace?category=${product.category.slug}`} className="hover:text-ink">{product.category.name}</Link>
        <span>/</span><span className="max-w-[260px] truncate text-ink/80">{product.title}</span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(360px,.85fr)]">
        <ProductGallery images={product.images} title={product.title} />

        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone={product.condition === "brand_new" ? "brand" : "neutral"}>{CONDITION_LABELS[product.condition]}</Pill>
            {product.stock <= 0 ? <Pill tone="danger">Out of stock</Pill> : <Pill tone="success">In stock</Pill>}
          </div>
          <p className="eyebrow mt-4 text-ink/45">{product.category.name} · {product.brand} · {product.model}</p>
          <h1 className="mt-2 font-display text-3xl font-extrabold leading-tight tracking-tight text-ink sm:text-4xl">{product.title}</h1>
          <p className="mt-3 font-display text-3xl font-extrabold text-ink">{formatKes(product.price_kes)}</p>
          <div className="mt-3 flex items-center gap-2 text-sm text-ink/55">
            <MapPin width={15} height={15} /><span>{product.location}</span>
          </div>

          <div className="mt-6 border-t border-line pt-6">
            <ProductPurchase
              seller={{ id: product.seller.id, name: product.seller.display_name }}
              product={{
                productId: product.id,
                slug: product.slug,
                title: product.title,
                price_kes: product.price_kes,
                image: product.images[0]?.url ?? null,
                condition: product.condition,
                stock: product.stock,
                location: product.location,
              }}
            />
          </div>

          <div className="mt-6 rounded-2xl border border-line bg-paper-warm/40 p-4">
            <div className="flex items-center gap-3">
              <div className="relative h-12 w-12 overflow-hidden rounded-full bg-white">
                {product.seller_profile.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={product.seller_profile.avatar_url} alt="" className="h-full w-full object-cover" />
                ) : (
                  <div className="grid h-full place-items-center font-display text-sm font-bold text-ink">
                    {product.seller_profile.display_name.slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <Link href={product.seller_profile.business_slug ? `/sellers/${product.seller_profile.business_slug}` : "#"} className="block truncate text-sm font-bold text-ink hover:text-brand-strong">
                  {product.seller_profile.display_name}
                </Link>
                <div className="mt-1 flex items-center gap-2">
                  <VerifiedBadge verified={product.seller_profile.is_verified} label={product.seller_profile.is_verified ? "Verified seller" : "Seller"} />
                  <StarRating rating={product.seller_profile.reputation.rating_avg} showValue />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-10 grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="card p-5 sm:p-7">
          <h2 className="font-display text-xl font-bold text-ink">About this item</h2>
          <p className="mt-3 whitespace-pre-line text-sm leading-7 text-ink/70">{product.description}</p>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-paper-warm/60 p-4">
              <p className="text-xs font-semibold text-ink/50">Condition</p>
              <p className="mt-1 text-sm font-bold text-ink">{CONDITION_LABELS[product.condition]}</p>
              <p className="mt-1 text-xs leading-relaxed text-ink/55">{CONDITION_DESCRIPTIONS[product.condition]}</p>
            </div>
            <div className="rounded-xl bg-paper-warm/60 p-4">
              <p className="text-xs font-semibold text-ink/50">Equipment record</p>
              <p className="mt-1 break-all font-mono text-xs text-ink">{product.equipment_record?.equipment_id ?? "Pending equipment ID"}</p>
            </div>
          </div>
        </section>
        <aside className="card h-fit p-5">
          <div className="flex items-center gap-2 text-sm font-bold text-ink"><ShieldCheck width={17} height={17} className="text-success" /> Buyer protection</div>
          <ul className="mt-3 space-y-3 text-xs leading-relaxed text-ink/60">
            <li className="flex gap-2"><PackageCheck width={15} height={15} className="shrink-0" />Confirm the item before marking receipt.</li>
            <li className="flex gap-2"><ShieldCheck width={15} height={15} className="shrink-0" />Completed payments generate a verifiable LensMarket receipt.</li>
          </ul>
        </aside>
      </div>

      {related.length > 0 ? (
        <section className="py-12">
          <h2 className="mb-5 font-display text-2xl font-extrabold text-ink">Similar equipment</h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((item) => <ProductCard key={item.id} product={item} />)}
          </div>
        </section>
      ) : null}
    </div>
  );
}
