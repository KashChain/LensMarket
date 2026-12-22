import { promises as fs } from "node:fs";
import path from "node:path";
import { getCkbNetwork } from "../backend";
import { createSeedDatabase } from "../local/seed";
import { getDataDir } from "../paths";
import type { LocalDatabase } from "../types";
import { primaryKeyColumn, type DataStore, type RowOf, type TableName } from "./types";

const SCHEMA_VERSION = 1;

const TABLE_NAMES: TableName[] = [
  "users",
  "credentials",
  "individual_profiles",
  "business_profiles",
  "business_verifications",
  "categories",
  "products",
  "product_images",
  "orders",
  "order_items",
  "payments",
  "mpesa_transactions",
  "ckb_transactions",
  "equipment_records",
  "ownership_events",
  "seller_reviews",
  "seller_reputation",
  "wallet_connections",
  "wallet_challenges",
  "transaction_receipts",
  "reports",
  "notifications",
  "audit_logs",
  "contact_messages",
];

function getDbFile(): string {
  return path.join(getDataDir(), "db.json");
}

let cache: LocalDatabase | null = null;
let queue: Promise<unknown> = Promise.resolve();

function looksLikeDatabase(value: unknown): value is LocalDatabase {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  if (candidate.schema_version !== SCHEMA_VERSION) return false;
  return TABLE_NAMES.every((name) => Array.isArray(candidate[name]));
}

async function persist(db: LocalDatabase): Promise<void> {
  const dir = getDataDir();
  await fs.mkdir(dir, { recursive: true });
  const file = getDbFile();
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(db), "utf8");
  try {
    await fs.rename(tmp, file);
  } catch {
    // Windows can refuse to rename over an existing file that another handle
    // is reading. Fall back to a copy + cleanup.
    await fs.copyFile(tmp, file);
    await fs.rm(tmp, { force: true });
  }
}

async function loadDatabase(): Promise<LocalDatabase> {
  if (cache) return cache;
  const file = getDbFile();
  try {
    const raw = await fs.readFile(file, "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (looksLikeDatabase(parsed)) {
      cache = parsed;
      return cache;
    }
    console.warn("[LensMarket] Local database schema mismatch — regenerating demo data.");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") {
      throw new Error(
        `Could not read the local database at ${file}: ${(error as Error).message}. ` +
          "Delete or fix the file, or run `npm run seed:local -- --reset`.",
      );
    }
  }
  cache = await createSeedDatabase({ includeDemoWallets: getCkbNetwork() === "testnet" });
  await persist(cache);
  return cache;
}

/** Drop the in-process cache (used by scripts/tests after resetting the file). */
export async function resetLocalCache(): Promise<void> {
  await enqueue(async () => {
    cache = null;
  });
}

function enqueue<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work, work);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/**
 * Runs `fn` inside a serialized, snapshot-isolated unit of work against the
 * local JSON database. Mutations are persisted atomically when `fn` resolves;
 * if `fn` throws, the in-memory snapshot is rolled back.
 *
 * This locking only works inside a single Node.js process. The local driver is
 * a development/demo backend and must not be used for multi-instance prod.
 */
export async function withLocalStore<T>(fn: (store: DataStore) => Promise<T>): Promise<T> {
  return enqueue(async () => {
    const db = await loadDatabase();
    const snapshot = structuredClone(db);
    let dirty = false;

    const requireTable = (table: TableName): Array<Record<string, unknown>> => {
      const rows = (db as unknown as Record<string, unknown>)[table];
      if (!Array.isArray(rows)) throw new Error(`Unknown table: ${table}`);
      return rows as Array<Record<string, unknown>>;
    };

    const store: DataStore = {
      async all<T extends TableName>(table: T): Promise<LocalDatabase[T]> {
        return requireTable(table) as unknown as LocalDatabase[T];
      },
      async get<T extends TableName>(table: T, id: string): Promise<RowOf<T> | null> {
        const key = primaryKeyColumn(table);
        const row = requireTable(table).find((item) => item[key] === id);
        return (row ?? null) as RowOf<T> | null;
      },
      async insert<T extends TableName>(table: T, row: RowOf<T>): Promise<RowOf<T>> {
        const rows = requireTable(table);
        const key = primaryKeyColumn(table);
        const keyValue = (row as unknown as Record<string, unknown>)[key];
        if (rows.some((item) => item[key] === keyValue)) {
          throw new Error(`Duplicate ${key} in ${table}: ${String(keyValue)}`);
        }
        rows.push(row as unknown as Record<string, unknown>);
        dirty = true;
        return row;
      },
      async insertMany<T extends TableName>(table: T, rowsToInsert: LocalDatabase[T]): Promise<void> {
        const rows = requireTable(table);
        rows.push(...(rowsToInsert as unknown as Array<Record<string, unknown>>));
        dirty = true;
      },
      async update<T extends TableName>(
        table: T,
        id: string,
        patch: Partial<RowOf<T>>,
      ): Promise<RowOf<T> | null> {
        const rows = requireTable(table);
        const key = primaryKeyColumn(table);
        const index = rows.findIndex((item) => item[key] === id);
        if (index === -1) return null;
        const patchRecord = patch as Record<string, unknown>;
        if (key in patchRecord && patchRecord[key] !== id) {
          throw new Error(`Cannot change primary key ${key} in ${table}.`);
        }
        rows[index] = { ...rows[index], ...patchRecord };
        dirty = true;
        return rows[index] as unknown as RowOf<T>;
      },
      async remove<T extends TableName>(table: T, id: string): Promise<void> {
        const rows = requireTable(table);
        const key = primaryKeyColumn(table);
        const index = rows.findIndex((item) => item[key] === id);
        if (index !== -1) {
          rows.splice(index, 1);
          dirty = true;
        }
      },
    };

    try {
      const result = await fn(store);
      if (dirty) await persist(db);
      return result;
    } catch (error) {
      // Roll back partial mutations so a failed operation doesn't leave the
      // in-memory database half-written.
      for (const table of TABLE_NAMES) {
        (db as unknown as Record<string, unknown>)[table] = (snapshot as unknown as Record<string, unknown>)[table];
      }
      throw error;
    }
  });
}
