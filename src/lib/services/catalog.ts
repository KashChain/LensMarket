import {
  CONDITION_LABELS,
  KENYAN_LOCATIONS,
  PRODUCT_BRANDS,
  PRODUCT_CONDITION_VALUES,
} from "../constants";
import type { DataStore } from "../store";
import type {
  BusinessProfileRow,
  CategoryRow,
  IndividualProfileRow,
  OrderRow,
  ProductCardData,
  ProductCondition,
  ProductDetailData,
  ProductImageRow,
  ProductRow,
  PublicSeller,
  ReviewWithBuyer,
  SellerReputationRow,
  SellerReviewRow,
  UserRow,
  WalletConnectionRow,
} from "../types";
import { EMPTY_REPUTATION, getPublicSeller } from "./users";

export type ProductSort = "newest" | "price_asc" | "price_desc";

export interface ProductQuery {
  q?: string;
  category?: string;
  brand?: string;
  condition?: string;
  location?: string;
  minPrice?: number;
  maxPrice?: number;
  sort?: ProductSort;
  page?: number;
  perPage?: number;
  includeOutOfStock?: boolean;
  sellerId?: string;
}

export interface ProductListResult {
  items: ProductCardData[];
  total: number;
  page: number;
  perPage: number;
  totalPages: number;
}

interface CatalogTables {
  products: ProductRow[];
  images: ProductImageRow[];
  categories: CategoryRow[];
  users: UserRow[];
  individuals: IndividualProfileRow[];
  businesses: BusinessProfileRow[];
  wallets: WalletConnectionRow[];
}

async function loadCatalogTables(store: DataStore, includeWallets = false): Promise<CatalogTables> {
  const [products, images, categories, users, individuals, businesses, wallets] = await Promise.all([
    store.all("products"),
    store.all("product_images"),
    store.all("categories"),
    store.all("users"),
    store.all("individual_profiles"),
    store.all("business_profiles"),
    includeWallets ? store.all("wallet_connections") : Promise.resolve([] as WalletConnectionRow[]),
  ]);
  return { products, images, categories, users, individuals, businesses, wallets };
}

/**
 * A listing is publicly visible only when the seller account is active, is a
 * shop that has passed verification (or a photographer), and the listing has
 * not been removed.
 */
function visibleSellerIds(tables: CatalogTables): Set<string> {
  const ids = new Set<string>();
  for (const user of tables.users) {
    if (user.status !== "active") continue;
    if (user.role === "photographer") {
      if (tables.individuals.some((p) => p.user_id === user.id)) ids.add(user.id);
    } else if (user.role === "camera_shop") {
      const business = tables.businesses.find((p) => p.user_id === user.id);
      if (business?.verification_status === "verified") ids.add(user.id);
    }
  }
  return ids;
}

function buildCard(
  product: ProductRow,
  tables: CatalogTables,
  visibleSellers: Set<string>,
): ProductCardData | null {
  if (product.availability_status === "removed") return null;
  if (!visibleSellers.has(product.seller_id)) return null;
  const category = tables.categories.find((c) => c.id === product.category_id);
  const sellerUser = tables.users.find((u) => u.id === product.seller_id);
  if (!category || !sellerUser) return null;
  const individual = tables.individuals.find((p) => p.user_id === sellerUser.id);
  const business = tables.businesses.find((p) => p.user_id === sellerUser.id);
  const images = tables.images
    .filter((image) => image.product_id === product.id)
    .sort((a, b) => a.display_order - b.display_order);
  const isVerified =
    sellerUser.role === "camera_shop"
      ? business?.verification_status === "verified"
      : individual?.verification_status === "verified";
  return {
    ...product,
    category: { id: category.id, name: category.name, slug: category.slug, icon: category.icon },
    images,
    seller: {
      id: sellerUser.id,
      display_name: business?.business_name ?? individual?.display_name ?? sellerUser.full_name,
      is_verified: isVerified,
      role: sellerUser.role,
      avatar_url: business?.logo_url ?? individual?.avatar_url ?? null,
      location: business?.location ?? individual?.location ?? null,
    },
  };
}

export async function listCategories(store: DataStore): Promise<CategoryRow[]> {
  const categories = await store.all("categories");
  return [...categories]
    .filter((category) => category.is_active)
    .sort((a, b) => a.display_order - b.display_order);
}

