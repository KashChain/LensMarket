import { getCkbNetwork, isSupabaseBackend } from "../backend";
import { newId } from "../crypto";
import { hashPassword } from "../password";
import { withStore, type DataStore } from "../store";
import { createAdminClient } from "../supabase/admin";
import type {
  BusinessProfileRow,
  IndividualProfileRow,
  PublicSeller,
  SellerReputationRow,
  SessionUser,
  UserRole,
  UserRow,
  WalletConnectionRow,
} from "../types";
import { storeVerificationDocument } from "../uploads";
import { slugify } from "../utils";

/** Business-rule failure that is safe to show to the user. */
export class ServiceError extends Error {
  field?: string;
  constructor(message: string, field?: string) {
    super(message);
    this.name = "ServiceError";
    this.field = field;
  }
}

export const EMPTY_REPUTATION = (sellerId: string, now = new Date().toISOString()): SellerReputationRow => ({
  seller_id: sellerId,
  rating_avg: 0,
  rating_count: 0,
  verified_reviews: 0,
  completed_orders: 0,
  disputes_count: 0,
  updated_at: now,
});

function pickPrimaryWallet(wallets: WalletConnectionRow[]): WalletConnectionRow | null {
  if (wallets.length === 0) return null;
  const network = getCkbNetwork();
  const onNetwork = wallets.filter((wallet) => wallet.network === network);
  const pool = onNetwork.length > 0 ? onNetwork : wallets;
  return pool.find((wallet) => wallet.is_primary) ?? pool[0] ?? null;
}

export async function buildSessionUser(store: DataStore, userId: string): Promise<SessionUser | null> {
  const user = await store.get("users", userId);
  if (!user) return null;
  const [individuals, businesses, wallets] = await Promise.all([
    store.all("individual_profiles"),
    store.all("business_profiles"),
    store.all("wallet_connections"),
  ]);
  const individual = individuals.find((row) => row.user_id === userId) ?? null;
  const business = businesses.find((row) => row.user_id === userId) ?? null;
  const wallet = pickPrimaryWallet(wallets.filter((row) => row.user_id === userId));

  return {
    id: user.id,
    email: user.email,
    role: user.role,
    full_name: user.full_name,
    phone: user.phone,
    status: user.status,
    display_name: business?.business_name ?? individual?.display_name ?? user.full_name,
    avatar_url: business?.logo_url ?? individual?.avatar_url ?? null,
    location: business?.location ?? individual?.location ?? null,
    business_slug: business?.slug ?? null,
    shop_verification_status: business?.verification_status ?? null,
    profile_verification_status: individual?.verification_status ?? null,
    has_ckb_wallet: Boolean(wallet),
    ckb_address: wallet?.address ?? null,
    ckb_network: wallet?.network ?? null,
    ckb_did: wallet?.did ?? null,
  };
}

export function sellerSlugFor(user: Pick<UserRow, "id" | "role">, business: BusinessProfileRow | null): string {
  return business?.slug ?? `user-${user.id}`;
}

export function sellerPathFor(slug: string): string {
  return `/sellers/${slug}`;
}

/**
 * Resolves a public seller profile URL slug. Camera shops use their business
 * slug; individual photographers use `user-<uuid>`.
 */
export async function resolveSellerIdBySlug(store: DataStore, slug: string): Promise<string | null> {
  const [businesses, users] = await Promise.all([
    store.all("business_profiles"),
    store.all("users"),
  ]);
  const business = businesses.find((row) => row.slug === slug);
  if (business) return business.user_id;
  if (slug.startsWith("user-")) {
    const id = slug.slice("user-".length);
    const user = users.find((row) => row.id === id && row.role === "photographer");
    if (user) return user.id;
  }
  return null;
}

