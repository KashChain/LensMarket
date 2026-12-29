import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Fingerprint, History, MapPin, PackageCheck, ShieldCheck } from "lucide-react";
import { getCkbNetwork } from "@/lib/backend";
import {
  CONDITION_DESCRIPTIONS,
  CONDITION_LABELS,
} from "@/lib/constants";
import { getProductDetail, getRelatedProducts } from "@/lib/services/catalog";
import { incrementProductViews } from "@/lib/services/catalog";
import { withStore } from "@/lib/store";
import { formatDate, formatKes, shortHash } from "@/lib/utils";
import { ProductGallery } from "@/components/product-gallery";
import { ProductPurchase } from "@/components/product-purchase";
import { ProductCard } from "@/components/product-card";
import { AnchorStatusPill, AnchorTxLink } from "@/components/trust";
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
  const network = getCkbNetwork();
  const equipment = product.equipment_record;
  const ownershipEvents = product.ownership_events;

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
        <div className="space-y-6">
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
                <p className="mt-1 break-all font-mono text-xs text-ink">{equipment?.equipment_id ?? "Pending equipment ID"}</p>
                {equipment ? (
                  <Link
                    href={`/equipment/${encodeURIComponent(equipment.equipment_id)}`}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-strong hover:underline"
                  >
                    View on-chain passport <ArrowRight width={12} height={12} />
                  </Link>
                ) : null}
              </div>
            </div>
          </section>

          {equipment ? (
            <section className="card p-5 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Fingerprint width={18} height={18} className="text-brand-strong" />
                  <h2 className="font-display text-xl font-bold text-ink">CKB equipment identity</h2>
                </div>
                <AnchorStatusPill status={equipment.anchor_status} />
              </div>
              <p className="mt-2 text-xs leading-relaxed text-ink/60">
                This camera is registered with a persistent on-chain identity. Its equipment hash and every ownership
                transfer are anchored on CKB, so anyone can verify its authenticity and history.
              </p>
              <dl className="mt-4 grid gap-3 rounded-xl border border-line bg-paper-warm/40 p-4 sm:grid-cols-2">
                <div>
                  <dt className="text-[11px] font-semibold text-ink/45">Equipment ID</dt>
                  <dd className="mt-0.5 break-all font-mono text-xs font-bold text-ink">{equipment.equipment_id}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold text-ink/45">Registered</dt>
                  <dd className="mt-0.5 text-xs font-semibold text-ink">{formatDate(equipment.created_at)}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-[11px] font-semibold text-ink/45">Record hash (SHA-256)</dt>
                  <dd className="mt-0.5 break-all font-mono text-[11px] text-ink/75" title={equipment.record_hash}>
                    {equipment.record_hash}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-[11px] font-semibold text-ink/45">CKB anchor transaction</dt>
                  <dd className="mt-1 flex flex-wrap items-center gap-2">
                    <AnchorStatusPill status={equipment.anchor_status} />
                    <AnchorTxLink status={equipment.anchor_status} txHash={equipment.anchor_tx_hash} network={network} />
                  </dd>
                </div>
              </dl>

              <div className="mt-5">
                <div className="flex items-center gap-2">
                  <History width={16} height={16} className="text-brand-strong" />
                  <h3 className="text-sm font-bold text-ink">Ownership history on CKB</h3>
                </div>
                {ownershipEvents.length === 0 ? (
                  <p className="mt-2 text-xs text-ink/55">No ownership events recorded yet.</p>
                ) : (
                  <ol className="mt-3 space-y-2">
                    {ownershipEvents.map((event, index) => (
                      <li
                        key={event.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-white px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-ink">
                            <span className="mr-1.5 inline-grid h-5 w-5 place-items-center rounded-full bg-ink text-[10px] font-bold text-brand">
                              {index + 1}
                            </span>
                            {event.event_type === "listed" ? "Registered & listed" : "Ownership transferred"}
                          </p>
                          <p className="mt-1 truncate font-mono text-[10px] text-ink/45" title={event.event_hash}>
                            {shortHash(event.event_hash, 22)} · {formatDate(event.created_at)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <AnchorStatusPill status={event.anchor_status} />
                          <AnchorTxLink status={event.anchor_status} txHash={event.anchor_tx_hash} network={network} />
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </div>

              <div className="mt-5 flex flex-wrap gap-2">
                <Link
                  href={`/equipment/${encodeURIComponent(equipment.equipment_id)}`}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-ink px-4 text-xs font-bold text-white hover:bg-ink-soft"
                >
                  Open equipment passport <ArrowRight width={14} height={14} />
                </Link>
                <Link
                  href={`/verify?type=equipment&code=${encodeURIComponent(equipment.equipment_id)}`}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-line px-4 text-xs font-bold text-ink hover:border-ink/30"
                >
                  <ShieldCheck width={14} height={14} /> Verify authenticity
                </Link>
              </div>
            </section>
          ) : null}
        </div>
        <aside className="card h-fit p-5">
          <div className="flex items-center gap-2 text-sm font-bold text-ink"><ShieldCheck width={17} height={17} className="text-success" /> Buyer protection</div>
          <ul className="mt-3 space-y-3 text-xs leading-relaxed text-ink/60">
            <li className="flex gap-2"><PackageCheck width={15} height={15} className="shrink-0" />Confirm the item before marking receipt.</li>
            <li className="flex gap-2"><ShieldCheck width={15} height={15} className="shrink-0" />Completed payments generate a verifiable LensMarket receipt anchored on CKB.</li>
            <li className="flex gap-2"><Fingerprint width={15} height={15} className="shrink-0" />Ownership transfers are recorded on CKB under this equipment&apos;s passport.</li>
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
