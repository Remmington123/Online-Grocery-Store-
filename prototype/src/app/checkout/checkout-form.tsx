"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { placeOrder } from "@/app/actions";
import { useCart } from "@/components/cart";
import {
  DELIVERY_SLOTS,
  PAYMENT_METHODS,
  SUBSTITUTION_OPTIONS,
  ZONES,
  deliveryFeeFor,
  formatDate,
  money,
  serviceFeeFor,
} from "@/lib/pricing";

export function CheckoutForm({
  userName,
  userPhone,
  dates,
}: {
  userName: string;
  userPhone: string;
  dates: string[];
}) {
  const { items, ready, subtotalCents } = useCart();
  const [state, action, pending] = useActionState(placeOrder, undefined);
  const [suburb, setSuburb] = useState("");
  const [forSomeoneElse, setForSomeoneElse] = useState(false);

  if (!ready) return <p className="text-stone-500">Loading…</p>;
  if (items.length === 0) {
    return (
      <div className="card mx-auto max-w-md text-center">
        <p>Your cart is empty.</p>
        <Link href="/" className="btn-primary mt-4">Start shopping</Link>
      </div>
    );
  }

  const deliveryFee = deliveryFeeFor(suburb);
  const serviceFee = serviceFeeFor(subtotalCents);
  const total = subtotalCents + serviceFee + (deliveryFee ?? 0);
  const cartJson = JSON.stringify(items.map((i) => ({ productId: i.productId, qty: i.qty })));

  const radioCard =
    "flex cursor-pointer gap-3 rounded-xl border border-stone-200 p-3 has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50";

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <input type="hidden" name="cart" value={cartJson} />

      <div className="space-y-6">
        <section className="card space-y-4">
          <h2 className="text-lg font-bold">1. Where should we deliver?</h2>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={forSomeoneElse}
              onChange={(e) => setForSomeoneElse(e.target.checked)}
              className="h-4 w-4 accent-emerald-700"
            />
            I&apos;m ordering for someone else (e.g. a parent or relative)
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="recipient_name">Recipient name</label>
              <input
                key={`n-${forSomeoneElse}`}
                id="recipient_name"
                name="recipient_name"
                className="field"
                defaultValue={forSomeoneElse ? "" : userName}
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="recipient_phone">Recipient phone</label>
              <input
                key={`p-${forSomeoneElse}`}
                id="recipient_phone"
                name="recipient_phone"
                type="tel"
                className="field"
                defaultValue={forSomeoneElse ? "" : userPhone}
                placeholder="077 123 4567"
                required
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="suburb">Suburb (Harare)</label>
            <select
              id="suburb"
              name="suburb"
              className="field"
              value={suburb}
              onChange={(e) => setSuburb(e.target.value)}
              required
            >
              <option value="">Choose your suburb…</option>
              {ZONES.map((z) => (
                <optgroup key={z.name} label={`${z.name} — ${money(z.feeCents)} delivery`}>
                  {[...z.suburbs].sort().map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="address">Street address, house number, landmarks</label>
            <textarea id="address" name="address" rows={2} className="field" required />
          </div>
          <div>
            <label className="label" htmlFor="notes">Delivery notes (optional)</label>
            <input
              id="notes"
              name="notes"
              className="field"
              placeholder="e.g. Gate code 1234, call on arrival, beware of the dog"
            />
          </div>
        </section>

        <section className="card space-y-4">
          <h2 className="text-lg font-bold">2. When?</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="delivery_date">Day</label>
              <select id="delivery_date" name="delivery_date" className="field" required>
                {dates.map((d) => (
                  <option key={d} value={d}>{formatDate(d)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="delivery_slot">Time</label>
              <select id="delivery_slot" name="delivery_slot" className="field" required>
                {DELIVERY_SLOTS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>
        </section>

        <section className="card space-y-4">
          <h2 className="text-lg font-bold">3. Shopping preferences</h2>
          <fieldset className="space-y-2">
            <legend className="label">If an item is out of stock…</legend>
            {SUBSTITUTION_OPTIONS.map((o, idx) => (
              <label key={o.id} className={radioCard}>
                <input
                  type="radio"
                  name="substitution_pref"
                  value={o.id}
                  defaultChecked={idx === 0}
                  className="mt-1 accent-emerald-700"
                />
                <span>
                  <span className="font-medium">{o.label}</span>
                  <span className="block text-sm text-stone-500">{o.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <div>
            <label className="label" htmlFor="preferred_store">Preferred shop (optional)</label>
            <input
              id="preferred_store"
              name="preferred_store"
              className="field"
              placeholder="Name the supermarket you'd like us to shop at"
            />
          </div>
          <div>
            <label className="label" htmlFor="special_requests">
              Anything not in the catalogue? (optional)
            </label>
            <textarea
              id="special_requests"
              name="special_requests"
              rows={2}
              className="field"
              placeholder="e.g. 1 pack of baby wipes, a birthday card, Panadol"
            />
            <p className="mt-1 text-xs text-stone-500">
              Your shopper buys these at shelf price and adds them to your final bill.
            </p>
          </div>
        </section>

        <section className="card space-y-2">
          <h2 className="mb-2 text-lg font-bold">4. Payment</h2>
          {PAYMENT_METHODS.map((p, idx) => (
            <label key={p.id} className={radioCard}>
              <input
                type="radio"
                name="payment_method"
                value={p.id}
                defaultChecked={idx === 0}
                className="mt-1 accent-emerald-700"
              />
              <span>
                <span className="font-medium">{p.label}</span>
                <span className="block text-sm text-stone-500">{p.hint}</span>
              </span>
            </label>
          ))}
        </section>
      </div>

      <aside className="card h-fit space-y-2 lg:sticky lg:top-20">
        <h2 className="text-lg font-bold">Order summary</h2>
        <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">
          {items.map((i) => (
            <li key={i.productId} className="flex justify-between gap-2">
              <span className="truncate">{i.qty} × {i.name}</span>
              <span className="tabular-nums">{money(i.qty * i.priceCents)}</span>
            </li>
          ))}
        </ul>
        <hr className="border-stone-100" />
        <div className="flex justify-between"><span>Items (estimate)</span><span className="tabular-nums">{money(subtotalCents)}</span></div>
        <div className="flex justify-between text-stone-600"><span>Service fee</span><span className="tabular-nums">{money(serviceFee)}</span></div>
        <div className="flex justify-between text-stone-600">
          <span>Delivery</span>
          <span className="tabular-nums">{deliveryFee === null ? "Choose suburb" : money(deliveryFee)}</span>
        </div>
        <div className="flex justify-between border-t border-stone-100 pt-2 text-lg font-bold">
          <span>Total</span><span className="tabular-nums">{money(total)}</span>
        </div>
        {state?.error && (
          <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{state.error}</p>
        )}
        <button className="btn-primary w-full" disabled={pending}>
          {pending ? "Placing order…" : "Place order"}
        </button>
        <p className="text-xs text-stone-500">
          Final amount may change slightly once the shopper confirms shelf prices.
        </p>
      </aside>
    </form>
  );
}
