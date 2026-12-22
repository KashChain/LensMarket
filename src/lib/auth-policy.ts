import { isDemoAccountEmail } from "./demo";
import { isProductionRuntime } from "./env";

/**
 * Demo accounts are seeded with a public password. They must never be usable
 * on a production deployment, even if a database still contains legacy rows.
 */
export function isDemoLoginBlocked(email: string): boolean {
  return isProductionRuntime() && isDemoAccountEmail(email);
}
