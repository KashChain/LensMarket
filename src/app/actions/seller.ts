"use server";

import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { MAX_PRODUCT_IMAGES } from "@/lib/constants";
import { enforceRateLimit, rateLimitMessage } from "@/lib/rate-limit";
import {
  createProduct,
  getSellerProductForEdit,
  setProductAvailability,
  updateProduct,
  type NewProductImage,
} from "@/lib/services/seller";
import { ServiceError, updatePhotographerProfile, updateShopProfile } from "@/lib/services/users";
import { withStore } from "@/lib/store";
import { deleteStoredFile, storeProductImage, validateImageUpload } from "@/lib/uploads";
import type { ActionState, ProductCondition } from "@/lib/types";
import {
  failureState,
  formFiles,
  formString,
  formStrings,
  parseWithSchema,
} from "@/lib/action-utils";
import { productSchema, profilePhotographerSchema, profileShopSchema } from "@/lib/validation";

export async function saveProductAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Please sign in to manage listings." };
  if (user.role !== "photographer" && user.role !== "camera_shop") {
    return { ok: false, error: "Only photographers and camera shops can create listings." };
  }
  const limit = await enforceRateLimit("save-product", 30, 10 * 60 * 1000, user.id);
  if (!limit.allowed) return { ok: false, error: rateLimitMessage(limit) };

  const productId = formString(formData, "productId").trim();
  const raw = {
    title: formString(formData, "title"),
    category_id: formString(formData, "category_id"),
    brand: formString(formData, "brand"),
    model: formString(formData, "model"),
    price_kes: formString(formData, "price_kes"),
    condition: formString(formData, "condition"),
    stock: formString(formData, "stock"),
    location: formString(formData, "location"),
    description: formString(formData, "description"),
  };
  const parsed = parseWithSchema(productSchema, raw);
  if (!parsed.ok) return parsed.state;
  const productInput = { ...parsed.data, condition: parsed.data.condition as ProductCondition };

  const files = formFiles(formData, "images");
  const removeImageIds = formStrings(formData, "remove_image_ids");
  if (files.length > MAX_PRODUCT_IMAGES) {
    return {
      ok: false,
      error: `You can upload at most ${MAX_PRODUCT_IMAGES} photos at once.`,
      fieldErrors: { images: [`Upload at most ${MAX_PRODUCT_IMAGES} photos.`] },
    };
  }

  if (productId) {
    const existing = await withStore((store) => getSellerProductForEdit(store, user, productId));
    if (!existing) return { ok: false, error: "Listing not found or you do not have permission to edit it." };
    const remaining = existing.images.filter((image) => !removeImageIds.includes(image.id)).length;
    if (remaining + files.length === 0) {
      return {
        ok: false,
        error: "A listing needs at least one photo.",
        fieldErrors: { images: ["Keep or upload at least one photo."] },
      };
    }
    if (remaining + files.length > MAX_PRODUCT_IMAGES) {
      return {
        ok: false,
        error: `A listing can have at most ${MAX_PRODUCT_IMAGES} photos.`,
        fieldErrors: { images: [`Keep at most ${MAX_PRODUCT_IMAGES} photos in total.`] },
      };
    }
  } else if (files.length === 0) {
    return {
      ok: false,
      error: "Add at least one product photo.",
      fieldErrors: { images: ["Add at least one JPG, PNG or WebP photo."] },
    };
  }

  const validated: Array<{ buffer: Buffer; ext: string; mime: string }> = [];
  for (const file of files) {
    const check = await validateImageUpload(file);
    if (!check.ok) {
      return {
        ok: false,
        error: `${file.name || "Image"}: ${check.error}`,
        fieldErrors: { images: [check.error] },
      };
    }
    validated.push({ buffer: check.buffer, ext: check.ext, mime: check.mime });
  }

  const stored: NewProductImage[] = [];
  try {
    for (const item of validated) {
      const result = await storeProductImage(item.buffer, item.ext, item.mime, user.id);
      stored.push({ url: result.url, storagePath: result.storagePath });
    }

    if (productId) {
      const removedPaths: string[] = [];
      await withStore(async (store) => {
        const existing = await getSellerProductForEdit(store, user, productId);
        if (!existing) throw new ServiceError("Listing not found or you do not have permission to edit it.");
        for (const image of existing.images) {
          if (removeImageIds.includes(image.id) && image.storage_path) removedPaths.push(image.storage_path);
        }
        await updateProduct(store, user, productId, productInput, {
          newImages: stored,
          removeImageIds,
        });
      });
      for (const path of removedPaths) await deleteStoredFile(path);
    } else {
      await withStore((store) => createProduct(store, user, productInput, stored));
    }
  } catch (error) {
    for (const image of stored) await deleteStoredFile(image.storagePath);
    return failureState(error, "We could not save the listing right now. Please try again.");
  }

  revalidatePath("/seller");
  revalidatePath("/marketplace");
  revalidatePath("/");
  if (productId) revalidatePath(`/seller/products/${productId}/edit`);
  return {
    ok: true,
    message: productId ? "Listing updated." : "Listing published.",
    redirectTo: "/seller?saved=1",
  };
}

export async function setProductAvailabilityAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Please sign in to manage listings." };
  const productId = formString(formData, "productId");
  const intent = formString(formData, "intent");
  if (intent !== "remove" && intent !== "restore") return { ok: false, error: "Unknown action." };
  try {
    await withStore((store) =>
      setProductAvailability(store, user, productId, intent === "remove" ? "removed" : "in_stock"),
    );
    revalidatePath("/seller");
    revalidatePath("/marketplace");
    revalidatePath("/");
    return {
      ok: true,
      message: intent === "remove" ? "Listing removed from the marketplace." : "Listing restored.",
    };
  } catch (error) {
    return failureState(error);
  }
}

export async function updateProfileAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Please sign in to update your profile." };
  const limit = await enforceRateLimit("update-profile", 20, 10 * 60 * 1000, user.id);
  if (!limit.allowed) return { ok: false, error: rateLimitMessage(limit) };

  try {
    if (user.role === "photographer") {
      const parsed = parseWithSchema(profilePhotographerSchema, {
        display_name: formString(formData, "display_name"),
        location: formString(formData, "location"),
        bio: formString(formData, "bio"),
        phone: formString(formData, "phone"),
      });
      if (!parsed.ok) return parsed.state;
      await updatePhotographerProfile(user.id, parsed.data);
    } else if (user.role === "camera_shop") {
      const parsed = parseWithSchema(profileShopSchema, {
        business_name: formString(formData, "business_name"),
        description: formString(formData, "description"),
        physical_address: formString(formData, "physical_address"),
        location: formString(formData, "location"),
        phone: formString(formData, "phone"),
        email: formString(formData, "email"),
        registration_number: formString(formData, "registration_number"),
        kra_pin: formString(formData, "kra_pin"),
      });
      if (!parsed.ok) return parsed.state;
      await updateShopProfile(user.id, parsed.data);
    } else {
      return { ok: false, error: "Administrator profiles are managed in the admin dashboard." };
    }
    revalidatePath("/dashboard");
    revalidatePath("/seller");
    if (user.business_slug) revalidatePath(`/sellers/${user.business_slug}`);
    return { ok: true, message: "Profile updated." };
  } catch (error) {
    return failureState(error);
  }
}