export async function getCategoryCounts(store: DataStore): Promise<Record<string, number>> {
  const tables = await loadCatalogTables(store);
  const visible = visibleSellerIds(tables);
  const counts: Record<string, number> = {};
  for (const product of tables.products) {
    if (product.availability_status !== "in_stock") continue;
    if (!visible.has(product.seller_id)) continue;
    counts[product.category_id] = (counts[product.category_id] ?? 0) + 1;
  }
  return counts;
}

export async function queryProducts(store: DataStore, query: ProductQuery = {}): Promise<ProductListResult> {
  const tables = await loadCatalogTables(store);
  const visible = visibleSellerIds(tables);
  const perPage = Math.min(Math.max(query.perPage ?? 12, 1), 48);
  const page = Math.max(query.page ?? 1, 1);

  const category = query.category
    ? tables.categories.find((c) => c.slug === query.category) ?? null
    : null;
  if (query.category && !category) {
    return { items: [], total: 0, page, perPage, totalPages: 0 };
  }

  const search = query.q?.trim().toLowerCase() ?? "";
  const minPrice = typeof query.minPrice === "number" && Number.isFinite(query.minPrice) ? query.minPrice : null;
  const maxPrice = typeof query.maxPrice === "number" && Number.isFinite(query.maxPrice) ? query.maxPrice : null;

  const matched: ProductCardData[] = [];
  for (const product of tables.products) {
    if (!query.includeOutOfStock && product.availability_status !== "in_stock") continue;
    if (product.availability_status === "removed" && !query.sellerId) continue;
    if (!visible.has(product.seller_id)) continue;
    if (query.sellerId && product.seller_id !== query.sellerId) continue;
    if (category && product.category_id !== category.id) continue;
    if (query.brand && product.brand !== query.brand) continue;
    if (query.condition && product.condition !== query.condition) continue;
    if (query.location && product.location !== query.location) continue;
    if (minPrice !== null && product.price_kes < minPrice) continue;
    if (maxPrice !== null && product.price_kes > maxPrice) continue;
    if (search) {
      const seller = tables.users.find((u) => u.id === product.seller_id);
      const business = tables.businesses.find((p) => p.user_id === product.seller_id);
      const individual = tables.individuals.find((p) => p.user_id === product.seller_id);
      const haystack = [
        product.title,
        product.description,
        product.brand,
        product.model,
        category?.name ?? "",
        business?.business_name ?? individual?.display_name ?? seller?.full_name ?? "",
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(search)) continue;
    }
    const card = buildCard(product, tables, visible);
    if (card) matched.push(card);
  }

  const sort = query.sort ?? "newest";
  matched.sort((a, b) => {
    if (sort === "price_asc") return a.price_kes - b.price_kes || b.created_at.localeCompare(a.created_at);
    if (sort === "price_desc") return b.price_kes - a.price_kes || b.created_at.localeCompare(a.created_at);
    return b.created_at.localeCompare(a.created_at);
  });

  const total = matched.length;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * perPage;
  return {
    items: matched.slice(start, start + perPage),
    total,
    page: safePage,
    perPage,
    totalPages,
  };
}

export async function getProductDetail(store: DataStore, slug: string): Promise<ProductDetailData | null> {
  const tables = await loadCatalogTables(store);
  const visible = visibleSellerIds(tables);
  const product = tables.products.find((p) => p.slug === slug);
  if (!product) return null;
  const card = buildCard(product, tables, visible);
  if (!card) return null;
  const categoryFull = tables.categories.find((c) => c.id === product.category_id);
  const sellerProfile = await getPublicSeller(store, product.seller_id);
  if (!categoryFull || !sellerProfile) return null;
  const [equipmentRecords, ownershipEvents, reviews] = await Promise.all([
    store.all("equipment_records"),
    store.all("ownership_events"),
    store.all("seller_reviews"),
  ]);
  const equipmentRecord = equipmentRecords.find((record) => record.product_id === product.id) ?? null;
  const events = ownershipEvents
    .filter((event) => recordSafeMatches(event.equipment_id, equipmentRecord?.equipment_id))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  return {
    ...card,
    category_full: categoryFull,
    seller_profile: sellerProfile,
    equipment_record: equipmentRecord,
    ownership_events: events,
    review_count: reviews.filter((review) => review.seller_id === product.seller_id).length,
  };
}

