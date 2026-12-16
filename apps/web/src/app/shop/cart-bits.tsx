"use client";

import Link from "next/link";
import { formatMoney } from "@groceryy/shared";
import { useCart } from "@/lib/cart";

/** Add / − / + control for one product. */
export function AddToCart({ store, product, disabled }: { store: { id: string; slug: string; name: string }; product: { id: string; title: string; priceMinor: number }; disabled?: boolean }) {
  const { cart, setQty } = useCart();
  const qty = cart?.storeId === store.id ? cart.lines[product.id]?.qty ?? 0 : 0;
  const set = (n: number) => setQty(store, product.id, { name: product.title, priceMinor: product.priceMinor }, n);
  if (disabled) return <span className="text-sm text-stone-400">Out of stock</span>;
  if (qty === 0) return <button className="btn-primary py-1.5 text-sm" onClick={() => set(1)}>Add</button>;
  return (
    <span className="inline-flex items-center gap-2">
      <button className="btn-ghost h-8 w-8 p-0" aria-label="One less" onClick={() => set(qty - 1)}>−</button>
      <span className="w-6 text-center font-semibold tabular-nums">{qty}</span>
      <button className="btn-ghost h-8 w-8 p-0" aria-label="One more" onClick={() => set(qty + 1)}>+</button>
    </span>
  );
}

/** Sticky bar at the bottom once something is in the cart. */
export function CartBar() {
  const { cart, count, subtotalMinor } = useCart();
  if (!cart || count === 0) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-10 border-t border-white/60 bg-white/65 shadow-lg backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
        <span className="text-sm"><strong>{count}</strong> item{count === 1 ? "" : "s"} from {cart.storeName}</span>
        <span className="ml-auto font-bold tabular-nums">{formatMoney(subtotalMinor, "USD")}</span>
        <Link href={`/shop/${cart.storeSlug}/checkout`} className="btn-primary">Checkout</Link>
      </div>
    </div>
  );
}
