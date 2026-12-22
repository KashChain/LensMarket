import { headers } from "next/headers";

/**
 * Simple fixed-window, in-process rate limiter. It protects a single Node.js
 * instance from form spam and brute-force attempts. For multi-instance
 * deployments, swap this for a shared store (e.g. Upstash Redis / Postgres).
 */
interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();
const MAX_BUCKETS = 10_000;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function checkRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  if (buckets.size > MAX_BUCKETS) {
    for (const [bucketKey, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(bucketKey);
    }
  }
  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: limit - 1, retryAfterSeconds: 0 };
  }
  existing.count += 1;
  if (existing.count > limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, remaining: limit - existing.count, retryAfterSeconds: 0 };
}

/** Best-effort client identifier for rate limiting (proxy-aware). */
export async function getRequestIp(): Promise<string> {
  try {
    const store = await headers();
    const forwarded = store.get("x-forwarded-for");
    if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
    return store.get("x-real-ip") ?? "local";
  } catch {
    return "local";
  }
}

export async function enforceRateLimit(
  action: string,
  limit: number,
  windowMs: number,
  discriminator = "",
): Promise<RateLimitResult> {
  const ip = await getRequestIp();
  return checkRateLimit(`${action}:${ip}:${discriminator}`, limit, windowMs);
}

export function rateLimitMessage(result: RateLimitResult): string {
  const minutes = Math.ceil(result.retryAfterSeconds / 60);
  return `Too many attempts. Please wait about ${minutes || 1} minute${minutes > 1 ? "s" : ""} and try again.`;
}

/** Test helper. */
export function resetRateLimits(): void {
  buckets.clear();
}
