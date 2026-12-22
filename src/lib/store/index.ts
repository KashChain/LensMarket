import { isSupabaseBackend } from "../backend";
import type { DataStore } from "./types";

export type { DataStore, RowOf, TableName } from "./types";
export { getDataDir, getUploadsDir } from "../paths";

/**
 * Runs a unit of work against the configured backend (Supabase when all
 * credentials are present, otherwise the local JSON development driver).
 * Server-side only.
 */
export async function withStore<T>(fn: (store: DataStore) => Promise<T>): Promise<T> {
  if (isSupabaseBackend()) {
    const { withSupabaseStore } = await import("./supabase");
    return withSupabaseStore(fn);
  }
  const { withLocalStore } = await import("./local");
  return withLocalStore(fn);
}
