import type { LocalDatabase } from "../types";

export type TableName = Exclude<keyof LocalDatabase, "schema_version">;
export type RowOf<T extends TableName> = LocalDatabase[T][number];

/**
 * Tables whose primary identifier is not the conventional `id` column.
 * Both the local JSON driver and the Supabase driver use this mapping so
 * get/update/remove address the right row.
 */
export const PRIMARY_KEY_COLUMNS: Partial<Record<TableName, string>> = {
  credentials: "user_id",
  individual_profiles: "user_id",
  business_profiles: "user_id",
  seller_reputation: "seller_id",
};

export function primaryKeyColumn(table: TableName): string {
  return PRIMARY_KEY_COLUMNS[table] ?? "id";
}

/**
 * Small data-access abstraction shared by the local JSON driver and the
 * Supabase driver. Services are written once against this interface.
 *
 * All access is server-side. The Supabase driver uses the service-role client,
 * so every service function must authorize the actor before calling it.
 */
export interface DataStore {
  all<T extends TableName>(table: T): Promise<LocalDatabase[T]>;
  get<T extends TableName>(table: T, id: string): Promise<RowOf<T> | null>;
  insert<T extends TableName>(table: T, row: RowOf<T>): Promise<RowOf<T>>;
  insertMany<T extends TableName>(table: T, rows: LocalDatabase[T]): Promise<void>;
  update<T extends TableName>(
    table: T,
    id: string,
    patch: Partial<RowOf<T>>,
  ): Promise<RowOf<T> | null>;
  remove<T extends TableName>(table: T, id: string): Promise<void>;
}
