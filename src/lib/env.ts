/**
 * Server-side environment validation for LensMarket.
 *
 * Nothing in this module reads or exposes secret values to the client. Only
 * variable names and human-readable problems are returned.
 */

function hasValue(value: string | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export type EnvIssueSeverity = "error" | "warning";

export interface EnvIssue {
  key: string;
  message: string;
  severity: EnvIssueSeverity;
}

/** True when the app is running as a production deployment (not `next dev`). */
export function isProductionRuntime(): boolean {
  return process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
}

/**
 * True while Next.js is building the app. Startup configuration checks must
 * not run during `next build`, because production secrets are intentionally
 * absent from build environments such as CI and preview builds.
 */
export function isBuildPhase(): boolean {
  return process.env.NEXT_PHASE === "phase-production-build" || process.env.npm_lifecycle_event === "build";
}

const MPESA_VARIABLES = [
  "MPESA_CONSUMER_KEY",
  "MPESA_CONSUMER_SECRET",
  "MPESA_SHORTCODE",
  "MPESA_PASSKEY",
  "MPESA_CALLBACK_SECRET",
] as const;

const SIMULATION_TRUE = new Set(["true", "1", "on"]);

export function isTruthyFlag(value: string | undefined): boolean {
  return SIMULATION_TRUE.has((value ?? "").trim().toLowerCase());
}

/**
 * Validates required and optional environment variables. Returns every issue
 * instead of stopping at the first one, so operators can fix them together.
 */
export function validateEnv(options: { production?: boolean } = {}): EnvIssue[] {
  const issues: EnvIssue[] = [];
  const production = options.production ?? isProductionRuntime();
  const add = (key: string, message: string, severity: EnvIssueSeverity = "error") => {
    issues.push({ key, message, severity });
  };

  /* ------------------------------ Auth secret ----------------------------- */
  const authSecret = process.env.AUTH_SECRET?.trim();
  if (production) {
    if (!authSecret || authSecret.length < 32) {
      add(
        "AUTH_SECRET",
        "AUTH_SECRET must be set to a strong secret of at least 32 characters in production.",
      );
    }
  } else if (!authSecret) {
    add(
      "AUTH_SECRET",
      "AUTH_SECRET is not set; development uses an ephemeral secret so sessions reset on restart.",
      "warning",
    );
  }

  /* ------------------------------- Backend -------------------------------- */
  const backendRaw = process.env.LENSMARKET_BACKEND?.trim().toLowerCase();
  if (backendRaw && backendRaw !== "local" && backendRaw !== "supabase") {
    add("LENSMARKET_BACKEND", 'LENSMARKET_BACKEND must be either "local" or "supabase".');
  }
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const hasSupabaseConfig = Boolean(supabaseUrl && anonKey && serviceKey);

  if (production && backendRaw !== "supabase") {
    add(
      "LENSMARKET_BACKEND",
      'LENSMARKET_BACKEND must be set to "supabase" in production. The local JSON driver is for development only.',
    );
  }

  const usesSupabase = backendRaw === "supabase" || (!backendRaw && hasSupabaseConfig);
  if (usesSupabase) {
    if (!supabaseUrl) {
      add("NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL is required when using Supabase.");
    } else if (!/^https:\/\/[^\s]+$/i.test(supabaseUrl)) {
      add("NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL must be a valid https URL.");
    }
    if (!anonKey) {
      add("NEXT_PUBLIC_SUPABASE_ANON_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY is required when using Supabase.");
    }
    if (!serviceKey) {
      add("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SERVICE_ROLE_KEY is required when using Supabase.");
    } else if (anonKey && serviceKey === anonKey) {
      add(
        "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_SERVICE_ROLE_KEY must not equal the public anon key.",
      );
    }
  }

  /* ----------------------------- Payment flags ---------------------------- */
  const simulationFlag = process.env.PAYMENT_SIMULATION_MODE?.trim().toLowerCase();
  if (simulationFlag && !["true", "false", "1", "0", "on", "off"].includes(simulationFlag)) {
    add(
      "PAYMENT_SIMULATION_MODE",
      'PAYMENT_SIMULATION_MODE must be "true" or "false".',
    );
  }
  if (production && isTruthyFlag(simulationFlag)) {
    add(
      "PAYMENT_SIMULATION_MODE",
      "Payment simulation must not be enabled in production. Set PAYMENT_SIMULATION_MODE=false or leave it unset.",
    );
  }
  if (production && isTruthyFlag(process.env.LENSMARKET_DEMO_MODE)) {
    add("LENSMARKET_DEMO_MODE", "Demo mode must not be enabled in production.");
  }

  /* -------------------------------- CKB ----------------------------------- */
  const ckbNetwork = process.env.CKB_NETWORK?.trim().toLowerCase();
  if (ckbNetwork && ckbNetwork !== "testnet" && ckbNetwork !== "mainnet") {
    add("CKB_NETWORK", 'CKB_NETWORK must be "testnet" or "mainnet".');
  }
  const ckbRate = process.env.CKB_KES_RATE?.trim();
  if (ckbRate) {
    const parsed = Number(ckbRate);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      add("CKB_KES_RATE", "CKB_KES_RATE must be a positive number.");
    }
  }
  const anchorMode = process.env.CKB_ANCHOR_MODE?.trim().toLowerCase();
  if (anchorMode && !["off", "simulated", "live"].includes(anchorMode)) {
    add("CKB_ANCHOR_MODE", 'CKB_ANCHOR_MODE must be "off", "simulated" or "live".');
  }
  if (production && anchorMode === "simulated") {
    add("CKB_ANCHOR_MODE", "Simulated CKB anchoring must not be enabled in production.");
  }
  const anchorKey = process.env.CKB_ANCHOR_PRIVATE_KEY?.trim();
  if (anchorKey && !/^(0x)?[0-9a-fA-F]{64}$/.test(anchorKey)) {
    add("CKB_ANCHOR_PRIVATE_KEY", "CKB_ANCHOR_PRIVATE_KEY must be a 32-byte hex private key.");
  }
  if (anchorMode === "live" && !anchorKey) {
    add("CKB_ANCHOR_PRIVATE_KEY", "CKB_ANCHOR_MODE=live requires CKB_ANCHOR_PRIVATE_KEY.");
  }

  /* ------------------------------- M-Pesa --------------------------------- */
  const mpesaSet = MPESA_VARIABLES.filter((key) => hasValue(process.env[key]));
  if (mpesaSet.length > 0 && mpesaSet.length < MPESA_VARIABLES.length) {
    add(
      "MPESA_*",
      "MPESA_CONSUMER_KEY, MPESA_CONSUMER_SECRET, MPESA_SHORTCODE, MPESA_PASSKEY and MPESA_CALLBACK_SECRET must all be set together.",
    );
  }
  const mpesaEnv = process.env.MPESA_ENVIRONMENT?.trim().toLowerCase();
  if (mpesaEnv && mpesaEnv !== "sandbox" && mpesaEnv !== "production") {
    add("MPESA_ENVIRONMENT", 'MPESA_ENVIRONMENT must be "sandbox" or "production".');
  }
  const callbackSecret = process.env.MPESA_CALLBACK_SECRET?.trim();
  if (production && callbackSecret && callbackSecret.length < 24) {
    add(
      "MPESA_CALLBACK_SECRET",
      "MPESA_CALLBACK_SECRET should be at least 24 characters in production.",
    );
  }
  if (production && mpesaSet.length === 0) {
    add(
      "MPESA_*",
      "M-Pesa Daraja is not configured; M-Pesa payments will be unavailable in production.",
      "warning",
    );
  }
  const callbackIps = process.env.MPESA_CALLBACK_ALLOWED_IPS?.trim();
  if (callbackIps) {
    const entries = callbackIps.split(",").map((entry) => entry.trim()).filter(Boolean);
    if (entries.length === 0) {
      add("MPESA_CALLBACK_ALLOWED_IPS", "MPESA_CALLBACK_ALLOWED_IPS is set but empty.");
    }
  }

  /* ------------------------------- App URL -------------------------------- */
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (appUrl && !/^https?:\/\/[^\s]+$/i.test(appUrl)) {
    add("NEXT_PUBLIC_APP_URL", "NEXT_PUBLIC_APP_URL must be a valid http(s) URL.");
  }

  return issues;
}

export function getEnvErrors(): EnvIssue[] {
  return validateEnv().filter((issue) => issue.severity === "error");
}

/** Throws a descriptive error when required configuration is missing. */
export function assertValidRuntimeEnv(): void {
  if (isBuildPhase()) return;
  const errors = getEnvErrors();
  if (errors.length > 0) {
    throw new Error(
      "Invalid LensMarket configuration:\n" +
        errors.map((issue) => `- ${issue.key}: ${issue.message}`).join("\n"),
    );
  }
}
