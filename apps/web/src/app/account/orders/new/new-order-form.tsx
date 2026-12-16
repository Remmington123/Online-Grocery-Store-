"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { SUBSTITUTION_LABELS, SUBSTITUTION_PREFS, formatMoney, parseMajor, type Quote, type SubstitutionPref } from "@groceryy/shared";
import { KNOWN_AREAS, KNOWN_SHOPS } from "@/lib/known-shops";
import { api, type ApiError } from "@/lib/api-client";
import type { Address } from "../../address-book";

type Line = { name: string; quantity: string; note: string };
const blank = (): Line => ({ name: "", quantity: "1", note: "" });

/** Values from a previous order, for "Order again". */
export type Prefill = {
  storeName?: string; storeArea?: string; budgetMinor?: number; items?: { name: string; quantity: string; note: string | null }[];
  pickupName?: string; pickupAddress?: string; pickupContact?: string | null; packageDesc?: string | null; notes?: string | null;
};

export function NewOrderForm({ service, addresses, prefill }: { service: "ANYWHERE" | "DELIVER"; addresses: Address[]; prefill?: Prefill }) {
  const router = useRouter();
  const [addressId, setAddressId] = useState(addresses[0].id);
  const [items, setItems] = useState<Line[]>(
    prefill?.items?.length ? [...prefill.items.map((i) => ({ name: i.name, quantity: i.quantity, note: i.note ?? "" })), blank()] : [blank(), blank(), blank()],
  );
  const [budget, setBudget] = useState(prefill?.budgetMinor ? (prefill.budgetMinor / 100).toFixed(2) : "40.00");
  const [priority, setPriority] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const budgetMinor = service === "ANYWHERE" ? parseMajor(budget) : 0;
  const suburb = addresses.find((a) => a.id === addressId)?.suburb;

  useEffect(() => {
    if (budgetMinor === null) return;
    const t = setTimeout(() => {
      api<Quote>("POST", "/pricing/quote", { service, suburb, goodsMinor: budgetMinor, priority }).then(setQuote, () => setQuote(null));
    }, 300);
    return () => clearTimeout(t);
  }, [service, suburb, budgetMinor, priority]);

  const setItem = (i: number, patch: Partial<Line>) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const s = (k: string) => String(fd.get(k) ?? "");
    const body =
      service === "ANYWHERE"
        ? {
            service, addressId, priority, notes: s("notes"),
            storeName: s("storeName"), storeArea: s("storeArea"),
            budgetMinor: budgetMinor ?? -1,
            substitutionPref: s("substitutionPref") as SubstitutionPref,
            items: items.filter((x) => x.name.trim()).map((x) => ({ name: x.name, quantity: x.quantity, note: x.note })),
          }
        : { service, addressId, priority, notes: s("notes"), pickupName: s("pickupName"), pickupAddress: s("pickupAddress"), pickupContact: s("pickupContact"), packageDesc: s("packageDesc") };
    setPending(true);
    setError(null);
    try {
      const r = await api<{ id: string }>("POST", "/orders", body);
      router.push(`/account/orders/${r.id}`);
    } catch (err) {
      setError((err as ApiError).message);
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-5 grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-5">
        {service === "ANYWHERE" ? (
          <>
            <section className="card grid gap-3 sm:grid-cols-2">
              <h2 className="font-bold sm:col-span-2">1. Which shop?</h2>
              <div>
                <label className="label" htmlFor="storeName">Shop name</label>
                <input id="storeName" name="storeName" list="known-shops" autoComplete="off" defaultValue={prefill?.storeName ?? undefined} className="field" placeholder="e.g. Bon Marché, Mbare Musika" required />
              </div>
              <div>
                <label className="label" htmlFor="storeArea">Area or branch</label>
                <input id="storeArea" name="storeArea" list="known-areas" autoComplete="off" defaultValue={prefill?.storeArea ?? undefined} className="field" placeholder="e.g. Borrowdale Village" required />
              </div>
              <datalist id="known-shops">{KNOWN_SHOPS.map((x) => <option key={x} value={x} />)}</datalist>
              <datalist id="known-areas">{KNOWN_AREAS.map((x) => <option key={x} value={x} />)}</datalist>
              <p className="text-xs text-stone-500 sm:col-span-2">
                Shop there often? <Link className="text-emerald-800 underline" href="/account/suggest-store" target="_blank">Suggest it for the platform</Link>. This order goes ahead either way.
              </p>
            </section>
            <section className="card space-y-3">
              <h2 className="font-bold">2. Your list</h2>
              {items.map((it, i) => (
                <div key={i} className="grid grid-cols-[1fr_80px] gap-2 sm:grid-cols-[1fr_90px_1fr_auto]">
                  <input aria-label={`Item ${i + 1}`} className="field" placeholder={i === 0 ? "e.g. Bread" : "Item"} value={it.name} onChange={(e) => setItem(i, { name: e.target.value })} />
                  <input aria-label={`Quantity ${i + 1}`} className="field" placeholder="Qty" value={it.quantity} onChange={(e) => setItem(i, { quantity: e.target.value })} />
                  <input aria-label={`Note ${i + 1}`} className="field col-span-2 sm:col-span-1" placeholder="Brand / size (optional)" value={it.note} onChange={(e) => setItem(i, { note: e.target.value })} />
                  <button type="button" className="hidden text-stone-400 hover:text-red-700 sm:block" aria-label="Remove item" onClick={() => setItems((xs) => (xs.length > 1 ? xs.filter((_, j) => j !== i) : xs))}>×</button>
                </div>
              ))}
              <button type="button" className="btn-ghost py-1.5 text-sm" onClick={() => setItems((xs) => [...xs, blank()])}>+ Add item</button>
            </section>
            <section className="card grid gap-3 sm:grid-cols-2">
              <h2 className="font-bold sm:col-span-2">3. Budget & swaps</h2>
              <div>
                <label className="label" htmlFor="budget">Spend up to (USD)</label>
                <input id="budget" className="field" inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} required />
                {budgetMinor === null && <p className="mt-1 text-sm text-red-700">Enter an amount like 40.00</p>}
              </div>
              <div>
                <label className="label" htmlFor="substitutionPref">If something isn&apos;t available</label>
                <select id="substitutionPref" name="substitutionPref" className="field" defaultValue="CONTACT_ME">
                  {SUBSTITUTION_PREFS.map((p) => <option key={p} value={p}>{SUBSTITUTION_LABELS[p]}</option>)}
                </select>
              </div>
            </section>
          </>
        ) : (
          <section className="card grid gap-3 sm:grid-cols-2">
            <h2 className="font-bold sm:col-span-2">Collect from</h2>
            <div>
              <label className="label" htmlFor="pickupName">Place or person</label>
              <input id="pickupName" name="pickupName" defaultValue={prefill?.pickupName ?? undefined} className="field" placeholder="e.g. OK Mart, or Gogo's house" required />
            </div>
            <div>
              <label className="label" htmlFor="pickupContact">Their phone (optional)</label>
              <input id="pickupContact" name="pickupContact" defaultValue={prefill?.pickupContact ?? undefined} className="field" type="tel" />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="pickupAddress">Pickup address</label>
              <input id="pickupAddress" name="pickupAddress" defaultValue={prefill?.pickupAddress ?? undefined} className="field" placeholder="Street and suburb" required />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="packageDesc">What are we collecting?</label>
              <textarea id="packageDesc" name="packageDesc" defaultValue={prefill?.packageDesc ?? undefined} className="field" rows={2} placeholder="e.g. 4 grocery bags, already paid, under the name Moyo" required />
            </div>
          </section>
        )}
        <section className="card grid gap-3 sm:grid-cols-2">
          <h2 className="font-bold sm:col-span-2">Deliver to</h2>
          <div>
            <label className="label" htmlFor="addressId">Address</label>
            <select id="addressId" className="field" value={addressId} onChange={(e) => setAddressId(e.target.value)}>
              {addresses.map((a) => <option key={a.id} value={a.id}>{a.label}: {a.line1}, {a.suburb}</option>)}
            </select>
          </div>
          <label className="flex items-center gap-2 self-end pb-3 text-sm">
            <input type="checkbox" checked={priority} onChange={(e) => setPriority(e.target.checked)} className="h-4 w-4 accent-emerald-700" /> Priority (faster)
          </label>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="notes">Anything else? (optional)</label>
            <input id="notes" name="notes" defaultValue={prefill?.notes ?? undefined} className="field" placeholder="e.g. Gate code 1234, call on arrival" />
          </div>
        </section>
      </div>

      <aside className="card h-fit space-y-2 lg:sticky lg:top-4">
        <h2 className="text-lg font-bold">You pay now</h2>
        {quote ? (
          <div className="space-y-1 text-sm">
            {service === "ANYWHERE" && <Row l="Groceries (budget)" v={formatMoney(quote.goodsMinor, "USD")} />}
            {quote.bufferMinor > 0 && <Row l="Price buffer" v={formatMoney(quote.bufferMinor, "USD")} />}
            {quote.fees.map((f) => <Row key={f.type} l={f.label} v={formatMoney(f.amountMinor, "USD")} />)}
            <div className="flex justify-between border-t border-stone-100 pt-2 text-base font-bold"><span>Total</span><span className="tabular-nums">{formatMoney(quote.totalMinor, "USD")}</span></div>
            {service === "ANYWHERE" && <p className="pt-1 text-xs text-stone-500">Anything not spent on groceries comes back to you as Groceryy credit after delivery.</p>}
            {quote.belowMinimum && <p className="text-amber-800">Minimum budget is {formatMoney(quote.minimumOrderMinor, "USD")}.</p>}
          </div>
        ) : (
          <p className="text-sm text-stone-500">Working out your total…</p>
        )}
        {error && <p className="error-box">{error}</p>}
        <button className="btn-primary w-full" disabled={pending || budgetMinor === null}>{pending ? "Placing order…" : "Place order"}</button>
        <p className="text-xs text-stone-500">You&apos;ll see how to pay on the next screen.</p>
      </aside>
    </form>
  );
}

function Row({ l, v }: { l: string; v: string }) {
  return <div className="flex justify-between gap-2"><span className="text-stone-600">{l}</span><span className="tabular-nums">{v}</span></div>;
}
