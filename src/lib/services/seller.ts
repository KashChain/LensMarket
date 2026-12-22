import { newEquipmentId, newId } from "../crypto";
import type { DataStore } from "../store";
import type {
  CategoryRow,
  ProductAvailability,
  ProductCardData,
  ProductCondition,
  ProductImageRow,
  ProductRow,
  SessionUser,
} from "../types";
import { slugify } from "../utils";
import { createEquipmentForProduct } from "./trust";
import { ServiceError } from "./users";

export interface ProductInput {
  title: string;
  category_id: string;
  brand: string;
  model: string;
  price_kes: number;
  condition: ProductCondition;
  stock: number;
  location: string;
  description: string;
}

export interface NewProductImage {
  url: string;
  storagePath: string | null;
}

const ACTIVE_ORDER_STATUSES = new Set([
  "pending_payment",
  "paid",
  "processing",
  "ready_for_collection",
  "shipped",
  "delivered",
  "disputed",
]);

async function assertSellerCanList(user: SessionUser): Promise<void> {
  if (user.role !== "photographer" && user.role !== "camera_shop") {
    throw new ServiceError("Only photographers and camera shops can create listings.");
  }
  if (user.status !== "active") throw new ServiceError("Your account is suspended.");
  if (user.role === "camera_shop" && user.shop_verification_status !== "verified") {
    throw new ServiceError(
      user.shop_verification_status === "rejected"
        ? "Your shop verification was rejected. Update your documents with support before listing products."
        : "Your camera shop is still awaiting verification. You can publish listings once an administrator approves your shop.",
    );
  }
}

async function requireCategory(store: DataStore, categoryId: string): Promise<CategoryRow> {
  const category = await store.get("categories", categoryId);
  if (!category || !category.is_active) throw new ServiceError("Choose a valid category.", "category_id");
  return category;
}

