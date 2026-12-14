"use client";

import { useSyncExternalStore } from "react";

/** One cart, for one store at a time, kept in this browser. Prices are re-checked by the API at checkout. */
export type Cart = {
  storeId: string;
  storeSlug: string;
  storeName: string;
  lines: Record<string, { name: string; priceMinor: number; qty: number }>;
};

const KEY = "gy_cart_v1";
const listeners = new Set<() => void>();
let cache: { raw: string | null; cart: Cart | null } = { raw: null, cart: null };

function read(): Cart | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(KEY);
  if (raw !== cache.raw) {
    let cart: Cart | null = null;
    try {
      cart = raw ? (JSON.parse(raw) as Cart) : null;
    } catch {
      cart = null;
    }
    cache = { raw, cart };
  }
  return cache.cart;
}

function write(cart: Cart | null) {
  if (cart && Object.keys(cart.lines).length === 0) cart = null;
  if (cart) window.localStorage.setItem(KEY, JSON.stringify(cart));
  else window.localStorage.removeItem(KEY);
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => e.key === KEY && l();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

export function useCart() {
  const cart = useSyncExternalStore(subscribe, read, () => null);
  return {
    cart,
    count: cart ? Object.values(cart.lines).reduce((s, l) => s + l.qty, 0) : 0,
    subtotalMinor: cart ? Object.values(cart.lines).reduce((s, l) => s + l.qty * l.priceMinor, 0) : 0,
    /** Returns false if the cart holds another store's items and the customer declines to clear it. */
    setQty(store: { id: string; slug: string; name: string }, productId: string, item: { name: string; priceMinor: number }, qty: number) {
      let c = read();
      if (c && c.storeId !== store.id) {
        if (!window.confirm(`Your cart has items from ${c.storeName}. Start a new cart for ${store.name}?`)) return false;
        c = null;
      }
      const next: Cart = c ? { ...c, lines: { ...c.lines } } : { storeId: store.id, storeSlug: store.slug, storeName: store.name, lines: {} };
      if (qty <= 0) delete next.lines[productId];
      else next.lines[productId] = { ...item, qty: Math.min(99, qty) };
      write(next);
      return true;
    },
    clear: () => write(null),
  };
}
