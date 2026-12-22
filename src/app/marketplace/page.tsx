import type { Metadata } from "next";
import Link from "next/link";
import { Filter, Search, X } from "lucide-react";
import {
  KENYAN_LOCATIONS,
  PRODUCT_BRANDS,
  PRODUCT_CONDITION_VALUES,
  CONDITION_LABELS,
} from "@/lib/constants";
import {
  getCategoryCounts,
  listCategories,
  parseProductQuery,
  queryProducts,
} from "@/lib/services/catalog";
import { withStore } from "@/lib/store";
import { ProductCard } from "@/components/product-card";
import { EmptyState, Pagination } from "@/components/ui";

export const metadata: Metadata = {
  title: "Marketplace",
  description: "Browse new and pre-owned cameras, lenses, lighting, audio, drones and accessories across Kenya.",
};

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function MarketplacePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const resolved = await searchParams;
  const query = parseProductQuery(resolved);
  const { result, categories, counts } = await withStore(async (store) => {
    const [listing, cats, categoryCounts] = await Promise.all([
      queryProducts(store, query),
      listCategories(store),
      getCategoryCounts(store),
    ]);
    return { result: listing, categories: cats, counts: categoryCounts };
  });

  const selectedCategory = categories.find((category) => category.slug === query.category);
  const hasFilters = Boolean(
    query.q || query.category || query.brand || query.condition || query.location || query.minPrice !== undefined || query.maxPrice !== undefined,
  );

  const heading = query.q
    ? `Results for “${query.q}”`
    : selectedCategory
      ? selectedCategory.name
      : "All photography gear";

  return (
    <div className="container-page py-8 sm:py-10">
      <div className="mb-6 flex flex-col gap-2">
        <nav className="flex items-center gap-1.5 text-xs text-ink/50" aria-label="Breadcrumb">
          <Link href="/" className="hover:text-ink">Home</Link>
          <span>/</span>
          <Link href="/marketplace" className="hover:text-ink">Marketplace</Link>
          {selectedCategory ? (
            <>
              <span>/</span>
              <span className="text-ink/80">{selectedCategory.name}</span>
            </>
          ) : null}
        </nav>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-3xl font-extrabold tracking-tight text-ink">{heading}</h1>
            <p className="mt-1 text-sm text-ink/60">
              {result.total} {result.total === 1 ? "listing" : "listings"} found
              {selectedCategory?.description ? ` · ${selectedCategory.description}` : ""}
            </p>
          </div>
          <Link href="/marketplace" className="text-sm font-semibold text-ink underline decoration-brand decoration-2 underline-offset-4 hover:text-brand-strong">
            Reset search
          </Link>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        {/* Filters */}
        <aside>
          <details className="card group p-4 lg:open" open>
            <summary className="flex cursor-pointer list-none items-center justify-between font-display text-base font-bold text-ink lg:pointer-events-none">
              <span className="inline-flex items-center gap-2"><Filter width={16} height={16} /> Filters</span>
              <span className="text-xs font-medium text-ink/50 group-open:hidden lg:hidden">Show</span>
            </summary>
            <form action="/marketplace" method="get" className="mt-4 space-y-4">
              <div>
                <label htmlFor="filter-q" className="label">Keyword</label>
                <div className="relative">
                  <Search width={14} height={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" />
                  <input id="filter-q" name="q" defaultValue={query.q ?? ""} placeholder="Brand, model, keyword" className="field py-2 pl-8 text-sm" />
                </div>
              </div>

              <div>
                <label htmlFor="filter-category" className="label">Category</label>
                <select id="filter-category" name="category" defaultValue={query.category ?? ""} className="field py-2 text-sm">
                  <option value="">All categories</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.slug}>
                      {category.name} ({counts[category.id] ?? 0})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="filter-brand" className="label">Brand</label>
                  <select id="filter-brand" name="brand" defaultValue={query.brand ?? ""} className="field py-2 text-sm">
                    <option value="">All brands</option>
                    {PRODUCT_BRANDS.map((brand) => (
                      <option key={brand} value={brand}>{brand}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="filter-condition" className="label">Condition</label>
                  <select id="filter-condition" name="condition" defaultValue={query.condition ?? ""} className="field py-2 text-sm">
                    <option value="">Any</option>
                    {PRODUCT_CONDITION_VALUES.map((condition) => (
                      <option key={condition} value={condition}>{CONDITION_LABELS[condition]}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="filter-location" className="label">Location</label>
                <select id="filter-location" name="location" defaultValue={query.location ?? ""} className="field py-2 text-sm">
                  <option value="">All of Kenya</option>
                  {KENYAN_LOCATIONS.map((location) => (
                    <option key={location} value={location}>{location}</option>
                  ))}
                </select>
              </div>

              <div>
                <span className="label">Price range (KES)</span>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    name="min_price"
                    min={0}
                    step={100}
                    inputMode="numeric"
                    placeholder="Min"
                    aria-label="Minimum price in KES"
                    defaultValue={query.minPrice ?? ""}
                    className="field py-2 text-sm"
                  />
                  <input
                    type="number"
                    name="max_price"
                    min={0}
                    step={100}
                    inputMode="numeric"
                    placeholder="Max"
                    aria-label="Maximum price in KES"
                    defaultValue={query.maxPrice ?? ""}
                    className="field py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="filter-sort" className="label">Sort by</label>
                <select id="filter-sort" name="sort" defaultValue={query.sort ?? "newest"} className="field py-2 text-sm">
                  <option value="newest">Newest first</option>
                  <option value="price_asc">Price: low to high</option>
                  <option value="price_desc">Price: high to low</option>
                </select>
              </div>

              <div className="flex gap-2 pt-1">
                <button type="submit" className="flex-1 rounded-xl bg-ink px-4 py-2.5 text-sm font-semibold text-white hover:bg-ink-soft">
                  Apply filters
                </button>
                {hasFilters ? (
                  <Link href="/marketplace" className="inline-flex items-center justify-center rounded-xl border border-line px-3 py-2.5 text-sm font-medium text-ink/70 hover:border-ink/30" aria-label="Clear filters">
                    <X width={16} height={16} />
                  </Link>
                ) : null}
              </div>
            </form>
          </details>

          <div className="card mt-4 hidden p-4 lg:block">
            <p className="eyebrow mb-3 text-ink/45">Shop by category</p>
            <ul className="space-y-1 text-sm">
              <li>
                <Link href="/marketplace" className={!query.category ? "font-semibold text-ink" : "text-ink/60 hover:text-ink"}>
                  All categories
                </Link>
              </li>
              {categories.map((category) => (
                <li key={category.id} className="flex items-center justify-between gap-2">
                  <Link
                    href={`/marketplace?category=${category.slug}`}
                    className={query.category === category.slug ? "font-semibold text-ink" : "text-ink/60 hover:text-ink"}
                  >
                    {category.name}
                  </Link>
                  <span className="font-mono text-[11px] text-ink/35">{counts[category.id] ?? 0}</span>
                </li>
              ))}
            </ul>
          </div>
        </aside>

        {/* Results */}
        <section>
          {hasFilters ? (
            <div className="mb-4 flex flex-wrap items-center gap-2">
              {query.q ? <FilterChip label={`“${query.q}”`} /> : null}
              {selectedCategory ? <FilterChip label={selectedCategory.name} /> : null}
              {query.brand ? <FilterChip label={query.brand} /> : null}
              {query.condition ? <FilterChip label={CONDITION_LABELS[query.condition as keyof typeof CONDITION_LABELS]} /> : null}
              {query.location ? <FilterChip label={query.location} /> : null}
              {query.minPrice !== undefined ? <FilterChip label={`Min ${query.minPrice.toLocaleString("en-KE")} KES`} /> : null}
              {query.maxPrice !== undefined ? <FilterChip label={`Max ${query.maxPrice.toLocaleString("en-KE")} KES`} /> : null}
            </div>
          ) : null}

          {result.items.length > 0 ? (
            <>
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {result.items.map((product, index) => (
                  <ProductCard key={product.id} product={product} priority={index < 3} />
                ))}
              </div>
              <Pagination
                page={result.page}
                totalPages={result.totalPages}
                basePath="/marketplace"
                params={{
                  q: first(resolved.q) || undefined,
                  category: first(resolved.category) || undefined,
                  brand: first(resolved.brand) || undefined,
                  condition: first(resolved.condition) || undefined,
                  location: first(resolved.location) || undefined,
                  min_price: first(resolved.min_price) || undefined,
                  max_price: first(resolved.max_price) || undefined,
                  sort: first(resolved.sort) || undefined,
                }}
              />
            </>
          ) : (
            <EmptyState
              title="No gear matches those filters"
              description="Try widening your price range, choosing another brand or clearing a filter. New listings are added regularly."
              action={
                <Link href="/marketplace" className="inline-flex items-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-sm font-semibold text-white hover:bg-ink-soft">
                  Clear all filters
                </Link>
              }
            />
          )}
        </section>
      </div>
    </div>
  );
}

function FilterChip({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2.5 py-1 text-xs font-medium text-ink/70">
      {label}
    </span>
  );
}
