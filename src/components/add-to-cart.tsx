"use client";

import { useState } from "react";
import { Check, ShoppingBag } from "lucide-react";
import { useCart, type AddToCartInput } from "./cart-context";
import { cn } from "@/lib/utils";

export interface AddToCartProps {
  seller: { id: string; name: string };
  product: AddToCartInput;
  quantity?: number;
  className?: string;
  label?: string;
  compact?: boolean;
}

export function AddToCartButton({ seller, product, quantity = 1, className, label, compact = false }: AddToCartProps) {
  const { addItem } = useCart();
  const [feedback, setFeedback] = useState<string | null>(null);

  function handleAdd() {
    const outcome = addItem(seller, product, quantity);
    if (outcome === "replaced") setFeedback("Added — cart cleared items from another seller");
    else if (outcome === "limit") setFeedback("Maximum available quantity reached");
    else setFeedback("Added to cart");
    window.setTimeout(() => setFeedback(null), 2600);
  }

  return (
    <div className={cn("relative", className)}>
      <button
        type="button"
        onClick={handleAdd}
        disabled={product.stock <= 0}
        className={cn(
          "inline-flex w-full items-center justify-center gap-2 rounded-xl bg-ink font-semibold text-white transition-colors hover:bg-ink-soft disabled:cursor-not-allowed disabled:bg-ink/30",
          compact ? "px-3 py-2 text-xs" : "px-4 py-2.5 text-sm",
        )}
      >
        {feedback ? <Check width={compact ? 14 : 16} height={compact ? 14 : 16} /> : <ShoppingBag width={compact ? 14 : 16} height={compact ? 14 : 16} />}
        {feedback ?? (product.stock <= 0 ? "Out of stock" : (label ?? "Add to cart"))}
      </button>
      {feedback ? (
        <p role="status" className="pointer-events-none absolute left-0 right-0 top-full z-20 mt-1 rounded-lg bg-ink px-2 py-1 text-center text-[11px] font-medium text-white shadow-lg">
          {feedback}
        </p>
      ) : null}
    </div>
  );
}
