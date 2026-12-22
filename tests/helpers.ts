import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** Runs a test with temporary local data directory and isolated env vars. */
export async function withTempStore<T>(
  fn: () => Promise<T>,
  overrides: Record<string, string | undefined> = {},
): Promise<T> {
  const previousEnv = { ...process.env };
  const dir = mkdtempSync(path.join(tmpdir(), "lensmarket-test-"));
  const defaults: Record<string, string | undefined> = {
    LENSMARKET_DATA_DIR: dir,
    LENSMARKET_BACKEND: "local",
    NODE_ENV: "test",
    VERCEL_ENV: undefined,
    AUTH_SECRET: "test-secret-000000000000000000000000000000000000000000000000000000",
    PAYMENT_SIMULATION_MODE: "false",
    LENSMARKET_DEMO_MODE: "false",
    CKB_NETWORK: "testnet",
    CKB_ANCHOR_MODE: "off",
    CKB_ANCHOR_PRIVATE_KEY: undefined,
    CKB_ANCHOR_ENABLED: "false",
    MPESA_CONSUMER_KEY: undefined,
    MPESA_CONSUMER_SECRET: undefined,
    MPESA_SHORTCODE: undefined,
    MPESA_PASSKEY: undefined,
    MPESA_CALLBACK_SECRET: undefined,
    MPESA_CALLBACK_ALLOWED_IPS: undefined,
    ...overrides,
  };
  for (const [key, value] of Object.entries(defaults)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  const { resetLocalCache } = await import("../src/lib/store/local");
  await resetLocalCache();
  try {
    return await fn();
  } finally {
    await resetLocalCache();
    for (const key of Object.keys(process.env)) {
      if (!(key in previousEnv)) delete process.env[key];
    }
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Temporarily overrides env vars for a synchronous or async test. */
export async function withEnv<T>(
  overrides: Record<string, string | undefined>,
  fn: () => Promise<T> | T,
): Promise<T> {
  const previous: Record<string, string | undefined> = {};
  for (const key of Object.keys(overrides)) previous[key] = process.env[key];
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return await fn();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}
