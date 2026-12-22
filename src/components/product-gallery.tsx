"use client";

import { useState } from "react";
import { ImageOff } from "lucide-react";
import type { ProductImageRow } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ProductImage } from "./ui";

export function ProductGallery({ images, title }: { images: ProductImageRow[]; title: string }) {
  const [active, setActive] = useState(0);
  if (images.length === 0) {
    return (
      <div className="card flex aspect-[4/3] flex-col items-center justify-center gap-2 text-ink/35">
        <ImageOff width={28} height={28} />
        <span className="text-sm">No photo provided</span>
      </div>
    );
  }
  const sorted = [...images].sort((a, b) => a.display_order - b.display_order);
  const current = sorted[Math.min(active, sorted.length - 1)];
  return (
    <div>
      <div className="card relative aspect-[4/3] overflow-hidden bg-paper-warm">
        <ProductImage src={current.url} alt={current.alt_text || title} sizes="(min-width: 1024px) 55vw, 100vw" priority className="object-contain" />
      </div>
      {sorted.length > 1 ? (
        <div className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-6">
          {sorted.map((image, index) => (
            <button
              key={image.id}
              type="button"
              onClick={() => setActive(index)}
              aria-label={`View photo ${index + 1}`}
              aria-pressed={index === active}
              className={cn(
                "relative aspect-square overflow-hidden rounded-xl border-2 bg-paper-warm transition-colors",
                index === active ? "border-brand-strong" : "border-transparent hover:border-line",
              )}
            >
              <ProductImage src={image.url} alt={image.alt_text || title} sizes="96px" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
