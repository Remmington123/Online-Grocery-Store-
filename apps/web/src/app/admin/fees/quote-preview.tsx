"use client";

import { useState } from "react";
import { formatMoney, parseMajor, type Quote } from "@groceryy/shared";
import { api, errorMessage } from "@/lib/api-client";

type QuoteResponse = Quote & { zoneName: string | null; delivers: boolean };

/** Shows exactly what a customer would be quoted with the current rules. */
/** Pick a zone directly, so fees can be checked in a city before it goes live. */
export function QuotePreview({ zones }: { zones: { id: string; name: string; city: string }[] }) {
  const [q, setQ] = useState<QuoteResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const goodsMinor = parseMajor(String(fd.get("goods") || "0"));
    if (goodsMinor === null) return setError("Enter an amount like 40.00");
    try {
      setError(null);
      setQ(
        await api<QuoteResponse>("POST", "/pricing/quote", {
          service: fd.get("service"),
          zoneId: fd.get("zoneId") || null,
          currency: fd.get("currency"),
          goodsMinor,
          priority: fd.get("priority") === "on",
        }),
      );
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const m = (n: number) => formatMoney(n, q?.currency ?? "USD");
  return (
    <aside className="card h-fit space-y-3">
      <h2 className="text-lg font-bold">Try a quote</h2>
      <form onSubmit={run} className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <label className="label" htmlFor="pservice">Service</label>
          <select id="pservice" name="service" className="field" defaultValue="ANYWHERE">
            <option value="ANYWHERE">Shop Anywhere</option>
            <option value="DELIVER">Deliver for Me</option>
            <option value="ONLINE">Shop Online</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="pzone">Zone</label>
          <select id="pzone" name="zoneId" className="field">
            {zones.map((z) => <option key={z.id} value={z.id}>{z.city} · {z.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="pgoods">Groceries</label>
          <input id="pgoods" name="goods" className="field" inputMode="decimal" defaultValue="40.00" />
        </div>
        <div>
          <label className="label" htmlFor="pcur">Currency</label>
          <select id="pcur" name="currency" className="field"><option>USD</option><option>ZWG</option></select>
        </div>
        <label className="flex items-center gap-2 self-end pb-3 text-sm">
          <input type="checkbox" name="priority" className="h-4 w-4 accent-emerald-700" /> Priority
        </label>
        <button className="btn-primary col-span-2">Calculate</button>
      </form>
      {error && <p className="error-box">{error}</p>}
      {q && (
        <div className="space-y-1 border-t border-stone-100 pt-3 text-sm">
          {!q.delivers && <p className="error-box">That suburb isn&apos;t in any delivery zone yet.</p>}
          {q.zoneName && <p className="text-stone-500">Zone: {q.zoneName}</p>}
          <Row label="Groceries (estimate)" v={m(q.goodsMinor)} />
          {q.bufferMinor > 0 && <Row label="Shopping buffer (unspent part returned)" v={m(q.bufferMinor)} />}
          {q.fees.map((f) => <Row key={f.type} label={f.label} v={m(f.amountMinor)} />)}
          <div className="flex justify-between border-t border-stone-100 pt-2 text-base font-bold"><span>Customer pays up front</span><span className="tabular-nums">{m(q.totalMinor)}</span></div>
          {q.belowMinimum && <p className="text-amber-800">Below the minimum order of {m(q.minimumOrderMinor)}.</p>}
        </div>
      )}
    </aside>
  );
}

function Row({ label, v }: { label: string; v: string }) {
  return <div className="flex justify-between gap-2"><span className="text-stone-600">{label}</span><span className="tabular-nums">{v}</span></div>;
}