export async function getPublicSeller(store: DataStore, sellerId: string): Promise<PublicSeller | null> {
  const user = await store.get("users", sellerId);
  if (!user || user.role === "admin") return null;
  const [individuals, businesses, reputations, wallets] = await Promise.all([
    store.all("individual_profiles"),
    store.all("business_profiles"),
    store.all("seller_reputation"),
    store.all("wallet_connections"),
  ]);
  const individual: IndividualProfileRow | undefined = individuals.find((row) => row.user_id === sellerId);
  const business: BusinessProfileRow | undefined = businesses.find((row) => row.user_id === sellerId);
  const reputation =
    reputations.find((row) => row.seller_id === sellerId) ?? EMPTY_REPUTATION(sellerId, user.created_at);
  const wallet = pickPrimaryWallet(wallets.filter((row) => row.user_id === sellerId));

  if (user.role === "camera_shop") {
    if (!business) return null;
    return {
      id: user.id,
      role: user.role,
      display_name: business.business_name,
      business_slug: business.slug,
      avatar_url: business.logo_url,
      bio: business.description,
      location: business.location,
      phone: business.phone ?? user.phone,
      business_email: business.email ?? user.email,
      physical_address: business.physical_address,
      verification_status: business.verification_status,
      is_verified: business.verification_status === "verified",
      member_since: user.created_at,
      ckb_address: wallet?.address ?? null,
      ckb_network: wallet?.network ?? null,
      ckb_did: wallet?.did ?? null,
      ckb_proof_type: wallet?.proof_type ?? null,
      reputation,
    };
  }

  if (!individual) return null;
  return {
    id: user.id,
    role: user.role,
    display_name: individual.display_name,
    business_slug: null,
    avatar_url: individual.avatar_url,
    bio: individual.bio,
    location: individual.location,
    phone: user.phone,
    business_email: null,
    physical_address: null,
    verification_status: individual.verification_status,
    is_verified: individual.verification_status === "verified",
    member_since: user.created_at,
    ckb_address: wallet?.address ?? null,
    ckb_network: wallet?.network ?? null,
    ckb_did: wallet?.did ?? null,
    ckb_proof_type: wallet?.proof_type ?? null,
    reputation,
  };
}

export async function getPublicSellerBySlug(store: DataStore, slug: string): Promise<PublicSeller | null> {
  const sellerId = await resolveSellerIdBySlug(store, slug);
  if (!sellerId) return null;
  return getPublicSeller(store, sellerId);
}

/* ------------------------------ Registration ------------------------------ */

export interface PhotographerRegistrationInput {
  full_name: string;
  email: string;
  phone: string;
  password: string;
  display_name: string;
  location: string;
  bio?: string;
}

export interface ShopRegistrationInput {
  full_name: string;
  email: string;
  phone: string;
  password: string;
  business_name: string;
  location: string;
  physical_address: string;
  registration_number: string;
  kra_pin: string;
  description: string;
}

export interface PendingDocumentUpload {
  document_type: string;
  document_name: string;
  buffer: Buffer;
  ext: string;
  mime: string;
}

async function ensureEmailAvailable(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  await withStore(async (store) => {
    const users = await store.all("users");
    if (users.some((user) => user.email.toLowerCase() === normalized)) {
      throw new ServiceError("An account with this email already exists. Try signing in instead.", "email");
    }
  });
}

function isDuplicateAuthEmailError(error: { code?: string; message?: string } | null): boolean {
  const code = (error?.code ?? "").toLowerCase();
  const message = (error?.message ?? "").toLowerCase();
  return (
    code === "email_exists" ||
    code === "user_already_exists" ||
    message.includes("already been registered") ||
    message.includes("already registered") ||
    message.includes("already exists")
  );
}

async function createSupabaseAuthUser(
  email: string,
  password: string,
  fullName: string,
  role: UserRole,
): Promise<string | null> {
  if (!isSupabaseBackend()) return null;
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName, role },
  });
  if (error || !data.user) {
    // Keep provider diagnostics in server logs only. Never send raw auth
    // provider messages to the browser.
    console.error("[LensMarket] Supabase auth user creation failed:", {
      email,
      role,
      code: error?.code,
      status: error?.status,
      message: error?.message,
    });
    if (isDuplicateAuthEmailError(error)) {
      throw new ServiceError("An account with this email already exists. Try signing in instead.", "email");
    }
    throw new Error("Could not create the authentication account.");
  }
  return data.user.id;
}

