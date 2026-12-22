import { randomBytes } from "node:crypto";
import { isProductionRuntime } from "./env";
import type { CkbNetwork } from "./types";

export type BackendKind = "supabase" | "local";
export type AnchorMode = "live" | "simulated" | "off";
export type MpesaMode = "daraja" | "simulation" | "unavailable";

function hasValue(value: string | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function hasSupabaseEnv(): boolean {
  return (
    hasValue(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
    hasValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) &&
    hasValue(process.env.SUPABASE_SERVICE_ROLE_KEY)
  );
}

export function getBackendKind(): BackendKind {
  const configured = process.env.LENSMARKET_BACKEND?.toLowerCase();
  if (configured === "local") return "local";
  if (configured === "supabase") {
    if (!hasSupabaseEnv()) {
      throw new Error(
        "LENSMARKET_BACKEND=supabase requires NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY.",
      );
    }
    return "supabase";
  }
  return hasSupabaseEnv() ? "supabase" : "local";
}

export function isSupabaseBackend(): boolean {
  return getBackendKind() === "supabase";
}

export function isLocalBackend(): boolean {
  return getBackendKind() === "local";
}

/**
 * Payment simulation is a development-only affordance. It is disabled in
 * production regardless of flags and must be enabled explicitly with
 * PAYMENT_SIMULATION_MODE=true in development. Every simulated payment is
 * permanently flagged `environment = simulation`.
 */
export function isPaymentSimulationAllowed(): boolean {
  if (isProductionRuntime()) return false;
  const flag = process.env.PAYMENT_SIMULATION_MODE?.trim().toLowerCase();
  return flag === "true" || flag === "1" || flag === "on";
}

/**
 * Demo accounts and the demo credentials panel are only available in
 * development with the local driver. They are always off in production and
 * whenever Supabase is the active backend.
 */
export function isDemoModeAllowed(): boolean {
  if (isProductionRuntime()) return false;
  const flag = process.env.LENSMARKET_DEMO_MODE?.trim().toLowerCase();
  if (flag === "false" || flag === "0" || flag === "off") return false;
  if (flag === "true" || flag === "1" || flag === "on") return true;
  return isLocalBackend();
}

export function getCkbNetwork(): CkbNetwork {
  return process.env.CKB_NETWORK?.toLowerCase() === "mainnet" ? "mainnet" : "testnet";
}

export function getCkbKesRate(): number {
  const parsed = Number(process.env.CKB_KES_RATE ?? "50");
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 50;
}

export function getAnchorMode(): AnchorMode {
  const explicit = process.env.CKB_ANCHOR_MODE?.toLowerCase();
  const key = process.env.CKB_ANCHOR_PRIVATE_KEY?.trim();
  const enabled = process.env.CKB_ANCHOR_ENABLED?.toLowerCase() !== "false";

  if (explicit === "off") return "off";
  if (key && enabled && /^(0x)?[0-9a-fA-F]{64}$/.test(key) && explicit !== "simulated") {
    return "live";
  }
  if (explicit === "simulated") return "simulated";
  if (explicit === "live") {
    throw new Error("CKB_ANCHOR_MODE=live requires a 32-byte hex CKB_ANCHOR_PRIVATE_KEY.");
  }
  // Local development: use a clearly labelled simulation unless switched off.
  if (isLocalBackend() && isPaymentSimulationAllowed()) return "simulated";
  return "off";
}

export function hasAnchorKey(): boolean {
  const key = process.env.CKB_ANCHOR_PRIVATE_KEY?.trim();
  return Boolean(key && /^(0x)?[0-9a-fA-F]{64}$/.test(key));
}

export function hasMpesaEnv(): boolean {
  return (
    hasValue(process.env.MPESA_CONSUMER_KEY) &&
    hasValue(process.env.MPESA_CONSUMER_SECRET) &&
    hasValue(process.env.MPESA_SHORTCODE) &&
    hasValue(process.env.MPESA_PASSKEY) &&
    hasValue(process.env.MPESA_CALLBACK_SECRET)
  );
}

export function getMpesaMode(): MpesaMode {
  if (hasMpesaEnv()) return "daraja";
  return isPaymentSimulationAllowed() ? "simulation" : "unavailable";
}

export function getMpesaBaseUrl(): string {
  return process.env.MPESA_ENVIRONMENT?.toLowerCase() === "production"
    ? "https://api.safaricom.co.ke"
    : "https://sandbox.safaricom.co.ke";
}

export function getAppUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
  if (vercel) return `https://${vercel.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  return "http://localhost:3000";
}

/**
 * Auth signing secret for the local driver. Supabase Auth manages its own
 * secrets. Production requires a strong AUTH_SECRET and fails closed if it is
 * missing. Development without AUTH_SECRET uses an ephemeral per-process
 * secret instead of a hardcoded fallback.
 */
let ephemeralDevelopmentSecret: string | null = null;

export function getLocalAuthSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim();
  if (secret && secret.length >= 32) return secret;
  if (isProductionRuntime()) {
    throw new Error(
      "AUTH_SECRET must be set to a strong secret of at least 32 characters in production.",
    );
  }
  if (secret) {
    console.warn(
      "[LensMarket] AUTH_SECRET is shorter than 32 characters; use a stronger secret outside development.",
    );
    return secret;
  }
  if (!ephemeralDevelopmentSecret) {
    ephemeralDevelopmentSecret = randomBytes(32).toString("hex");
  }
  console.warn(
    "[LensMarket] AUTH_SECRET is not set; using an ephemeral development secret. Sessions reset when the server restarts.",
  );
  return ephemeralDevelopmentSecret;
}

export function getRuntimeModeSummary() {
  const backend = getBackendKind();
  const mpesa = getMpesaMode();
  const ckbNetwork = getCkbNetwork();
  const anchor = getAnchorMode();
  return {
    backend,
    mpesaMode: mpesa,
    ckbNetwork,
    anchorMode: anchor,
    paymentSimulation: isPaymentSimulationAllowed(),
    ckbKesRate: getCkbKesRate(),
    isLocalDemoData: backend === "local",
  };
}
