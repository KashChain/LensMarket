import Link from "next/link";
import { MapPin } from "lucide-react";
import { CONDITION_LABELS } from "@/lib/constants";
import type { ProductCardData } from "@/lib/types";
import { formatKes } from "@/lib/utils";
import { AddToCartButton } from "./add-to-cart";
import { firstImage, Pill, ProductImage, VerifiedBadge } from "./ui";

export function ProductCard({ product, priority = false }: { product: ProductCardData; priority?: boolean }) {
  const image = firstImage(product.images);
  const outOfStock = product.stock <= 0 || product.availability_status !== "in_stock";
  const sellerName = product.seller.display_name;
  return (
    <article className="group card flex flex-col overflow-hidden transition-shadow hover:shadow-[0_12px_32px_-16px_rgba(17,19,18,0.35)]">
      <Link href={`/marketplace/${product.slug}`} className="relative block aspect-[4/3] overflow-hidden bg-paper-warm">
        <ProductImage
          src={image?.url}
          alt={image?.alt_text ?? product.title}
          priority={priority}
          className="transition-transform duration-500 group-hover:scale-[1.04]"
        />
        <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          <Pill tone={product.condition === "brand_new" ? "brand" : "neutral"} className="bg-white/95 backdrop-blur">
            {CONDITION_LABELS[product.condition]}
          </Pill>
          {outOfStock ? <Pill tone="danger" className="bg-white/95">Out of stock</Pill> : null}
        </div>
      </Link>
      <div className="flex flex-1 flex-col p-4">
        <p className="eyebrow mb-1 text-ink/45">{product.category.name} · {product.brand}</p>
        <Link href={`/marketplace/${product.slug}`} className="line-clamp-2 text-[15px] font-bold leading-snug text-ink hover:text-brand-strong">
          {product.title}
        </Link>
        <p className="mt-2 font-display text-lg font-extrabold tracking-tight text-ink">{formatKes(product.price_kes)}</p>
        <div className="mt-2 flex items-center gap-2 text-xs text-ink/55">
          <MapPin width={12} height={12} />
          <span>{product.location}</span>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-3 text-xs">
          <span className="min-w-0 truncate font-medium text-ink/70">{sellerName}</span>
          <VerifiedBadge verified={product.seller.is_verified} label={product.seller.is_verified ? "Verified" : product.seller.role === "camera_shop" ? "Shop" : "Seller"} />
        </div>
        <div className="mt-3">
          <AddToCartButton
            compact
            seller={{ id: product.seller.id, name: sellerName }}
            product={{
              productId: product.id,
              slug: product.slug,
              title: product.title,
              price_kes: product.price_kes,
              image: image?.url ?? null,
              condition: product.condition,
              stock: product.stock,
              location: product.location,
            }}
          />
        </div>
      </div>
    </article>
  );
}