async function cleanupSupabaseAuthUser(userId: string | null): Promise<void> {
  if (!userId || !isSupabaseBackend()) return;
  try {
    const { error } = await createAdminClient().auth.admin.deleteUser(userId);
    if (error) {
      console.error("[LensMarket] Failed to roll back Supabase auth user", userId, error.message);
    }
  } catch (error) {
    console.error("[LensMarket] Failed to roll back Supabase auth user", userId, error);
  }
}

/**
 * Best-effort rollback for a failed Supabase registration. Removes any rows
 * written by the partial registration, then deletes the Supabase Auth user.
 * The local driver rolls back its in-memory snapshot automatically.
 */
async function rollbackSupabaseRegistration(
  userId: string | null,
  profileTable: "individual_profiles" | "business_profiles",
): Promise<void> {
  if (!userId || !isSupabaseBackend()) return;
  try {
    await withStore(async (store) => {
      await store.remove("seller_reputation", userId);
      await store.remove(profileTable, userId);
      await store.remove("credentials", userId);
      await store.remove("users", userId);
    });
  } catch (error) {
    console.error("[LensMarket] Failed to roll back registration rows for auth user", userId, error);
  }
  await cleanupSupabaseAuthUser(userId);
}

export async function registerPhotographer(input: PhotographerRegistrationInput): Promise<string> {
  await ensureEmailAvailable(input.email);
  let authUserId: string | null = null;

  try {
    authUserId = await createSupabaseAuthUser(input.email, input.password, input.full_name, "photographer");
    const now = new Date().toISOString();
    const passwordHash = authUserId ? null : await hashPassword(input.password);

    return await withStore(async (store) => {
      const users = await store.all("users");
      if (users.some((user) => user.email.toLowerCase() === input.email.toLowerCase())) {
        throw new ServiceError("An account with this email already exists. Try signing in instead.", "email");
      }
      const userId = authUserId ?? newId();
      const user: UserRow = {
        id: userId,
        email: input.email.toLowerCase(),
        role: "photographer",
        full_name: input.full_name,
        phone: input.phone,
        status: "active",
        last_login_at: null,
        created_at: now,
        updated_at: now,
      };
      await store.insert("users", user);
      if (passwordHash) {
        await store.insert("credentials", { user_id: userId, password_hash: passwordHash, created_at: now });
      }
      const profile: IndividualProfileRow = {
        user_id: userId,
        display_name: input.display_name,
        bio: input.bio?.trim() ? input.bio.trim() : null,
        location: input.location,
        avatar_url: null,
        verification_status: "unverified",
        verified_at: null,
        verified_by: null,
        created_at: now,
        updated_at: now,
      };
      await store.insert("individual_profiles", profile);
      await store.insert("seller_reputation", EMPTY_REPUTATION(userId, now));
      return userId;
    });
  } catch (error) {
    await rollbackSupabaseRegistration(authUserId, "individual_profiles");
    throw error;
  }
}

