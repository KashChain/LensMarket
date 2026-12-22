import Image from "next/image";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ShieldCheck, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ProductImageRow } from "@/lib/types";

export function ProductImage({
  src,
  alt,
  className,
  sizes = "(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw",
  priority = false,
}: {
  src: string | null | undefined;
  alt: string;
  className?: string;
  sizes?: string;
  priority?: boolean;
}) {
  if (!src) {
    return (
      <div className={cn("flex items-center justify-center bg-paper-warm text-ink/30", className)}>
        <span className="eyebrow">No photo</span>
      </div>
    );
  }
  return (
    <Image
      src={src}
      alt={alt}
      fill
      unoptimized
      priority={priority}
      sizes={sizes}
      className={cn("object-cover", className)}
    />
  );
}

export function firstImage(images: ProductImageRow[] | undefined | null): ProductImageRow | null {
  if (!images || images.length === 0) return null;
  return [...images].sort((a, b) => a.display_order - b.display_order)[0] ?? null;
}

export function StarRating({
  rating,
  size = 14,
  showValue = false,
  className,
}: {
  rating: number;
  size?: number;
  showValue?: boolean;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} aria-label={`${rating.toFixed(1)} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((value) => (
        <Star
          key={value}
          width={size}
          height={size}
          className={cn(
            value <= Math.round(rating) ? "fill-brand text-brand" : "fill-transparent text-line",
          )}
          strokeWidth={1.8}
        />
      ))}
      {showValue ? (
        <span className="ml-1 text-xs font-medium text-ink/60">{rating > 0 ? rating.toFixed(1) : "New"}</span>
      ) : null}
    </span>
  );
}

export function VerifiedBadge({
  verified,
  label,
  className,
}: {
  verified: boolean;
  label?: string;
  className?: string;
}) {
  if (!verified) {
    return (
      <span className={cn("inline-flex items-center gap-1 rounded-full border border-line bg-white/70 px-2 py-0.5 text-[11px] font-medium text-ink/55", className)}>
        {label ?? "Not verified"}
      </span>
    );
  }
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800",
        className,
      )}
    >
      <ShieldCheck width={12} height={12} />
      {label ?? "Verified"}
    </span>
  );
}

export function Pill({
  children,
  tone = "neutral",
  className,
}: {
  children: React.ReactNode;
  tone?: "neutral" | "brand" | "success" | "danger" | "info" | "violet" | "dark";
  className?: string;
}) {
  const tones: Record<string, string> = {
    neutral: "border-line bg-paper text-ink/70",
    brand: "border-amber-200 bg-amber-50 text-amber-800",
    success: "border-emerald-200 bg-emerald-50 text-emerald-800",
    danger: "border-red-200 bg-red-50 text-red-800",
    info: "border-sky-200 bg-sky-50 text-sky-800",
    violet: "border-violet-200 bg-violet-50 text-violet-800",
    dark: "border-line-dark bg-ink text-white",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap",
        tones[tone] ?? tones.neutral,
        className,
      )}
    >
      {children}
    </span>
  );
}

export function StatusBadge({ label, tone, className }: { label: string; tone?: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap",
        tone ?? "border-line bg-paper text-ink/70",
        className,
      )}
    >
      {label}
    </span>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  action,
  light = false,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
  light?: boolean;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-2xl">
        {eyebrow ? <p className={cn("eyebrow mb-2", light ? "text-brand" : "text-brand-strong")}>{eyebrow}</p> : null}
        <h2 className={cn("text-2xl font-extrabold tracking-tight sm:text-3xl", light ? "text-white" : "text-ink")}>{title}</h2>
        {description ? <p className={cn("mt-2 text-sm leading-relaxed", light ? "text-white/65" : "text-ink/60")}>{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("card flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      <div className="mb-3 h-10 w-10 rounded-full bg-paper-warm" />
      <h3 className="text-lg font-bold text-ink">{title}</h3>
      {description ? <p className="mt-1 max-w-md text-sm text-ink/60">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function Pagination({
  page,
  totalPages,
  basePath,
  params = {},
}: {
  page: number;
  totalPages: number;
  basePath: string;
  params?: Record<string, string | undefined>;
}) {
  if (totalPages <= 1) return null;
  const hrefFor = (target: number) => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value && key !== "page") search.set(key, value);
    }
    if (target > 1) search.set("page", String(target));
    const query = search.toString();
    return query ? `${basePath}?${query}` : basePath;
  };
  const pageNumbers: number[] = [];
  const start = Math.max(1, page - 2);
  const end = Math.min(totalPages, page + 2);
  for (let value = start; value <= end; value += 1) pageNumbers.push(value);

  const baseButton =
    "inline-flex h-9 min-w-9 items-center justify-center gap-1 rounded-lg border px-3 text-sm font-medium transition-colors";

  return (
    <nav className="mt-8 flex items-center justify-center gap-1.5" aria-label="Pagination">
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} className={cn(baseButton, "border-line bg-white text-ink hover:border-ink/30")}>
          <ChevronLeft width={16} height={16} /> Prev
        </Link>
      ) : (
        <span className={cn(baseButton, "border-line/60 bg-transparent text-ink/25")}>
          <ChevronLeft width={16} height={16} /> Prev
        </span>
      )}
      {start > 1 ? <span className="px-1 text-ink/40">…</span> : null}
      {pageNumbers.map((value) => (
        <Link
          key={value}
          href={hrefFor(value)}
          aria-current={value === page ? "page" : undefined}
          className={cn(
            baseButton,
            value === page
              ? "border-ink bg-ink text-white"
              : "border-line bg-white text-ink hover:border-ink/30",
          )}
        >
          {value}
        </Link>
      ))}
      {end < totalPages ? <span className="px-1 text-ink/40">…</span> : null}
      {page < totalPages ? (
        <Link href={hrefFor(page + 1)} className={cn(baseButton, "border-line bg-white text-ink hover:border-ink/30")}>
          Next <ChevronRight width={16} height={16} />
        </Link>
      ) : (
        <span className={cn(baseButton, "border-line/60 bg-transparent text-ink/25")}>
          Next <ChevronRight width={16} height={16} />
        </span>
      )}
    </nav>
  );
}

export function Avatar({
  name,
  src,
  size = 40,
  className,
}: {
  name: string;
  src?: string | null;
  size?: number;
  className?: string;
}) {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  if (src) {
    return (
      <span
        className={cn("relative inline-block shrink-0 overflow-hidden rounded-full bg-paper-warm", className)}
        style={{ width: size, height: size }}
      >
        <Image src={src} alt={name} fill unoptimized className="object-cover" sizes={`${size}px`} />
      </span>
    );
  }
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full bg-ink font-display text-sm font-bold text-brand",
        className,
      )}
      style={{ width: size, height: size, fontSize: Math.max(11, size * 0.36) }}
      aria-hidden
    >
      {letters || "LM"}
    </span>
  );
}
