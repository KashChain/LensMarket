import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getLocalAuthSecret, isSupabaseBackend } from "./backend";
import { hmacHex, safeEqual } from "./crypto";
import { buildSessionUser } from "./services/users";
import { withStore } from "./store";
import { createSupabaseServerClient } from "./supabase/server";
import type { SessionUser, UserRole } from "./types";

export const SESSION_COOKIE = "lm_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

interface LocalSessionPayload {
  uid: string;
  exp: number;
}

function signPayload(payload: string): string {
  return hmacHex(getLocalAuthSecret(), payload);
}

function encodeLocalSession(userId: string): string {
  const payload: LocalSessionPayload = {
    uid: userId,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${encoded}.${signPayload(encoded)}`;
}

function decodeLocalSession(value: string | undefined): LocalSessionPayload | null {
  if (!value) return null;
  const separator = value.lastIndexOf(".");
  if (separator <= 0) return null;
  const encoded = value.slice(0, separator);
  const signature = value.slice(separator + 1);
  if (!safeEqual(signature, signPayload(encoded))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as LocalSessionPayload;
    if (typeof parsed.uid !== "string" || typeof parsed.exp !== "number") return null;
    if (parsed.exp * 1000 <= Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Reads the current session user, or null when signed out / suspended. */
export async function getSessionUser(): Promise<SessionUser | null> {
  if (isSupabaseBackend()) {
    try {
      const supabase = await createSupabaseServerClient();
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) return null;
      const userId = data.user.id;
      return await withStore(async (store) => {
        const session = await buildSessionUser(store, userId);
        return session && session.status === "active" ? session : null;
      });
    } catch (error) {
      console.warn("[LensMarket] Could not resolve Supabase session:", (error as Error).message);
      return null;
    }
  }

  try {
    const cookieStore = await cookies();
    const payload = decodeLocalSession(cookieStore.get(SESSION_COOKIE)?.value);
    if (!payload) return null;
    return await withStore(async (store) => {
      const session = await buildSessionUser(store, payload.uid);
      return session && session.status === "active" ? session : null;
    });
  } catch {
    return null;
  }
}

export async function requireSessionUser(nextPath?: string): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    redirect(nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : "/login");
  }
  return user;
}

export async function requireRoleUser(roles: UserRole[], nextPath?: string): Promise<SessionUser> {
  const user = await requireSessionUser(nextPath);
  if (!user || !roles.includes(user.role)) {
    redirect(user?.role === "admin" ? "/admin" : "/dashboard");
  }
  return user;
}

/* ----------------------------- Local driver ------------------------------ */

/** Sets the signed local session cookie. Only call from a Server Action or Route Handler. */
export async function startLocalSession(userId: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, encodeLocalSession(userId), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function endLocalSession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

/* ---------------------------- Supabase driver ---------------------------- */

export async function supabaseSignIn(
  email: string,
  password: string,
): Promise<{ ok: true; userId: string } | { ok: false; error: string }> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.user) {
      return { ok: false, error: error?.message ?? "Could not sign in." };
    }
    return { ok: true, userId: data.user.id };
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
}

export async function supabaseSignOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
}
