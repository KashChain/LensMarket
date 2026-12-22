import assert from "node:assert/strict";
import test from "node:test";
import { isDemoLoginBlocked } from "../src/lib/auth-policy";
import {
  getLocalAuthSecret,
  getMpesaMode,
  isDemoModeAllowed,
  isPaymentSimulationAllowed,
} from "../src/lib/backend";
import { DEMO_ACCOUNTS } from "../src/lib/demo";
import { validateEnv } from "../src/lib/env";
import { withEnv } from "./helpers";

const STRONG_SECRET = "a".repeat(40);

test("production requires a strong AUTH_SECRET and never uses the old fallback", async () => {
  await withEnv({ NODE_ENV: "production", VERCEL_ENV: undefined, AUTH_SECRET: undefined }, () => {
    assert.throws(() => getLocalAuthSecret(), /AUTH_SECRET must be set/);
  });
  await withEnv({ NODE_ENV: "production", VERCEL_ENV: undefined, AUTH_SECRET: "short-secret" }, () => {
    assert.throws(() => getLocalAuthSecret(), /AUTH_SECRET must be set/);
  });
  await withEnv({ NODE_ENV: "production", VERCEL_ENV: undefined, AUTH_SECRET: STRONG_SECRET }, () => {
    assert.equal(getLocalAuthSecret(), STRONG_SECRET);
  });
  await withEnv({ NODE_ENV: "development", VERCEL_ENV: "production", AUTH_SECRET: undefined }, () => {
    assert.throws(() => getLocalAuthSecret(), /AUTH_SECRET must be set/);
  });
});

test("development falls back to an ephemeral secret, not a hardcoded one", async () => {
  await withEnv({ NODE_ENV: "development", VERCEL_ENV: undefined, AUTH_SECRET: undefined }, () => {
    const first = getLocalAuthSecret();
    const second = getLocalAuthSecret();
    assert.equal(first, second);
    assert.equal(first.length, 64);
    assert.ok(!first.includes("change-me"));
    assert.ok(!first.includes("local-development-secret"));
  });
});

test("demo accounts are detected and blocked in production", async () => {
  assert.equal(DEMO_ACCOUNTS.length > 0, true);
  await withEnv({ NODE_ENV: "production", VERCEL_ENV: undefined }, () => {
    for (const account of DEMO_ACCOUNTS) {
      assert.equal(isDemoLoginBlocked(account.email), true, account.email);
      assert.equal(isDemoLoginBlocked(account.email.toUpperCase()), true);
    }
    assert.equal(isDemoLoginBlocked("real-owner@example.com"), false);
  });
  await withEnv({ NODE_ENV: "development", VERCEL_ENV: undefined }, () => {
    assert.equal(isDemoLoginBlocked("admin@lensmarket.co.ke"), false);
  });
});

test("demo mode is always disabled in production", async () => {
  await withEnv(
    {
      NODE_ENV: "production",
      VERCEL_ENV: undefined,
      LENSMARKET_BACKEND: "local",
      LENSMARKET_DEMO_MODE: "true",
    },
    () => {
      assert.equal(isDemoModeAllowed(), false);
    },
  );
  await withEnv(
    {
      NODE_ENV: "development",
      VERCEL_ENV: undefined,
      LENSMARKET_BACKEND: "local",
      LENSMARKET_DEMO_MODE: undefined,
      NEXT_PUBLIC_SUPABASE_URL: undefined,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined,
      SUPABASE_SERVICE_ROLE_KEY: undefined,
    },
    () => {
      assert.equal(isDemoModeAllowed(), true);
    },
  );
});

