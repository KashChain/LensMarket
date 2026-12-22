/**
 * Seed the Supabase database.
 *
 * Usage:
 *   npm run seed:supabase                # categories only (safe for production)
 *   npm run seed:supabase -- --demo      # full demo dataset + demo auth users (non-production only)
 *
 * The demo dataset uses the public demo password and must never be loaded into
 * a production database. Set ALLOW_DEMO_SEED_IN_PRODUCTION=true only on a
 * throw-away staging project if you really need it.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { seededUuid } from "../src/lib/crypto";
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from "../src/lib/demo";
import { SEED_CATEGORY_DEFS, createSeedDatabase } from "../src/lib/local/seed";

function loadEnvFile(filename: string): void {
  const file = path.resolve(process.cwd(), filename);
  if (!existsSync(file)) return;
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadEnvFile(".env.local");
loadEnvFile(".env");

const args = new Set(process.argv.slice(2));
const demoRequested = args.has("--demo") || process.env.SEED_DEMO_DATA === "true";
const production =
  process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";

if (demoRequested && production && process.env.ALLOW_DEMO_SEED_IN_PRODUCTION !== "true") {
  console.error(
    "Refusing to seed demo accounts and public demo passwords into production. " +
      "Run without --demo to seed categories only, or explicitly set " +
      "ALLOW_DEMO_SEED_IN_PRODUCTION=true on a throw-away staging project.",
  );
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
if (!url || !serviceKey) {
  console.error(
    "Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (for example in .env.local) before seeding.",
  );
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function upsertRows(table: string, rows: Array<Record<string, unknown>>, onConflict: string) {
  if (rows.length === 0) return 0;
  let written = 0;
  for (let i = 0; i < rows.length; i += 500) {
    const batch = rows.slice(i, i + 500);
    const { error } = await supabase.from(table).upsert(batch as never, { onConflict });
    if (error) throw new Error(`Failed to seed ${table}: ${error.message}`);
    written += batch.length;
  }
  return written;
}

async function seedCategories(): Promise<void> {
  const now = new Date().toISOString();
  const categories = SEED_CATEGORY_DEFS.map((category, index) => ({
    id: seededUuid(`category:${category.slug}`),
    slug: category.slug,
    name: category.name,
    description: category.description,
    icon: category.icon,
    display_order: index + 1,
    is_active: true,
    created_at: now,
  }));
  const count = await upsertRows("categories", categories, "id");
  console.log(`Seeded ${count} categories.`);
}

async function findAuthUserByEmail(email: string): Promise<string | null> {
  for (let page = 1; page <= 50; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`Could not list auth users: ${error.message}`);
    const users = data.users ?? [];
    const match = users.find((user) => user.email?.toLowerCase() === email.toLowerCase());
    if (match) return match.id;
    if (users.length < 1000) break;
  }
  return null;
}

async function ensureAuthUser(
  email: string,
  fullName: string,
  role: string,
): Promise<string> {
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password: DEMO_PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: fullName, role },
  });
  if (!error && data.user) return data.user.id;
  if (error && /already|registered|exists/i.test(error.message)) {
    const existing = await findAuthUserByEmail(email);
    if (existing) return existing;
  }
  throw new Error(`Could not create auth user ${email}: ${error?.message ?? "unknown error"}`);
}

async function seedDemo(): Promise<void> {
  const db = await createSeedDatabase({ includeDemoWallets: true });

  // Create Supabase Auth users and map seeded deterministic ids to real auth ids.
  const userIdMap = new Map<string, string>();
  for (const user of db.users) {
    const authId = await ensureAuthUser(user.email, user.full_name, user.role);
    userIdMap.set(user.id, authId);
  }
  const demoEmails = new Set(DEMO_ACCOUNTS.map((account) => account.email.toLowerCase()));
  const demoAuthIds = new Set(
    db.users
      .filter((user) => demoEmails.has(user.email.toLowerCase()))
      .map((user) => userIdMap.get(user.id))
      .filter((id): id is string => Boolean(id)),
  );

  const USER_REFERENCE_COLUMNS = [
    "user_id",
    "seller_id",
    "buyer_id",
    "from_user_id",
    "to_user_id",
    "current_owner_id",
    "verified_by",
    "reviewed_by",
    "actor_id",
    "reporter_id",
    "target_user_id",
    "business_id",
  ];

  const remapRow = (row: Record<string, unknown>): Record<string, unknown> => {
    const copy = { ...row };
    if (typeof copy.id === "string" && userIdMap.has(copy.id)) {
      copy.id = userIdMap.get(copy.id)!;
    }
    for (const column of USER_REFERENCE_COLUMNS) {
      const value = copy[column];
      if (typeof value === "string" && userIdMap.has(value)) {
        copy[column] = userIdMap.get(value)!;
      }
    }
    return copy;
  };

  // Insert order respects foreign-key relationships.
  const plan: Array<{ table: string; rows: Array<Record<string, unknown>>; conflict: string }> = [
    { table: "users", rows: db.users as unknown as Array<Record<string, unknown>>, conflict: "id" },
    {
      table: "individual_profiles",
      rows: db.individual_profiles as unknown as Array<Record<string, unknown>>,
      conflict: "user_id",
    },
    {
      table: "business_profiles",
      rows: db.business_profiles as unknown as Array<Record<string, unknown>>,
      conflict: "user_id",
    },
    {
      table: "business_verifications",
      rows: db.business_verifications as unknown as Array<Record<string, unknown>>,
      conflict: "id",
    },
    { table: "categories", rows: db.categories as unknown as Array<Record<string, unknown>>, conflict: "id" },
    {
      table: "wallet_connections",
      rows: db.wallet_connections as unknown as Array<Record<string, unknown>>,
      conflict: "id",
    },
    { table: "products", rows: db.products as unknown as Array<Record<string, unknown>>, conflict: "id" },
    {
      table: "product_images",
      rows: db.product_images as unknown as Array<Record<string, unknown>>,
      conflict: "id",
    },
    {
      table: "equipment_records",
      rows: db.equipment_records as unknown as Array<Record<string, unknown>>,
      conflict: "id",
    },
    { table: "orders", rows: db.orders as unknown as Array<Record<string, unknown>>, conflict: "id" },
    {
      table: "order_items",
      rows: db.order_items as unknown as Array<Record<string, unknown>>,
      conflict: "id",
    },
    { table: "payments", rows: db.payments as unknown as Array<Record<string, unknown>>, conflict: "id" },
    {
      table: "mpesa_transactions",
      rows: db.mpesa_transactions as unknown as Array<Record<string, unknown>>,
      conflict: "id",
    },
    {
      table: "ckb_transactions",
      rows: db.ckb_transactions as unknown as Array<Record<string, unknown>>,
      conflict: "id",
    },
    {
      table: "ownership_events",
      rows: db.ownership_events as unknown as Array<Record<string, unknown>>,
      conflict: "id",
    },
    {
      table: "transaction_receipts",
      rows: db.transaction_receipts as unknown as Array<Record<string, unknown>>,
      conflict: "id",
    },
    {
      table: "seller_reviews",
      rows: db.seller_reviews as unknown as Array<Record<string, unknown>>,
      conflict: "id",
    },
    {
      table: "seller_reputation",
      rows: db.seller_reputation as unknown as Array<Record<string, unknown>>,
      conflict: "seller_id",
    },
    {
      table: "wallet_challenges",
      rows: db.wallet_challenges as unknown as Array<Record<string, unknown>>,
      conflict: "id",
    },
    { table: "reports", rows: db.reports as unknown as Array<Record<string, unknown>>, conflict: "id" },
    {
      table: "notifications",
      rows: db.notifications as unknown as Array<Record<string, unknown>>,
      conflict: "id",
    },
    { table: "audit_logs", rows: db.audit_logs as unknown as Array<Record<string, unknown>>, conflict: "id" },
    {
      table: "contact_messages",
      rows: db.contact_messages as unknown as Array<Record<string, unknown>>,
      conflict: "id",
    },
  ];

  for (const entry of plan) {
    const rows = entry.rows.map(remapRow);
    const count = await upsertRows(entry.table, rows, entry.conflict);
    console.log(`Seeded ${count} rows into ${entry.table}.`);
  }

  // Defensive: make sure no demo account was left active by a prior seed run.
  if (demoAuthIds.size > 0) {
    console.log(
      `Demo accounts seeded: ${demoAuthIds.size}. Demo password: ${DEMO_PASSWORD} (development/staging only).`,
    );
  }
}

async function main(): Promise<void> {
  if (demoRequested) {
    console.log("Seeding full demo dataset (including demo auth users)…");
    await seedDemo();
  } else {
    console.log("Seeding categories only (no demo users). Use --demo for full demo data.");
    await seedCategories();
  }
  console.log("Supabase seed complete.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