function recordSafeMatches(equipmentId: string, expected: string | undefined): boolean {
  return Boolean(expected) && equipmentId === expected;
}

export async function getRelatedProducts(
  store: DataStore,
  product: Pick<ProductRow, "id" | "category_id" | "seller_id">,
  limit = 4,
): Promise<ProductCardData[]> {
  const tables = await loadCatalogTables(store);
  const visible = visibleSellerIds(tables);
  const candidates = tables.products
    .filter(
      (candidate) =>
        candidate.id !== product.id &&
        candidate.availability_status === "in_stock" &&
        candidate.category_id === product.category_id &&
        visible.has(candidate.seller_id),
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit);
  return candidates
    .map((candidate) => buildCard(candidate, tables, visible))
    .filter((card): card is ProductCardData => Boolean(card));
}

export async function incrementProductViews(productId: string): Promise<void> {
  try {
    const { withStore } = await import("../store");
    await withStore(async (store) => {
      const product = await store.get("products", productId);
      if (!product) return;
      await store.update("products", productId, { views_count: product.views_count + 1 });
    });
  } catch (error) {
    console.warn("[LensMarket] Could not increment product views:", (error as Error).message);
  }
}

export interface HomepageHighlights {
  categories: Array<CategoryRow & { count: number }>;
  featured: ProductCardData[];
  shops: PublicSeller[];
  stats: {
    activeListings: number;
    verifiedShops: number;
    completedOrders: number;
    categories: number;
  };
  reviews: ReviewWithBuyer[];
}

export async function getHomepageHighlights(store: DataStore): Promise<HomepageHighlights> {
  const tables = await loadCatalogTables(store, true);
  const visible = visibleSellerIds(tables);
  const categories = tables.categories
    .filter((category) => category.is_active)
    .sort((a, b) => a.display_order - b.display_order);
  const counts: Record<string, number> = {};
  const inStock: ProductRow[] = [];
  for (const product of tables.products) {
    if (product.availability_status !== "in_stock" || !visible.has(product.seller_id)) continue;
    counts[product.category_id] = (counts[product.category_id] ?? 0) + 1;
    inStock.push(product);
  }
  inStock.sort((a, b) => b.created_at.localeCompare(a.created_at));
  const featured = inStock
    .slice(0, 8)
    .map((product) => buildCard(product, tables, visible))
    .filter((card): card is ProductCardData => Boolean(card));

  const shopUsers = tables.users
    .filter((user) => user.role === "camera_shop" && visible.has(user.id))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const shops: PublicSeller[] = [];
  for (const shopUser of shopUsers) {
    const seller = await getPublicSeller(store, shopUser.id);
    if (seller) shops.push(seller);
  }

  const [orders, reviews] = await Promise.all([store.all("orders"), store.all("seller_reviews")]);
  const completedOrders = orders.filter((order) => order.status === "completed").length;

  const topReviews = [...reviews]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 3)
    .map((review) => decorateReview(store, review, tables, true));

  return {
    categories: categories.map((category) => ({ ...category, count: counts[category.id] ?? 0 })),
    featured,
    shops,
    stats: {
      activeListings: inStock.length,
      verifiedShops: shops.length,
      completedOrders,
      categories: categories.length,
    },
    reviews: await Promise.all(topReviews),
  };
}

async function decorateReview(
  _store: DataStore,
  review: SellerReviewRow,
  tables: CatalogTables,
  _withBuyer: boolean,
): Promise<ReviewWithBuyer> {
  const buyer = tables.individuals.find((p) => p.user_id === review.buyer_id);
  const buyerUser = tables.users.find((u) => u.id === review.buyer_id);
  const product = tables.products.find((p) => p.id === review.product_id);
  return {
    ...review,
    buyer: {
      id: review.buyer_id,
      display_name: buyer?.display_name ?? buyerUser?.full_name ?? "LensMarket buyer",
      avatar_url: buyer?.avatar_url ?? null,
    },
    product_title: product?.title ?? null,
  };
}

