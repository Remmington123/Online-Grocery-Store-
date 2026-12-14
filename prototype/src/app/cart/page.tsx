"use client";

import Link from "next/link";
import { QtyStepper, useCart } from "@/components/cart";
import { MIN_ORDER_CENTS, money, serviceFeeFor } from "@/lib/pricing";

export default function CartPage() {
  const { items, ready, subtotalCents } = useCart();

  if (!ready) return <p className="text-stone-500">Loading your cart…</p>;

  if (items.length === 0) {
    return (
      <div className="card mx-auto max-w-md text-center">
        <p className="text-5xl">🛒</p>
        <h1 className="mt-2 text-xl font-bold">Your cart is empty</h1>
        <Link href="/" className="btn-primary mt-5">
          Start shopping
        </Link>
      </div>
    );
  }

  const serviceFee = serviceFeeFor(subtotalCents);
  const belowMin = subtotalCents < MIN_ORDER_CENTS;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <section className="card">
        <h1 className="mb-4 text-2xl font-bold">Your cart</h1>
        <ul className="divide-y divide-stone-100">
          {items.map((i) => (
            <li key={i.productId} className="flex items-center gap-3 py-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-2xl">
                {i.emoji}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold leading-tight">{i.name}</p>
                <p className="text-sm text-stone-500">
                  {i.unit} · {money(i.priceCents)}
                </p>
              </div>
              <QtyStepper productId={i.productId} qty={i.qty} />
              <span className="w-16 text-right font-semibold tabular-nums">
                {money(i.priceCents * i.qty)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <aside className="card h-fit space-y-2">
        <div className="flex justify-between">
          <span>Items (estimate)</span>
          <span className="tabular-nums">{money(subtotalCents)}</span>
        </div>
        <div className="flex justify-between text-stone-600">
          <span>Service fee</span>
          <span className="tabular-nums">{money(serviceFee)}</span>
        </div>
        <div className="flex justify-between text-stone-600">
          <span>Delivery</span>
          <span>Calculated at checkout</span>
        </div>
        {belowMin && (
          <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            Add {money(MIN_ORDER_CENTS - subtotalCents)} more to reach the {money(MIN_ORDER_CENTS)}{" "}
            minimum.
          </p>
        )}
        <Link
          href="/checkout"
          aria-disabled={belowMin}
          className={`btn-primary mt-2 w-full ${belowMin ? "pointer-events-none opacity-60" : ""}`}
        >
          Checkout
        </Link>
        <Link href="/" className="block pt-1 text-center text-sm text-emerald-800 hover:underline">
          Keep shopping
        </Link>
      </aside>
    </div>
  );
}
