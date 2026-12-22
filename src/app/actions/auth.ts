"use server";

import { endLocalSession, startLocalSession, supabaseSignIn, supabaseSignOut } from "@/lib/auth";
import { isDemoLoginBlocked } from "@/lib/auth-policy";
import { isSupabaseBackend } from "@/lib/backend";
import { DUMMY_PASSWORD_HASH, verifyPassword } from "@/lib/password";
import { enforceRateLimit, rateLimitMessage } from "@/lib/rate-limit";
import { registerPhotographer, registerShop, touchLastLogin, ServiceError } from "@/lib/services/users";
import { withStore } from "@/lib/store";
import { validateDocumentUpload } from "@/lib/uploads";
import type { ActionState } from "@/lib/types";
import {
  failureState,
  formFiles,
  formString,
  parseWithSchema,
  safeNextPath,
} from "@/lib/action-utils";
import {
  loginSchema,
  registerPhotographerSchema,
  registerShopSchema,
} from "@/lib/validation";

export async function loginAction(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const email = formString(formData, "email").trim().toLowerCase();
  const password = formString(formData, "password");
  const next = safeNextPath(formString(formData, "next"), "");

  const limit = await enforceRateLimit("login", 10, 10 * 60 * 1000, email);
  if (!limit.allowed) return { ok: false, error: rateLimitMessage(limit) };

  const parsed = parseWithSchema(loginSchema, { email, password });
  if (!parsed.ok) return parsed.state;

  // Public demo credentials must never authenticate against production.
  if (isDemoLoginBlocked(parsed.data.email)) {
    return { ok: false, error: "Incorrect email or password." };
  }

  try {
    if (isSupabaseBackend()) {
      const result = await supabaseSignIn(parsed.data.email, parsed.data.password);
      if (!result.ok) return { ok: false, error: "Incorrect email or password." };
      const session = await withStore((store) => store.get("users", result.userId));
      if (!session) return { ok: false, error: "Your account profile is missing. Contact support." };
      if (isDemoLoginBlocked(session.email)) {
        await supabaseSignOut();
        return { ok: false, error: "Incorrect email or password." };
      }
      if (session.status !== "active") {
        await supabaseSignOut();
        return { ok: false, error: "This account has been suspended. Contact support for help." };
      }
      await touchLastLogin(result.userId);
      return { ok: true, redirectTo: next || defaultLanding(session.role) };
    }

    const outcome = await withStore(async (store) => {
      const users = await store.all("users");
      const user = users.find((row) => row.email.toLowerCase() === parsed.data.email);
      if (!user) {
        await verifyPassword(parsed.data.password, DUMMY_PASSWORD_HASH);
        return { error: "Incorrect email or password." as const };
      }
      const credentials = await store.all("credentials");
      const credential = credentials.find((row) => row.user_id === user.id);
      const valid = await verifyPassword(parsed.data.password, credential?.password_hash ?? DUMMY_PASSWORD_HASH);
      if (!valid) return { error: "Incorrect email or password." as const };
      if (isDemoLoginBlocked(user.email)) {
        return { error: "Incorrect email or password." as const };
      }
      if (user.status !== "active") {
        return { error: "This account has been suspended. Contact support for help." as const };
      }
      return { user };
    });
    if ("error" in outcome) return { ok: false, error: outcome.error };
    await touchLastLogin(outcome.user.id);
    await startLocalSession(outcome.user.id);
    return { ok: true, redirectTo: next || defaultLanding(outcome.user.role) };
  } catch (error) {
    return failureState(error, "We could not sign you in right now. Please try again.");
  }
}

function defaultLanding(role: string): string {
  if (role === "admin") return "/admin";
  if (role === "camera_shop") return "/seller";
  return "/dashboard";
}

export async function logoutAction(): Promise<ActionState> {
  try {
    if (isSupabaseBackend()) {
      await supabaseSignOut();
    } else {
      await endLocalSession();
    }
    return { ok: true, redirectTo: "/" };
  } catch (error) {
    return failureState(error, "We could not sign you out. Please try again.");
  }
}

