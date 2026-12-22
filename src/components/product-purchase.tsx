"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import type { AddToCartInput } from "./cart-context";
import { AddToCartButton } from "./add-to-cart";

export function ProductPurchase({
  seller,
  product,
}: {
  seller: { id: string; name: string };
  product: AddToCartInput;
}) {
  const max = Math.max(1, Math.min(20, product.stock));
  const [quantity, setQuantity] = useState(1);
  const disabled = product.stock <= 0;

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="inline-flex items-center rounded-xl border border-line bg-white">
        <button
          type="button"
          onClick={() => setQuantity((value) => Math.max(1, value - 1))}
          disabled={disabled || quantity <= 1}
          className="flex h-11 w-10 items-center justify-center text-ink/70 disabled:opacity-30"
          aria-label="Decrease quantity"
        >
          <Minus width={15} height={15} />
        </button>
        <span className="w-10 text-center text-sm font-bold text-ink" aria-live="polite">{quantity}</span>
        <button
          type="button"
          onClick={() => setQuantity((value) => Math.min(max, value + 1))}
          disabled={disabled || quantity >= max}
          className="flex h-11 w-10 items-center justify-center text-ink/70 disabled:opacity-30"
          aria-label="Increase quantity"
        >
          <Plus width={15} height={15} />
        </button>
      </div>
      <AddToCartButton
        seller={seller}
        product={product}
        quantity={quantity}
        className="flex-1"
        label={disabled ? "Out of stock" : "Add to cart"}
      />
    </div>
  );
}
