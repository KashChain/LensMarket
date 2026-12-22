import { createAdminClient } from "../supabase/admin";
import type { LocalDatabase } from "../types";
import { primaryKeyColumn, type DataStore, type RowOf, type TableName } from "./types";

const PAGE_SIZE = 1000;

/**
 * Supabase-backed store using the service-role client. Each unit of work gets
 * its own read cache; writes go straight to Postgres and also update the cache.
 *
 * Reads fetch whole tables and services filter in application code. That keeps
 * both drivers behaviourally identical; for very large datasets the read
 * helpers can be pushed down into SQL without touching the UI.
 */
export async function withSupabaseStore<T>(fn: (store: DataStore) => Promise<T>): Promise<T> {
  const client = createAdminClient();
  const cache = new Map<TableName, Array<Record<string, unknown>>>();

  async function loadTable(table: TableName): Promise<Array<Record<string, unknown>>> {
    const cached = cache.get(table);
    if (cached) return cached;
    const rows: Array<Record<string, unknown>> = [];
    let from = 0;
    for (;;) {
      const { data, error } = await client
        .from(table)
        .select("*")
        .range(from, from + PAGE_SIZE - 1);
      if (error) {
        throw new Error(`Supabase read failed for ${table}: ${error.message}`);
      }
      const page = (data ?? []) as Array<Record<string, unknown>>;
      rows.push(...page);
      if (page.length < PAGE_SIZE) break;
      from += PAGE_SIZE;
    }
    cache.set(table, rows);
    return rows;
  }

  const store: DataStore = {
    async all<T extends TableName>(table: T): Promise<LocalDatabase[T]> {
      const rows = await loadTable(table);
      return rows as unknown as LocalDatabase[T];
    },
    async get<T extends TableName>(table: T, id: string): Promise<RowOf<T> | null> {
      const rows = await loadTable(table);
      const key = primaryKeyColumn(table);
      const row = rows.find((item) => item[key] === id);
      return (row ?? null) as RowOf<T> | null;
    },
    async insert<T extends TableName>(table: T, row: RowOf<T>): Promise<RowOf<T>> {
      const { data, error } = await client
        .from(table)
        .insert(row as never)
        .select("*")
        .single();
      if (error) throw new Error(`Supabase insert failed for ${table}: ${error.message}`);
      const inserted = data as unknown as Record<string, unknown>;
      const rows = await loadTable(table);
      rows.push(inserted);
      return inserted as unknown as RowOf<T>;
    },
    async insertMany<T extends TableName>(table: T, rowsToInsert: LocalDatabase[T]): Promise<void> {
      if (rowsToInsert.length === 0) return;
      const rows = await loadTable(table);
      for (let i = 0; i < rowsToInsert.length; i += 500) {
        const chunk = rowsToInsert.slice(i, i + 500);
        const { data, error } = await client
          .from(table)
          .insert(chunk as never)
          .select("*");
        if (error) throw new Error(`Supabase bulk insert failed for ${table}: ${error.message}`);
        rows.push(...((data ?? []) as Array<Record<string, unknown>>));
      }
    },
    async update<T extends TableName>(
      table: T,
      id: string,
      patch: Partial<RowOf<T>>,
    ): Promise<RowOf<T> | null> {
      const key = primaryKeyColumn(table);
      const patchRecord = patch as Record<string, unknown>;
      if (key in patchRecord && patchRecord[key] !== id) {
        throw new Error(`Cannot change primary key ${key} in ${table}.`);
      }
      const { data, error } = await client
        .from(table)
        .update(patch as never)
        .eq(key, id)
        .select("*")
        .maybeSingle();
      if (error) throw new Error(`Supabase update failed for ${table}: ${error.message}`);
      const rows = await loadTable(table);
      const index = rows.findIndex((item) => item[key] === id);
      if (!data) return null;
      const updated = data as unknown as Record<string, unknown>;
      if (index !== -1) rows[index] = updated;
      return updated as unknown as RowOf<T>;
    },
    async remove<T extends TableName>(table: T, id: string): Promise<void> {
      const key = primaryKeyColumn(table);
      const { error } = await client.from(table).delete().eq(key, id);
      if (error) throw new Error(`Supabase delete failed for ${table}: ${error.message}`);
      const rows = await loadTable(table);
      const index = rows.findIndex((item) => item[key] === id);
      if (index !== -1) rows.splice(index, 1);
    },
  };

  return fn(store);
}