async function uniqueBusinessSlug(store: DataStore, businessName: string): Promise<string> {
  const businesses = await store.all("business_profiles");
  const taken = new Set(businesses.map((row) => row.slug));
  const base = slugify(businessName) || "camera-shop";
  if (!taken.has(base)) return base;
  for (let suffix = 2; suffix < 200; suffix += 1) {
    const candidate = `${base}-${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base}-${Date.now()}`;
}

export async function registerShop(
  input: ShopRegistrationInput,
  documents: PendingDocumentUpload[],
): Promise<string> {
  if (documents.length === 0) {
    throw new ServiceError("Upload at least one business document (registration certificate or KRA PIN).", "documents");
  }
  await ensureEmailAvailable(input.email);
  let authUserId: string | null = null;

  try {
    authUserId = await createSupabaseAuthUser(input.email, input.password, input.full_name, "camera_shop");
    const now = new Date().toISOString();
    const passwordHash = authUserId ? null : await hashPassword(input.password);

    return await withStore(async (store) => {
      const userId = authUserId ?? newId();
      const slug = await uniqueBusinessSlug(store, input.business_name);
      const user: UserRow = {
        id: userId,
        email: input.email.toLowerCase(),
        role: "camera_shop",
        full_name: input.full_name,
        phone: input.phone,
        status: "active",
        last_login_at: null,
        created_at: now,
        updated_at: now,
      };
      await store.insert("users", user);
      if (passwordHash) {
        await store.insert("credentials", { user_id: userId, password_hash: passwordHash, created_at: now });
      }
      const business: BusinessProfileRow = {
        user_id: userId,
        business_name: input.business_name,
        slug,
        description: input.description,
        registration_number: input.registration_number,
        kra_pin: input.kra_pin,
        physical_address: input.physical_address,
        location: input.location,
        phone: input.phone,
        email: input.email.toLowerCase(),
        logo_url: null,
        verification_status: "pending",
        verification_notes: null,
        verified_at: null,
        verified_by: null,
        submitted_at: now,
        created_at: now,
        updated_at: now,
      };
      await store.insert("business_profiles", business);
      for (const doc of documents) {
        const fileRef = await storeVerificationDocument(doc.buffer, doc.ext, doc.mime, userId);
        const verificationId = newId();
        await store.insert("business_verifications", {
          id: verificationId,
          business_id: userId,
          document_type: doc.document_type,
          document_name: doc.document_name,
          file_ref: fileRef,
          uploaded_at: now,
          reviewed_by: null,
          reviewed_at: null,
          notes: null,
        });
      }
      await store.insert("seller_reputation", EMPTY_REPUTATION(userId, now));
      return userId;
    });
  } catch (error) {
    await rollbackSupabaseRegistration(authUserId, "business_profiles");
    throw error;
  }
}

/* -------------------------- Profile maintenance -------------------------- */

export async function updatePhotographerProfile(
  userId: string,
  input: { display_name: string; location: string; bio: string; phone: string },
): Promise<void> {
  const now = new Date().toISOString();
  await withStore(async (store) => {
    const user = await store.get("users", userId);
    if (!user || user.role !== "photographer") throw new ServiceError("Photographer account not found.");
    await store.update("users", userId, { phone: input.phone, updated_at: now });
    const profiles = await store.all("individual_profiles");
    const profile = profiles.find((row) => row.user_id === userId);
    if (!profile) throw new ServiceError("Photographer profile not found.");
    await store.update("individual_profiles", profile.user_id, {
      display_name: input.display_name,
      location: input.location,
      bio: input.bio.trim() ? input.bio.trim() : null,
      updated_at: now,
    });
  });
}

export async function updateShopProfile(
  userId: string,
  input: {
    business_name: string;
    description: string;
    physical_address: string;
    location: string;
    phone: string;
    email: string;
    registration_number: string;
    kra_pin: string;
  },
): Promise<void> {
  const now = new Date().toISOString();
  await withStore(async (store) => {
    const user = await store.get("users", userId);
    if (!user || user.role !== "camera_shop") throw new ServiceError("Camera shop account not found.");
    const profiles = await store.all("business_profiles");
    const profile = profiles.find((row) => row.user_id === userId);
    if (!profile) throw new ServiceError("Shop profile not found.");
    await store.update("users", userId, { phone: input.phone, updated_at: now });
    await store.update("business_profiles", profile.user_id, {
      business_name: input.business_name,
      description: input.description,
      physical_address: input.physical_address,
      location: input.location,
      phone: input.phone,
      email: input.email.toLowerCase(),
      registration_number: input.registration_number,
      kra_pin: input.kra_pin,
      updated_at: now,
    });
  });
}

export async function touchLastLogin(userId: string): Promise<void> {
  await withStore(async (store) => {
    await store.update("users", userId, { last_login_at: new Date().toISOString() });
  });
}