async function uniqueProductSlug(store: DataStore, title: string, brand: string): Promise<string> {
  const products = await store.all("products");
  const taken = new Set(products.map((product) => product.slug));
  const base = slugify(`${brand} ${title}`).slice(0, 70) || "listing";
  if (!taken.has(base)) return base;
  for (let suffix = 2; suffix < 500; suffix += 1) {
    const candidate = `${base}-${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base}-${Date.now()}`;
}

function availabilityForStock(stock: number, current?: ProductAvailability): ProductAvailability {
  if (current === "removed") return "removed";
  return stock > 0 ? "in_stock" : "out_of_stock";
}

export async function createProduct(
  store: DataStore,
  seller: SessionUser,
  input: ProductInput,
  images: NewProductImage[],
): Promise<ProductRow> {
  await assertSellerCanList(seller);
  await requireCategory(store, input.category_id);
  if (images.length === 0) {
    throw new ServiceError("Add at least one product photo.", "images");
  }
  if (images.length > 6) throw new ServiceError("A listing can have at most 6 photos.", "images");

  const now = new Date().toISOString();
  const product: ProductRow = {
    id: newId(),
    slug: await uniqueProductSlug(store, input.title, input.brand),
    seller_id: seller.id,
    category_id: input.category_id,
    equipment_id: newEquipmentId(),
    title: input.title,
    description: input.description,
    brand: input.brand,
    model: input.model,
    price_kes: input.price_kes,
    condition: input.condition,
    location: input.location,
    stock: input.stock,
    availability_status: availabilityForStock(input.stock),
    views_count: 0,
    created_at: now,
    updated_at: now,
  };
  await store.insert("products", product);
  for (let index = 0; index < images.length; index += 1) {
    const image = images[index];
    await store.insert("product_images", {
      id: newId(),
      product_id: product.id,
      url: image.url,
      storage_path: image.storagePath,
      alt_text: `${product.brand} ${product.title}`,
      display_order: index,
      created_at: now,
    });
  }
  // Equipment record + "listed" ownership event, anchored according to CKB_ANCHOR_MODE.
  await createEquipmentForProduct(store, product);
  return product;
}

export async function updateProduct(
  store: DataStore,
  seller: SessionUser,
  productId: string,
  input: ProductInput,
  options: {
    newImages: NewProductImage[];
    removeImageIds: string[];
  },
): Promise<ProductRow> {
  const product = await store.get("products", productId);
  if (!product) throw new ServiceError("Listing not found.");
  if (product.seller_id !== seller.id) throw new ServiceError("You can only edit your own listings.");
  if (product.availability_status === "removed") {
    throw new ServiceError("This listing has been removed and can no longer be edited.");
  }
  await requireCategory(store, input.category_id);

  const existingImages = (await store.all("product_images"))
    .filter((image) => image.product_id === product.id)
    .sort((a, b) => a.display_order - b.display_order);
  const removeIds = new Set(options.removeImageIds);
  const kept = existingImages.filter((image) => !removeIds.has(image.id));
  const total = kept.length + options.newImages.length;
  if (total === 0) throw new ServiceError("A listing needs at least one photo.", "images");
  if (total > 6) throw new ServiceError("A listing can have at most 6 photos.", "images");

  const now = new Date().toISOString();
  const updated = await store.update("products", product.id, {
    title: input.title,
    category_id: input.category_id,
    brand: input.brand,
    model: input.model,
    price_kes: input.price_kes,
    condition: input.condition,
    location: input.location,
    description: input.description,
    stock: input.stock,
    availability_status: availabilityForStock(input.stock, product.availability_status),
    updated_at: now,
  });

  for (let index = 0; index < kept.length; index += 1) {
    if (kept[index].display_order !== index) {
      await store.update("product_images", kept[index].id, { display_order: index });
    }
  }
  for (const removed of existingImages.filter((image) => removeIds.has(image.id))) {
    await store.remove("product_images", removed.id);
  }
  let order = kept.length;
  for (const image of options.newImages) {
    const row: ProductImageRow = {
      id: newId(),
      product_id: product.id,
      url: image.url,
      storage_path: image.storagePath,
      alt_text: `${input.brand} ${input.title}`,
      display_order: order,
      created_at: now,
    };
    await store.insert("product_images", row);
    order += 1;
  }
  return updated ?? { ...product, ...input, updated_at: now };
}

export interface SellerProductRow extends ProductRow {
  category_name: string;
  images: ProductImageRow[];
  active_orders: number;
}

export async function listSellerProducts(store: DataStore, sellerId: string): Promise<SellerProductRow[]> {
  const [products, images, categories, orderItems, orders] = await Promise.all([
    store.all("products"),
    store.all("product_images"),
    store.all("categories"),
    store.all("order_items"),
    store.all("orders"),
  ]);
  const activeOrderIds = new Set(orders.filter((order) => ACTIVE_ORDER_STATUSES.has(order.status)).map((o) => o.id));
  return products
    .filter((product) => product.seller_id === sellerId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((product) => ({
      ...product,
      category_name: categories.find((category) => category.id === product.category_id)?.name ?? "Uncategorised",
      images: images
        .filter((image) => image.product_id === product.id)
        .sort((a, b) => a.display_order - b.display_order),
      active_orders: orderItems.filter(
        (item) => item.product_id === product.id && activeOrderIds.has(item.order_id),
      ).length,
    }));
}

export async function getSellerProductForEdit(
  store: DataStore,
  seller: SessionUser,
  productId: string,
): Promise<{ product: ProductRow; images: ProductImageRow[] } | null> {
  const product = await store.get("products", productId);
  if (!product || product.seller_id !== seller.id) return null;
  const images = (await store.all("product_images"))
    .filter((image) => image.product_id === product.id)
    .sort((a, b) => a.display_order - b.display_order);
  return { product, images };
}

export async function setProductAvailability(
  store: DataStore,
  seller: SessionUser,
  productId: string,
  availability: "removed" | "in_stock",
): Promise<{ removedStoragePaths: string[] }> {
  const product = await store.get("products", productId);
  if (!product) throw new ServiceError("Listing not found.");
  if (product.seller_id !== seller.id) throw new ServiceError("You can only manage your own listings.");
  if (availability === "removed") {
    const [orderItems, orders] = await Promise.all([store.all("order_items"), store.all("orders")]);
    const activeOrderIds = new Set(
      orders.filter((order) => ACTIVE_ORDER_STATUSES.has(order.status)).map((order) => order.id),
    );
    const hasActiveOrders = orderItems.some(
      (item) => item.product_id === product.id && activeOrderIds.has(item.order_id),
    );
    if (hasActiveOrders) {
      throw new ServiceError(
        "This listing has active orders. Complete or resolve them before removing it.",
      );
    }
    await store.update("products", product.id, {
      availability_status: "removed",
      updated_at: new Date().toISOString(),
    });
    return { removedStoragePaths: [] };
  }
  const now = new Date().toISOString();
  await store.update("products", product.id, {
    availability_status: availabilityForStock(product.stock, product.availability_status),
    updated_at: now,
  });
  return { removedStoragePaths: [] };
}

export async function getSellerDashboardProducts(
  store: DataStore,
  sellerId: string,
): Promise<ProductCardData[]> {
  const rows = await listSellerProducts(store, sellerId);
  return rows as unknown as ProductCardData[];
}
