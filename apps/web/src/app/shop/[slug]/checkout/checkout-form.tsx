"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatMoney, type Quote } from "@groceryy/shared";
import { api } from "@/lib/api-client";
import { useCart } from "@/lib/cart";
import { useSubmit } from "@/lib/use-submit";
import type { Address } from "../../../account/address-book";

type Props = { store: { id: string; slug: string; name: string }; addresses: Address[]; prices: Record<string, number> };

export function CheckoutForm({ store, addresses, prices }: Props) {
  const { cart, subtotalMinor, setQty, clear } = useCart();
  const [addressId, setAddressId] = useState(addresses[0].id);
  const [priority, setPriority] = useState(false);
  const [notes, setNotes] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const { pending, error, run, router } = useSubmit();
  const suburb = addresses.find((a) => a.id === addressId)?.suburb;
  const mine = cart?.storeId === store.id ? cart : null;
  const changed = mine ? Object.entries(mine.lines).some(([id, l]) => prices[id] !== undefined && prices[id] !== l.priceMinor) : false;
  const missing = mine ? Object.keys(mine.lines).filter((id) => prices[id] === undefined) : [];

  useEffect(() => {
    if (!mine) return;
    const t = setTimeout(() => {
      api<Quote>("POST", "/pricing/quote", { service: "ONLINE", suburb, goodsMinor: subtotalMinor, priority }).then(setQuote, () => setQuote(null));
    }, 250);
    return () => clearTimeout(t);
  }, [mine, suburb, subtotalMinor, priority]);

  if (!mine) {
    return <p className="card mt-5">Your cart is empty. <Link className="font-semibold text-emerald-800 underline" href={`/shop/${store.slug}`}>Browse {store.name}</Link>.</p>;
  }

  return (
    <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_360px]">
      <section className="card">
        <h2 className="text-lg font-bold">From {store.name}</h2>
        <ul className="mt-3 divide-y divide-stone-100">
          {Object.entries(mine.lines).map(([id, l]) => (
            <li key={id} className="flex items-center gap-3 py-2.5 text-sm">
              <span className={`flex-1 ${prices[id] === undefined ? "text-stone-400 line-through" : ""}`}>{l.name}</span>
              <span className="inline-flex items-center gap-1">
                <button className="btn-ghost h-7 w-7 p-0" onClick={() => setQty(store, id, l, l.qty - 1)} aria-label="One less">−</button>
                <span className="w-6 text-center tabular-nums">{l.qty}</span>
                <button className="btn-ghost h-7 w-7 p-0" onClick={() => setQty(store, id, l, l.qty + 1)} aria-label="One more">+</button>
              </span>
              <span className="w-20 text-right tabular-nums">{formatMoney(l.qty * l.priceMinor, "USD")}</span>
            </li>
          ))}
        </ul>
        {missing.length > 0 && <p className="error-box mt-3">Some items are no longer sold. Remove them to continue.</p>}
        {changed && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Some prices changed since you added them. You&apos;ll pay the store&apos;s current price.</p>}
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="addressId">Deliver to</label>
            <select id="addressId" className="field" value={addressId} onChange={(e) => setAddressId(e.target.value)}>
              {addresses.map((a) => <option key={a.id} value={a.id}>{a.label} · {a.line1}, {a.suburb}</option>)}
            </select>
          </div>
          <label className="mt-6 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={priority} onChange={(e) => setPriority(e.target.checked)} /> Priority delivery
          </label>
        </div>
        <div className="mt-3">
          <label className="label" htmlFor="notes">Notes for the store (optional)</label>
          <textarea id="notes" className="field" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} placeholder="e.g. ripe bananas please" />
        </div>
      </section>
      <aside className="card h-fit space-y-2 text-sm">
        <h2 className="text-lg font-bold">Total</h2>
        {quote ? (
          <>
            <Row l="Groceries" v={formatMoney(quote.goodsMinor, "USD")} />
            {quote.fees.map((f) => <Row key={f.type} l={f.label} v={formatMoney(f.amountMinor, "USD")} />)}
            <div className="flex justify-between border-t border-stone-100 pt-2 text-base font-bold"><span>To pay</span><span className="tabular-nums">{formatMoney(quote.totalMinor, "USD")}</span></div>
            {quote.belowMinimum && <p className="text-amber-800">The minimum order is {formatMoney(quote.minimumOrderMinor, "USD")}.</p>}
            {!(quote as Quote & { delivers?: boolean }).delivers && <p className="text-amber-800">We don&apos;t deliver to {suburb} yet.</p>}
          </>
        ) : (
          <p className="text-stone-500">Working it out…</p>
        )}
        <p className="text-xs text-stone-500">If the store is out of something, you&apos;re not charged for it: it comes back as Groceryy credit.</p>
        {error && <p className="error-box">{error}</p>}
        <button
          className="btn-primary w-full"
          disabled={pending || missing.length > 0 || !quote || quote.belowMinimum}
          onClick={() =>
            run(
              () =>
                api<{ id: string }>("POST", "/orders", {
                  service: "ONLINE",
                  storeId: store.id,
                  addressId,
                  priority,
                  notes: notes || undefined,
                  items: Object.entries(mine.lines).map(([productId, l]) => ({ productId, qty: l.qty })),
                }),
              (o) => {
                clear();
                router.push(`/account/orders/${o.id}`);
              },
            )
          }
        >
          {pending ? "Placing order…" : "Place order and pay"}
        </button>
      </aside>
    </div>
  );
}

function Row({ l, v }: { l: string; v: string }) {
  return <div className="flex justify-between gap-3"><span className="text-stone-600">{l}</span><span className="tabular-nums">{v}</span></div>;
}
