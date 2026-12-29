import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Camera,
  CheckCircle2,
  Coins,
  MapPin,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  Wallet,
} from "lucide-react";
import { getHomepageHighlights } from "@/lib/services/catalog";
import { withStore } from "@/lib/store";
import { CategoryIcon } from "@/components/category-icon";
import { ProductCard } from "@/components/product-card";
import { Avatar, SectionHeading, StarRating, VerifiedBadge } from "@/components/ui";

export default async function HomePage() {
  const data = await withStore((store) => getHomepageHighlights(store));

  return (
    <>
      {/* Hero */}
      <section className="bg-grid-dark relative overflow-hidden bg-ink text-white">
        <div className="absolute inset-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/products/hero-night-street.jpg"
            alt=""
            className="h-full w-full object-cover opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-ink via-ink/90 to-ink/40" />
        </div>
        <div className="container-page relative py-16 sm:py-24 lg:py-28">
          <div className="max-w-2xl">
            <p className="eyebrow mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-brand">
              <Sparkles width={13} height={13} /> Kenya&apos;s photography gear marketplace
            </p>
            <h1 className="font-display text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
              Gear that earns its keep.<br />
              <span className="text-brand">From sellers you can verify.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-white/70 sm:text-lg">
              Buy and sell cameras, lenses, lighting, audio and drones across Kenya. Pay with M-Pesa or CKB, deal with
              verified camera shops and photographers, and get a tamper-evident receipt you can check anytime.
            </p>

            <form action="/marketplace" method="get" className="mt-8 flex max-w-xl flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search width={18} height={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink/40" />
                <input
                  type="search"
                  name="q"
                  placeholder="Try “Canon lens”, “Sony A7”, “Godox flash”…"
                  aria-label="Search the marketplace"
                  className="field h-12 w-full rounded-xl pl-11 text-base"
                />
              </div>
              <button
                type="submit"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand px-6 text-sm font-bold text-ink transition-colors hover:bg-brand-strong"
              >
                Search gear <ArrowRight width={16} height={16} />
              </button>
            </form>

            <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-xs font-medium text-white/60">
              <span className="inline-flex items-center gap-1.5"><BadgeCheck width={14} height={14} className="text-brand" /> Verified camera shops</span>
              <span className="inline-flex items-center gap-1.5"><Smartphone width={14} height={14} className="text-brand" /> M-Pesa STK Push</span>
              <span className="inline-flex items-center gap-1.5"><ShieldCheck width={14} height={14} className="text-brand" /> CKB-anchored receipts</span>
            </div>
          </div>

          <dl className="mt-12 grid max-w-3xl grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              { label: "Live listings", value: data.stats.activeListings },
              { label: "Verified shops", value: data.stats.verifiedShops },
              { label: "Categories", value: data.stats.categories },
              { label: "Orders completed", value: data.stats.completedOrders },
            ].map((stat) => (
              <div key={stat.label} className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-4 backdrop-blur-sm">
                <dt className="text-[11px] font-medium uppercase tracking-wider text-white/50">{stat.label}</dt>
                <dd className="mt-1 font-display text-2xl font-extrabold text-white">{stat.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Categories */}
      <section className="container-page py-14 sm:py-20">
        <SectionHeading
          eyebrow="Shop by category"
          title="Everything in the camera bag"
          description="Ten categories covering camera bodies, glass, lighting, support, audio, drones, power, storage and bags."
          action={
            <Link href="/marketplace" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink hover:text-brand-strong">
              Browse all listings <ArrowRight width={15} height={15} />
            </Link>
          }
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {data.categories.map((category) => (
            <Link
              key={category.id}
              href={`/marketplace?category=${category.slug}`}
              className="group card flex flex-col gap-3 p-4 transition-all hover:-translate-y-0.5 hover:border-ink/25 hover:shadow-[0_10px_28px_-18px_rgba(17,19,18,0.45)]"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-paper-warm text-ink transition-colors group-hover:bg-ink group-hover:text-brand">
                <CategoryIcon icon={category.icon} />
              </span>
              <span>
                <span className="block text-sm font-bold leading-snug text-ink">{category.name}</span>
                <span className="mt-0.5 block text-xs text-ink/50">
                  {category.count} {category.count === 1 ? "listing" : "listings"}
                </span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Featured products */}
      <section className="border-y border-line bg-paper-warm/50 py-14 sm:py-20">
        <div className="container-page">
          <SectionHeading
            eyebrow="Fresh on LensMarket"
            title="Recently listed gear"
            description="New arrivals from verified shops and individual photographers across Kenya."
            action={
              <Link href="/marketplace?sort=newest" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink hover:text-brand-strong">
                See the marketplace <ArrowRight width={15} height={15} />
              </Link>
            }
          />
          {data.featured.length > 0 ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {data.featured.map((product, index) => (
                <ProductCard key={product.id} product={product} priority={index < 4} />
              ))}
            </div>
          ) : (
            <div className="card p-10 text-center text-sm text-ink/60">No live listings yet — check back soon.</div>
          )}
        </div>
      </section>

      {/* How it works */}
      <section className="container-page py-14 sm:py-20">
        <SectionHeading
          eyebrow="How it works"
          title="From browsing to receipt in four steps"
          description="Built for how photography gear actually changes hands in Kenya — with clear protection for both sides."
        />
        <ol className="grid gap-5 md:grid-cols-4">
          {[
            {
              icon: Search,
              title: "Find the right gear",
              body: "Filter by category, brand, condition, price and town. Every listing shows the exact condition and seller verification status.",
            },
            {
              icon: Smartphone,
              title: "Pay securely",
              body: "Check out with M-Pesa STK Push or CKB. Payments are confirmed server-side — M-Pesa through STK Query, CKB on-chain against a committed transaction.",
            },
            {
              icon: Store,
              title: "Track the handover",
              body: "Sellers confirm processing, pickup or shipping. Buyers confirm receipt before an order completes — or raise a dispute for admin review.",
            },
            {
              icon: ShieldCheck,
              title: "Keep a verifiable receipt",
              body: "Every paid order gets a receipt whose hash is anchored (live or simulated in dev). Verify it anytime on the receipt page.",
            },
          ].map((step, index) => (
            <li key={step.title} className="card p-5">
              <div className="mb-4 flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-ink text-brand">
                  <step.icon width={19} height={19} />
                </span>
                <span className="font-mono text-xs font-semibold text-ink/35">0{index + 1}</span>
              </div>
              <h3 className="text-base font-bold text-ink">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink/60">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Verified shops */}
      {data.shops.length > 0 ? (
        <section className="border-y border-line bg-paper-warm/50 py-14 sm:py-20">
          <div className="container-page">
            <SectionHeading
              eyebrow="Trusted sellers"
              title="Verified camera shops"
              description="Shops are checked by LensMarket administrators before they receive a verified badge and can publish listings."
              action={
                <Link href="/register?role=shop" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink hover:text-brand-strong">
                  Register your shop <ArrowRight width={15} height={15} />
                </Link>
              }
            />
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {data.shops.slice(0, 4).map((shop) => (
                <Link
                  key={shop.id}
                  href={`/sellers/${shop.business_slug}`}
                  className="group card flex flex-col p-5 transition-all hover:-translate-y-0.5 hover:border-ink/25"
                >
                  <div className="flex items-start justify-between gap-3">
                    <Avatar name={shop.display_name} src={shop.avatar_url} size={48} />
                    <VerifiedBadge verified={shop.is_verified} label="Verified shop" />
                  </div>
                  <h3 className="mt-4 font-display text-lg font-bold text-ink group-hover:text-brand-strong">{shop.display_name}</h3>
                  <p className="mt-1 flex items-center gap-1 text-xs text-ink/55">
                    <MapPin width={12} height={12} /> {shop.location ?? "Kenya"}
                  </p>
                  <p className="mt-3 line-clamp-2 flex-1 text-sm leading-relaxed text-ink/60">{shop.bio}</p>
                  <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-xs">
                    <StarRating rating={shop.reputation.rating_avg} showValue />
                    <span className="text-ink/50">{shop.reputation.completed_orders} completed orders</span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* CKB trust layer */}
      <section id="trust" className="bg-ink py-14 text-white sm:py-20">
        <div className="container-page grid gap-10 lg:grid-cols-[1.1fr_1fr] lg:items-center">
          <div>
            <p className="eyebrow mb-3 text-brand">The CKB trust layer</p>
            <h2 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
              Receipts and equipment history that can&apos;t be quietly edited.
            </h2>
            <p className="mt-4 max-w-xl leading-relaxed text-white/65">
              LensMarket records equipment records, ownership events and payment receipts as hashed documents. In live
              mode each hash is written to a CKB transaction; in development, anchors are clearly marked as simulated.
              No private keys or seed phrases are ever requested or stored by LensMarket.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/verify" className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-ink hover:bg-brand-strong">
                <ShieldCheck width={16} height={16} /> Verify a receipt
              </Link>
              <Link href="/about#trust" className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/5">
                How verification works
              </Link>
            </div>
          </div>
          <ul className="space-y-3">
            {[
              {
                icon: Coins,
                title: "Payment truth lives on the server",
                body: "M-Pesa callbacks are reconciled with STK Query. CKB payments are accepted only when a committed transaction pays the seller's exact address at least the expected amount.",
              },
              {
                icon: Wallet,
                title: "Wallet identity, not custody",
                body: "Sellers can link a CKB wallet by signing a one-time challenge. We store the public address and signature proof so CKB checkout knows where to send funds.",
              },
              {
                icon: BadgeCheck,
                title: "Verified-buyer reviews only",
                body: "Reviews unlock after a completed order and are tied to that order, so ratings reflect real transactions.",
              },
            ].map((item) => (
              <li key={item.title} className="flex gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-brand">
                  <item.icon width={19} height={19} />
                </span>
                <div>
                  <h3 className="font-display text-base font-bold text-white">{item.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-white/60">{item.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Reviews */}
      {data.reviews.length > 0 ? (
        <section className="container-page py-14 sm:py-20">
          <SectionHeading
            eyebrow="From verified buyers"
            title="What buyers say after the handover"
            description="Only buyers with a completed order can review a seller."
          />
          <div className="grid gap-5 md:grid-cols-3">
            {data.reviews.map((review) => (
              <figure key={review.id} className="card flex flex-col p-5">
                <StarRating rating={review.rating} size={16} />
                {review.title ? <figcaption className="mt-3 font-display text-base font-bold text-ink">{review.title}</figcaption> : null}
                <blockquote className="mt-2 flex-1 text-sm leading-relaxed text-ink/65">“{review.comment}”</blockquote>
                <div className="mt-4 flex items-center gap-2 border-t border-line pt-3">
                  <Avatar name={review.buyer.display_name} src={review.buyer.avatar_url} size={32} />
                  <div className="text-xs">
                    <p className="font-semibold text-ink">{review.buyer.display_name}</p>
                    <p className="flex items-center gap-1 text-ink/50">
                      <CheckCircle2 width={11} height={11} className="text-emerald-600" /> Verified purchase
                      {review.product_title ? ` · ${review.product_title}` : ""}
                    </p>
                  </div>
                </div>
              </figure>
            ))}
          </div>
        </section>
      ) : null}

      {/* CTA */}
      <section className="container-page pb-16 sm:pb-24">
        <div className="overflow-hidden rounded-3xl bg-ink text-white">
          <div className="grid items-center gap-8 p-8 sm:p-12 lg:grid-cols-[1.3fr_1fr]">
            <div>
              <p className="eyebrow mb-3 text-brand">Sell on LensMarket</p>
              <h2 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
                Got gear sitting in the dry box?
              </h2>
              <p className="mt-3 max-w-xl leading-relaxed text-white/65">
                List it in minutes as an individual photographer, or register your camera shop to earn a verified badge.
                Your first listing creates a permanent equipment record with a unique equipment ID.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href="/register?role=photographer" className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-ink hover:bg-brand-strong">
                  <Camera width={16} height={16} /> Sell as a photographer
                </Link>
                <Link href="/register?role=shop" className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/5">
                  <Store width={16} height={16} /> Register a camera shop
                </Link>
              </div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-5 text-sm">
              <p className="font-display text-lg font-bold">Why sellers choose LensMarket</p>
              <ul className="mt-3 space-y-2.5 text-white/70">
                {[
                  "Free to list — no listing fees in this MVP",
                  "M-Pesa and CKB checkout records kept in one place",
                  "Shop verification badge for approved businesses",
                  "Dispute resolution handled by LensMarket admins",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <CheckCircle2 width={15} height={15} className="mt-0.5 shrink-0 text-brand" /> {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
