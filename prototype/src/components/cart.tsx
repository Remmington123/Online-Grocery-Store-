"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

/**
 * Cart lives in the browser (localStorage) so guests can shop before signing up.
 * Prices here are for display only — the server re-prices at checkout.
 */

export type CartItem = {
  productId: number;
  name: string;
  unit: string;
  emoji: string;
  priceCents: number;
  qty: number;
};

type CartContextValue = {
  items: CartItem[];
  ready: boolean;
  count: number;
  subtotalCents: number;
  add: (item: Omit<CartItem, "qty">) => void;
  setQty: (productId: number, qty: number) => void;
  clear: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);
const STORAGE_KEY = "groceryy_cart_v1";

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time hydrate from storage
      if (saved) setItems(JSON.parse(saved));
    } catch {
      /* storage unavailable — start empty */
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      /* ignore */
    }
  }, [items, ready]);

  const add = useCallback((item: Omit<CartItem, "qty">) => {
    setItems((prev) => {
      const found = prev.find((i) => i.productId === item.productId);
      if (found) {
        return prev.map((i) =>
          i.productId === item.productId ? { ...i, qty: Math.min(i.qty + 1, 50) } : i,
        );
      }
      return [...prev, { ...item, qty: 1 }];
    });
  }, []);

  const setQty = useCallback((productId: number, qty: number) => {
    setItems((prev) =>
      qty <= 0
        ? prev.filter((i) => i.productId !== productId)
        : prev.map((i) => (i.productId === productId ? { ...i, qty: Math.min(qty, 50) } : i)),
    );
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      ready,
      count: items.reduce((n, i) => n + i.qty, 0),
      subtotalCents: items.reduce((n, i) => n + i.qty * i.priceCents, 0),
      add,
      setQty,
      clear,
    }),
    [items, ready, add, setQty, clear],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}

export function CartBadge() {
  const { count, ready } = useCart();
  if (!ready || count === 0) return null;
  return (
    <span className="ml-1 inline-flex min-w-5 items-center justify-center rounded-full bg-amber-400 px-1.5 text-xs font-bold text-emerald-950">
      {count}
    </span>
  );
}

export function QtyStepper({ productId, qty }: { productId: number; qty: number }) {
  const { setQty } = useCart();
  return (
    <div className="inline-flex items-center rounded-full border border-emerald-200 bg-white">
      <button
        type="button"
        aria-label="Remove one"
        onClick={() => setQty(productId, qty - 1)}
        className="h-9 w-9 rounded-full text-lg font-semibold text-emerald-800 hover:bg-emerald-50"
      >
        −
      </button>
      <span className="w-7 text-center font-semibold tabular-nums">{qty}</span>
      <button
        type="button"
        aria-label="Add one"
        onClick={() => setQty(productId, qty + 1)}
        className="h-9 w-9 rounded-full text-lg font-semibold text-emerald-800 hover:bg-emerald-50"
      >
        +
      </button>
    </div>
  );
}

export function AddToCartButton({ product }: { product: Omit<CartItem, "qty"> }) {
  const { items, add } = useCart();
  const inCart = items.find((i) => i.productId === product.productId);
  if (inCart) return <QtyStepper productId={product.productId} qty={inCart.qty} />;
  return (
    <button
      type="button"
      onClick={() => add(product)}
      className="h-9 rounded-full bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800"
    >
      Add
    </button>
  );
}