test("payment simulation is disabled in production and requires explicit dev config", async () => {
  await withEnv(
    {
      NODE_ENV: "production",
      VERCEL_ENV: undefined,
      LENSMARKET_BACKEND: "local",
      PAYMENT_SIMULATION_MODE: "true",
    },
    () => {
      assert.equal(isPaymentSimulationAllowed(), false);
    },
  );
  await withEnv(
    {
      NODE_ENV: "development",
      VERCEL_ENV: undefined,
      LENSMARKET_BACKEND: "local",
      PAYMENT_SIMULATION_MODE: undefined,
      MPESA_CONSUMER_KEY: undefined,
      MPESA_CONSUMER_SECRET: undefined,
      MPESA_SHORTCODE: undefined,
      MPESA_PASSKEY: undefined,
      MPESA_CALLBACK_SECRET: undefined,
    },
    () => {
      assert.equal(isPaymentSimulationAllowed(), false);
      assert.equal(getMpesaMode(), "unavailable");
    },
  );
  await withEnv(
    {
      NODE_ENV: "development",
      VERCEL_ENV: undefined,
      LENSMARKET_BACKEND: "local",
      PAYMENT_SIMULATION_MODE: "true",
    },
    () => {
      assert.equal(isPaymentSimulationAllowed(), true);
    },
  );
  await withEnv(
    {
      NODE_ENV: "development",
      VERCEL_ENV: undefined,
      LENSMARKET_BACKEND: "local",
      PAYMENT_SIMULATION_MODE: "false",
    },
    () => {
      assert.equal(isPaymentSimulationAllowed(), false);
    },
  );
  await withEnv(
    {
      NODE_ENV: "production",
      VERCEL_ENV: undefined,
      LENSMARKET_BACKEND: "local",
      PAYMENT_SIMULATION_MODE: "true",
      MPESA_CONSUMER_KEY: undefined,
      MPESA_CONSUMER_SECRET: undefined,
      MPESA_SHORTCODE: undefined,
      MPESA_PASSKEY: undefined,
      MPESA_CALLBACK_SECRET: undefined,
    },
    () => {
      assert.equal(getMpesaMode(), "unavailable");
    },
  );
});

test("production environment validation fails closed and accepts a complete config", async () => {
  await withEnv(
    {
      AUTH_SECRET: undefined,
      LENSMARKET_BACKEND: undefined,
      NEXT_PUBLIC_SUPABASE_URL: undefined,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined,
      SUPABASE_SERVICE_ROLE_KEY: undefined,
      PAYMENT_SIMULATION_MODE: undefined,
      CKB_ANCHOR_MODE: undefined,
      MPESA_CONSUMER_KEY: undefined,
      MPESA_CONSUMER_SECRET: undefined,
      MPESA_SHORTCODE: undefined,
      MPESA_PASSKEY: undefined,
      MPESA_CALLBACK_SECRET: undefined,
      LENSMARKET_DEMO_MODE: undefined,
    },
    () => {
      const errors = validateEnv({ production: true }).filter((i) => i.severity === "error");
      const keys = errors.map((issue) => issue.key);
      assert.ok(keys.includes("AUTH_SECRET"));
      assert.ok(keys.includes("LENSMARKET_BACKEND"));
    },
  );

  await withEnv(
    {
      AUTH_SECRET: STRONG_SECRET,
      LENSMARKET_BACKEND: "supabase",
      NEXT_PUBLIC_SUPABASE_URL: undefined,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined,
      SUPABASE_SERVICE_ROLE_KEY: undefined,
      PAYMENT_SIMULATION_MODE: undefined,
      CKB_ANCHOR_MODE: undefined,
    },
    () => {
      const errors = validateEnv({ production: true }).filter((i) => i.severity === "error");
      const keys = errors.map((issue) => issue.key);
      assert.ok(keys.includes("NEXT_PUBLIC_SUPABASE_URL"));
      assert.ok(keys.includes("NEXT_PUBLIC_SUPABASE_ANON_KEY"));
      assert.ok(keys.includes("SUPABASE_SERVICE_ROLE_KEY"));
    },
  );

  await withEnv(
    {
      AUTH_SECRET: STRONG_SECRET,
      LENSMARKET_BACKEND: "supabase",
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "service-key",
      PAYMENT_SIMULATION_MODE: "false",
      CKB_ANCHOR_MODE: "off",
      LENSMARKET_DEMO_MODE: "false",
      MPESA_CONSUMER_KEY: undefined,
      MPESA_CONSUMER_SECRET: undefined,
      MPESA_SHORTCODE: undefined,
      MPESA_PASSKEY: undefined,
      MPESA_CALLBACK_SECRET: undefined,
    },
    () => {
      const issues = validateEnv({ production: true });
      assert.deepEqual(
        issues.filter((issue) => issue.severity === "error"),
        [],
      );
      assert.ok(issues.some((issue) => issue.key === "MPESA_*" && issue.severity === "warning"));
    },
  );

  await withEnv(
    {
      AUTH_SECRET: STRONG_SECRET,
      LENSMARKET_BACKEND: "supabase",
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "service-key",
      PAYMENT_SIMULATION_MODE: "true",
      CKB_ANCHOR_MODE: "simulated",
      LENSMARKET_DEMO_MODE: "true",
    },
    () => {
      const errors = validateEnv({ production: true }).filter((i) => i.severity === "error");
      const keys = errors.map((issue) => issue.key);
      assert.ok(keys.includes("PAYMENT_SIMULATION_MODE"));
      assert.ok(keys.includes("CKB_ANCHOR_MODE"));
      assert.ok(keys.includes("LENSMARKET_DEMO_MODE"));
    },
  );
});
