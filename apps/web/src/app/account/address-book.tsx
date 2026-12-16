"use client";

import { useState } from "react";
import { api, errorMessage } from "@/lib/api-client";
import type { Place } from "@/lib/shop";

export type Address = {
  id: string;
  label: string;
  recipientName: string;
  recipientPhone: string;
  line1: string;
  suburb: string;
  city: string;
  landmark: string | null;
  instructions: string | null;
  zone: { id: string; name: string; city?: string } | null;
};

export function AddressBook({ initial, cities, defaultName, defaultPhone }: { initial: Address[]; cities: Place[]; defaultName: string; defaultPhone: string }) {
  const [items, setItems] = useState(initial);
  const [city, setCity] = useState(cities.find((c) => c.live)?.name ?? cities[0]?.name ?? "Harare");
  const place = cities.find((c) => c.name === city);
  const suburbs = place?.suburbs ?? [];
  const live = cities.filter((c) => c.live);
  const soon = cities.filter((c) => !c.live);
  const [adding, setAdding] = useState(initial.length === 0);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    const body = Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v)]).filter(([, v]) => v !== ""));
    try {
      await api("POST", "/me/addresses", body);
      setItems(await api<Address[]>("GET", "/me/addresses"));
      setAdding(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  async function remove(id: string) {
    await api("DELETE", `/me/addresses/${id}`);
    setItems((xs) => xs.filter((x) => x.id !== id));
  }

  return (
    <section className="card">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Delivery addresses</h2>
        {!adding && <button className="btn-ghost py-1.5 text-sm" onClick={() => setAdding(true)}>Add address</button>}
      </div>
      <ul className="mt-3 divide-y divide-stone-100">
        {items.map((a) => (
          <li key={a.id} className="flex items-start gap-3 py-3 text-sm">
            <div className="flex-1">
              <p className="font-semibold">{a.label} <span className="font-normal text-stone-500">· {a.recipientName}, {a.recipientPhone}</span></p>
              <p>{a.line1}, {a.suburb}, {a.city}</p>
              {a.landmark && <p className="text-stone-500">Landmark: {a.landmark}</p>}
              {a.zone ? <span className="pill mt-1 bg-emerald-100 text-emerald-900">{a.zone.city ? `${a.zone.city} · ` : ""}{a.zone.name}</span> : <span className="pill mt-1 bg-amber-100 text-amber-900">We don&apos;t deliver here yet</span>}
            </div>
            <button className="text-red-700 hover:underline" onClick={() => remove(a.id)}>Remove</button>
          </li>
        ))}
        {items.length === 0 && !adding && <li className="py-3 text-sm text-stone-500">No addresses yet.</li>}
      </ul>
      {adding && (
        <form onSubmit={add} className="mt-4 grid gap-3 border-t border-stone-100 pt-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="label">Label</label>
            <input id="label" name="label" className="field" placeholder="Home, Mum's house…" required />
          </div>
          <div>
            <label className="label" htmlFor="city">City or town</label>
            <select id="city" name="city" className="field" value={city} onChange={(e) => setCity(e.target.value)}>
              <optgroup label="Delivering now">
                {live.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
              </optgroup>
              {soon.length > 0 && (
                <optgroup label="Coming soon">
                  {soon.map((c) => <option key={c.name} value={c.name}>{c.name} (coming soon)</option>)}
                </optgroup>
              )}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="suburb">Suburb</label>
            <input id="suburb" name="suburb" className="field" list="suburbs" required placeholder={suburbs.length ? `e.g. ${suburbs[0]}` : "Your suburb"} key={city} />
            <datalist id="suburbs">{suburbs.map((s) => <option key={s} value={s} />)}</datalist>
          </div>
          {place && !place.live && (
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 sm:col-span-2">
              We&apos;re not delivering in {place.name} yet. You can still save this address: it will start working the day we launch there.
            </p>
          )}
          <div className="sm:col-span-2">
            <label className="label" htmlFor="line1">Street address</label>
            <input id="line1" name="line1" className="field" placeholder="24 Kingsmead Road" required />
          </div>
          <div>
            <label className="label" htmlFor="recipientName">Recipient</label>
            <input id="recipientName" name="recipientName" className="field" defaultValue={defaultName} required />
          </div>
          <div>
            <label className="label" htmlFor="recipientPhone">Recipient phone</label>
            <input id="recipientPhone" name="recipientPhone" type="tel" className="field" defaultValue={"0" + defaultPhone.slice(4)} required />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="landmark">Landmark (optional)</label>
            <input id="landmark" name="landmark" className="field" placeholder="Opposite the church, green gate" />
          </div>
          {error && <p className="error-box sm:col-span-2">{error}</p>}
          <div className="flex gap-2 sm:col-span-2">
            <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save address"}</button>
            {items.length > 0 && <button type="button" className="btn-ghost" onClick={() => setAdding(false)}>Cancel</button>}
          </div>
        </form>
      )}
    </section>
  );
}
