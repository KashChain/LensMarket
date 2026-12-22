/**
 * Production environment readiness check.
 *
 * Usage:
 *   npm run check:env
 *
 * Reads .env.local / .env if present (without overriding real environment
 * variables) and validates the configuration as if NODE_ENV=production.
 * Exits non-zero when any blocking error exists. Never prints secret values.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { validateEnv } from "../src/lib/env";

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

const issues = validateEnv({ production: true });
const errors = issues.filter((issue) => issue.severity === "error");
const warnings = issues.filter((issue) => issue.severity === "warning");

for (const issue of issues) {
  const label = issue.severity === "error" ? "ERROR" : "WARN ";
  console.log(`${label} ${issue.key}: ${issue.message}`);
}

if (errors.length > 0) {
  console.error(`\nProduction configuration is NOT ready: ${errors.length} error(s), ${warnings.length} warning(s).`);
  process.exit(1);
}
console.log(`\nProduction configuration OK: 0 errors, ${warnings.length} warning(s).`);
