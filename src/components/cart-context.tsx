"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

const STORAGE_KEY = "lm_cart_v1";

export interface CartItem {
  productId: string;
  slug: string;
  title: string;
  price_kes: number;
  image: string | null;
  condition: string;
  stock: number;
  location: string;
  quantity: number;
}

export interface CartSeller {
  id: string;
  name: string;
}

export interface CartState {
  seller: CartSeller | null;
  items: CartItem[];
}

export interface AddToCartInput {
  productId: string;
  slug: string;
  title: string;
  price_kes: number;
  image: string | null;
  condition: string;
  stock: number;
  location: string;
}

interface CartContextValue extends CartState {
  hydrated: boolean;
  count: number;
  subtotal: number;
  addItem: (seller: CartSeller, item: AddToCartInput, quantity?: number) => "added" | "replaced" | "limit";
  updateQuantity: (productId: string, quantity: number) => void;
  removeItem: (productId: string) => void;
  clearCart: () => void;
}

const EMPTY_CART: CartState = { seller: null, items: [] };

const CartContext = createContext<CartContextValue | null>(null);

function sanitizeStored(value: unknown): CartState {
  if (!value || typeof value !== "object") return EMPTY_CART;
  const candidate = value as Partial<CartState>;
  if (!candidate.seller || typeof candidate.seller.id !== "string" || !Array.isArray(candidate.items)) {
    return EMPTY_CART;
  }
  const items = candidate.items.filter(
    (item): item is CartItem =>
      Boolean(item) &&
      typeof item.productId === "string" &&
      typeof item.slug === "string" &&
      typeof item.title === "string" &&
      typeof item.price_kes === "number" &&
      typeof item.quantity === "number" &&
      item.quantity > 0,
  );
  return { seller: { id: candidate.seller.id, name: String(candidate.seller.name ?? "Seller") }, items };
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<CartState>(EMPTY_CART);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        setCart(raw ? sanitizeStored(JSON.parse(raw)) : EMPTY_CART);
      } catch {
        setCart(EMPTY_CART);
      }
      setHydrated(true);
    }, 0);
    return () => window.clearTimeout(timeout);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Storage may be unavailable (private mode); the cart stays in memory.
    }
  }, [cart, hydrated]);

  // Keep the cart in sync across tabs.
  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== STORAGE_KEY) return;
      try {
        setCart(event.newValue ? sanitizeStored(JSON.parse(event.newValue)) : EMPTY_CART);
      } catch {
        setCart(EMPTY_CART);
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const addItem = useCallback(
    (seller: CartSeller, item: AddToCartInput, quantity = 1): "added" | "replaced" | "limit" => {
      const maxQty = Math.max(1, Math.min(20, item.stock));
      let outcome: "added" | "replaced" | "limit" = "added";
      setCart((current) => {
        const sameSeller = current.seller && current.seller.id === seller.id;
        const base: CartState = sameSeller ? current : { seller, items: [] };
        if (!sameSeller && current.items.length > 0) outcome = "replaced";
        const existing = base.items.find((row) => row.productId === item.productId);
        if (existing) {
          const nextQty = existing.quantity + quantity;
          if (nextQty > maxQty) {
            outcome = "limit";
            return { seller, items: base.items.map((row) => (row.productId === item.productId ? { ...row, quantity: maxQty } : row)) };
          }
          return {
            seller,
            items: base.items.map((row) =>
              row.productId === item.productId ? { ...row, quantity: nextQty, price_kes: item.price_kes, stock: item.stock } : row,
            ),
          };
        }
        const nextItem: CartItem = {
          productId: item.productId,
          slug: item.slug,
          title: item.title,
          price_kes: item.price_kes,
          image: item.image,
          condition: item.condition,
          stock: item.stock,
          location: item.location,
          quantity: Math.min(Math.max(1, quantity), maxQty),
        };
        return { seller, items: [...base.items, nextItem] };
      });
      return outcome;
    },
    [],
  );

  const updateQuantity = useCallback((productId: string, quantity: number) => {
    setCart((current) => ({
      ...current,
      items: current.items.map((item) =>
        item.productId === productId
          ? { ...item, quantity: Math.max(1, Math.min(20, Math.min(item.stock || 20, Math.floor(quantity) || 1))) }
          : item,
      ),
    }));
  }, []);

  const removeItem = useCallback((productId: string) => {
    setCart((current) => {
      const items = current.items.filter((item) => item.productId !== productId);
      return items.length === 0 ? EMPTY_CART : { ...current, items };
    });
  }, []);

  const clearCart = useCallback(() => setCart(EMPTY_CART), []);

  const value = useMemo<CartContextValue>(() => {
    const count = cart.items.reduce((sum, item) => sum + item.quantity, 0);
    const subtotal = cart.items.reduce((sum, item) => sum + item.price_kes * item.quantity, 0);
    return { ...cart, hydrated, count, subtotal, addItem, updateQuantity, removeItem, clearCart };
  }, [cart, hydrated, addItem, updateQuantity, removeItem, clearCart]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}
