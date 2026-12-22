import path from "node:path";

/** Root folder for the local development driver's JSON database and uploads. */
export function getDataDir(): string {
  const configured = process.env.LENSMARKET_DATA_DIR?.trim();
  return configured ? path.resolve(configured) : path.join(process.cwd(), ".data");
}

export function getUploadsDir(): string {
  return path.join(getDataDir(), "uploads");
}
