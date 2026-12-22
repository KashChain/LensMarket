import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatKes(amount: number | string | null | undefined): string {
  const value = Number(amount ?? 0);
  return new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);
}

/** Formats a CKB amount without floating point surprises. */
export function formatCkb(amount: string | number | null | undefined): string {
  const raw = String(amount ?? "0");
  const [whole, fraction = ""] = raw.split(".");
  const trimmed = fraction.replace(/0+$/, "").slice(0, 8);
  const withSeparators = (whole || "0").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${withSeparators}${trimmed ? `.${trimmed}` : ""}`;
}

export function formatDate(
  value: string | Date | null | undefined,
  options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" },
): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-KE", { ...options, timeZone: "Africa/Nairobi" }).format(date);
}

export function formatDateTime(value: string | Date | null | undefined): string {
  return formatDate(value, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function timeAgo(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  const seconds = Math.max(1, Math.floor((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function truncate(value: string, length: number): string {
  if (value.length <= length) return value;
  return `${value.slice(0, length - 1).trimEnd()}…`;
}

export function normalizeKenyanPhone(input: string): string | null {
  const digits = input.replace(/[^\d+]/g, "").replace(/^\+/, "");
  let normalized = digits;
  if (/^0(7|1)\d{8}$/.test(digits)) normalized = `254${digits.slice(1)}`;
  else if (/^(7|1)\d{8}$/.test(digits)) normalized = `254${digits}`;
  if (!/^254(7|1)\d{8}$/.test(normalized)) return null;
  return normalized;
}

export function formatPhone(input: string | null | undefined): string {
  if (!input) return "—";
  if (/^254(7|1)\d{8}$/.test(input)) return `+${input.slice(0, 3)} ${input.slice(3, 6)} ${input.slice(6, 9)} ${input.slice(9)}`;
  return input;
}

export function shortAddress(address: string | null | undefined, chars = 8): string {
  if (!address) return "—";
  if (address.length <= chars * 2 + 3) return address;
  return `${address.slice(0, chars)}…${address.slice(-chars)}`;
}

export function shortHash(hash: string | null | undefined, chars = 10): string {
  if (!hash) return "—";
  return `${hash.slice(0, chars)}…${hash.slice(-6)}`;
}

export function ckbToShannon(amount: string | number): bigint {
  const raw = String(amount).trim();
  if (!/^\d+(\.\d{1,8})?$/.test(raw)) {
    throw new Error("Invalid CKB amount: up to 8 decimal places are supported.");
  }
  const [whole, fraction = ""] = raw.split(".");
  return BigInt(whole) * 100_000_000n + BigInt(fraction.padEnd(8, "0"));
}

export function shannonToCkb(shannon: bigint | string): string {
  const value = typeof shannon === "string" ? BigInt(shannon) : shannon;
  const whole = value / 100_000_000n;
  const fraction = (value % 100_000_000n).toString().padStart(8, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

export function kesToCkb(kes: number, rateKesPerCkb: number): string {
  if (!Number.isFinite(rateKesPerCkb) || rateKesPerCkb <= 0) {
    throw new Error("CKB/KES rate must be a positive number.");
  }
  // Round up to 2 decimal places so the seller never receives less than the KES total.
  const ckb = Math.ceil((kes / rateKesPerCkb) * 100) / 100;
  return ckb.toFixed(2);
}
