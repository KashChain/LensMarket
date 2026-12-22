import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

/**
 * Deterministic JSON serialisation: object keys are sorted recursively so the
 * same logical record always produces the same SHA-256 hash.
 */
export function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value ?? null);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(",")}]`;
  }
  const object = value as Record<string, unknown>;
  const keys = Object.keys(object)
    .filter((key) => object[key] !== undefined)
    .sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalStringify(object[key])}`).join(",")}}`;
}

export function sha256Hex(input: string | Buffer): string {
  return createHash("sha256").update(input).digest("hex");
}

export function hashRecord(payload: unknown): string {
  return sha256Hex(canonicalStringify(payload));
}

export function newId(): string {
  return randomUUID();
}

const ID_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function randomCode(length: number): string {
  const bytes = randomBytes(length);
  let output = "";
  for (let i = 0; i < length; i += 1) {
    output += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
  }
  return output;
}

/** Public equipment identifier, e.g. LM-EQ-7K4M9X2P. */
export function newEquipmentId(): string {
  return `LM-EQ-${randomCode(8)}`;
}

/** Human-friendly order number, e.g. LM-261222-8F3K. */
export function newOrderNumber(now = new Date()): string {
  const y = String(now.getUTCFullYear()).slice(2);
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `LM-${y}${m}${d}-${randomCode(4)}`;
}

export function newReceiptNumber(now = new Date()): string {
  const y = String(now.getUTCFullYear()).slice(2);
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `LMR-${y}${m}${d}-${randomCode(6)}`;
}

export function newVerificationCode(): string {
  return `LMV-${randomCode(4)}-${randomCode(4)}`;
}

/** Deterministic UUID-shaped identifier for seeded records (safe for Postgres uuid columns). */
export function seededUuid(key: string): string {
  const hex = createHash("sha256").update(`lensmarket:${key}`).digest("hex").slice(0, 32);
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Deterministic code from an alphabet (used by seed data and tests). */
export function seededCode(key: string, length: number): string {
  const hex = createHash("sha256").update(`lensmarket-code:${key}`).digest("hex");
  let output = "";
  for (let i = 0; i < length; i += 1) {
    output += ID_ALPHABET[parseInt(hex.slice(i * 2, i * 2 + 2), 16) % ID_ALPHABET.length];
  }
  return output;
}

export function hmacHex(secret: string, value: string): string {
  return createHmac("sha256", secret).update(value).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  if (bufferA.length !== bufferB.length) return false;
  return timingSafeEqual(bufferA, bufferB);
}