export async function getSellerReviews(
  store: DataStore,
  sellerId: string,
  limit = 20,
): Promise<ReviewWithBuyer[]> {
  const tables = await loadCatalogTables(store);
  const reviews = (await store.all("seller_reviews"))
    .filter((review) => review.seller_id === sellerId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit);
  return Promise.all(reviews.map((review) => decorateReview(store, review, tables, true)));
}

export interface SellerPageData {
  seller: PublicSeller;
  products: ProductCardData[];
  reviews: ReviewWithBuyer[];
  reputation: SellerReputationRow;
}

/**
 * Public profile lookup. Pending/rejected camera shops are only visible to
 * their owner or an administrator (`viewer`).
 */
export async function getPublicSellerPage(
  store: DataStore,
  slug: string,
  viewer: { id: string; role: string } | null,
): Promise<SellerPageData | null> {
  const businesses = await store.all("business_profiles");
  const users = await store.all("users");
  let sellerId: string | null = null;
  const business = businesses.find((row) => row.slug === slug);
  if (business) {
    sellerId = business.user_id;
  } else if (slug.startsWith("user-")) {
    const id = slug.slice("user-".length);
    const user = users.find((row) => row.id === id && row.role === "photographer");
    if (user) sellerId = user.id;
  }
  if (!sellerId) return null;
  const seller = await getPublicSeller(store, sellerId);
  if (!seller) return null;
  const isOwnerOrAdmin = viewer?.role === "admin" || viewer?.id === sellerId;
  if (seller.role === "camera_shop" && !seller.is_verified && !isOwnerOrAdmin) return null;
  const owner = users.find((u) => u.id === sellerId);
  if (owner?.status !== "active" && !isOwnerOrAdmin) return null;

  const listing = await queryProducts(store, {
    sellerId,
    page: 1,
    perPage: 48,
    includeOutOfStock: false,
  });
  const reviews = await getSellerReviews(store, sellerId, 24);
  return {
    seller,
    products: listing.items,
    reviews,
    reputation: seller.reputation ?? EMPTY_REPUTATION(sellerId),
  };
}

/* ----------------------------- Query parsing ----------------------------- */

function first(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export function parseProductQuery(
  searchParams: Record<string, string | string[] | undefined>,
): ProductQuery {
  const q = first(searchParams.q)?.trim().slice(0, 100) || undefined;
  const categorySlug = first(searchParams.category)?.trim() || undefined;
  const brandRaw = first(searchParams.brand)?.trim() || undefined;
  const brand = brandRaw && (PRODUCT_BRANDS as readonly string[]).includes(brandRaw) ? brandRaw : undefined;
  const conditionRaw = first(searchParams.condition)?.trim() || undefined;
  const condition =
    conditionRaw && (PRODUCT_CONDITION_VALUES as string[]).includes(conditionRaw)
      ? (conditionRaw as ProductCondition)
      : undefined;
  const locationRaw = first(searchParams.location)?.trim() || undefined;
  const location =
    locationRaw && (KENYAN_LOCATIONS as readonly string[]).includes(locationRaw) ? locationRaw : undefined;
  const minRaw = first(searchParams.min_price);
  const maxRaw = first(searchParams.max_price);
  const minParsed = minRaw !== undefined && minRaw !== "" ? Number(minRaw) : NaN;
  const maxParsed = maxRaw !== undefined && maxRaw !== "" ? Number(maxRaw) : NaN;
  const minPrice = Number.isFinite(minParsed) && minParsed >= 0 ? Math.floor(minParsed) : undefined;
  const maxPrice = Number.isFinite(maxParsed) && maxParsed >= 0 ? Math.floor(maxParsed) : undefined;
  const sortRaw = first(searchParams.sort);
  const sort: ProductSort =
    sortRaw === "price_asc" || sortRaw === "price_desc" || sortRaw === "newest" ? sortRaw : "newest";
  const pageRaw = Number(first(searchParams.page) ?? "1");
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.floor(pageRaw) : 1;
  const perPage = 12;

  return {
    q,
    category: categorySlug,
    brand,
    condition,
    location,
    minPrice,
    maxPrice,
    sort,
    page,
    perPage,
  };
}

export { CONDITION_LABELS };