export async function registerPhotographerAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const limit = await enforceRateLimit("register-photographer", 5, 30 * 60 * 1000);
  if (!limit.allowed) return { ok: false, error: rateLimitMessage(limit) };

  const raw = {
    full_name: formString(formData, "full_name"),
    email: formString(formData, "email"),
    phone: formString(formData, "phone"),
    password: formString(formData, "password"),
    display_name: formString(formData, "display_name"),
    location: formString(formData, "location"),
    bio: formString(formData, "bio"),
  };
  const parsed = parseWithSchema(registerPhotographerSchema, raw);
  if (!parsed.ok) return parsed.state;

  try {
    const userId = await registerPhotographer(parsed.data);
    if (isSupabaseBackend()) {
      const result = await supabaseSignIn(parsed.data.email, parsed.data.password);
      if (!result.ok) {
        console.warn("[LensMarket] Photographer registered but sign-in failed:", {
          userId,
          reason: result.error,
        });
        return {
          ok: true,
          message: "Account created. Please sign in.",
          redirectTo: "/login",
        };
      }
    } else {
      await startLocalSession(userId);
    }
    try {
      await touchLastLogin(userId);
    } catch (error) {
      // The account already exists; do not report a failed registration for this.
      console.warn("[LensMarket] Could not update last_login_at after registration:", error);
    }
    return { ok: true, message: "Welcome to LensMarket!", redirectTo: "/dashboard" };
  } catch (error) {
    return failureState(
      error,
      "We could not create your account right now. Please try again.",
      "registerPhotographer",
    );
  }
}

export async function registerShopAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const limit = await enforceRateLimit("register-shop", 5, 30 * 60 * 1000);
  if (!limit.allowed) return { ok: false, error: rateLimitMessage(limit) };

  const raw = {
    full_name: formString(formData, "full_name"),
    email: formString(formData, "email"),
    phone: formString(formData, "phone"),
    password: formString(formData, "password"),
    business_name: formString(formData, "business_name"),
    location: formString(formData, "location"),
    physical_address: formString(formData, "physical_address"),
    registration_number: formString(formData, "registration_number"),
    kra_pin: formString(formData, "kra_pin"),
    description: formString(formData, "description"),
  };
  const parsed = parseWithSchema(registerShopSchema, raw);
  if (!parsed.ok) return parsed.state;

  try {
    const files = formFiles(formData, "documents");
    if (files.length === 0) {
      return {
        ok: false,
        error: "Upload at least one business document (registration certificate or KRA PIN).",
        fieldErrors: { documents: ["Upload at least one PDF, JPG or PNG document."] },
      };
    }
    if (files.length > 4) {
      return {
        ok: false,
        error: "Upload at most 4 documents.",
        fieldErrors: { documents: ["Upload at most 4 documents."] },
      };
    }
    const docType = formString(formData, "document_type").trim().slice(0, 80) || "Business document";
    const documents = [];
    for (const file of files) {
      const check = await validateDocumentUpload(file);
      if (!check.ok) {
        return {
          ok: false,
          error: `${file.name}: ${check.error}`,
          fieldErrors: { documents: [check.error] },
        };
      }
      documents.push({
        document_type: docType,
        document_name: file.name.replace(/[^\w.\- ()]/g, "_").slice(0, 120) || "document",
        buffer: check.buffer,
        ext: check.ext,
        mime: check.mime,
      });
    }

    const userId = await registerShop(parsed.data, documents);
    if (isSupabaseBackend()) {
      const result = await supabaseSignIn(parsed.data.email, parsed.data.password);
      if (!result.ok) {
        console.warn("[LensMarket] Shop registered but sign-in failed:", {
          userId,
          reason: result.error,
        });
        return { ok: true, message: "Shop account created. Please sign in.", redirectTo: "/login" };
      }
    } else {
      await startLocalSession(userId);
    }
    try {
      await touchLastLogin(userId);
    } catch (error) {
      // The account already exists; do not report a failed registration for this.
      console.warn("[LensMarket] Could not update last_login_at after registration:", error);
    }
    return {
      ok: true,
      message: "Shop account created. Your documents are pending administrator review.",
      redirectTo: "/seller",
    };
  } catch (error) {
    if (error instanceof ServiceError) return failureState(error);
    return failureState(
      error,
      "We could not create your shop account right now. Please try again.",
      "registerShop",
    );
  }
}
