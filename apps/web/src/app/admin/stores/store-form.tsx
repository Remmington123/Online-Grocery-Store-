"use client";

import { useState } from "react";
import { STORE_STATUSES } from "@groceryy/shared";
import { api } from "@/lib/api-client";
import { useSubmit } from "@/lib/use-submit";

export type AdminStore = {
  id: string; name: string; slug: string; description: string | null; address: string; suburb: string; city: string; phone: string | null; hours: string | null;
  status: "PENDING" | "ACTIVE" | "SUSPENDED"; commissionBp: number;
};

/** Create (no store) or edit a store. Commission is entered as a percentage. */
/** Every city (live or not) with the suburbs of its zones: stores can be signed up before a city launches. */
export type CityOption = { name: string; active: boolean; suburbs: string[] };

export function StoreForm({ store, cities }: { store?: AdminStore; cities: CityOption[] }) {
  const { pending, error, run, router } = useSubmit();
  const [city, setCity] = useState(store?.city ?? cities.find((c) => c.active)?.name ?? "Harare");
  const suburbs = cities.find((c) => c.name === city)?.suburbs ?? [];
  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const s = (k: string) => String(fd.get(k) ?? "").trim() || undefined;
        const pct = s("commission");
        const body = {
          name: s("name"), description: s("description"), address: s("address"), suburb: s("suburb"), city, phone: s("phone"), hours: s("hours"),
          status: s("status"), commissionBp: pct === undefined ? undefined : Math.round(Number(pct) * 100),
        };
        void run(
          () => (store ? api("PUT", `/admin/stores/${store.id}`, body) : api<{ id: string }>("POST", "/admin/stores", body)),
          (r) => !store && router.push(`/admin/stores/${(r as { id: string }).id}`),
        );
      }}
    >
      <div><label className="label">Store name</label><input name="name" className="field" defaultValue={store?.name} required maxLength={120} /></div>
      <div><label className="label">Phone</label><input name="phone" className="field" defaultValue={store?.phone ?? ""} maxLength={30} /></div>
      <div>
        <label className="label">City or town</label>
        <select className="field" value={city} onChange={(e) => setCity(e.target.value)}>
          {cities.map((c) => <option key={c.name} value={c.name}>{c.name}{c.active ? "" : " (not live yet)"}</option>)}
        </select>
      </div>
      <div><label className="label">Street address</label><input name="address" className="field" defaultValue={store?.address} required maxLength={200} /></div>
      <div>
        <label className="label">Suburb</label>
        <input name="suburb" className="field" list="suburbs" defaultValue={store?.suburb} required maxLength={80} />
        <datalist id="suburbs">{suburbs.map((s) => <option key={s} value={s} />)}</datalist>
      </div>
      <div><label className="label">Opening hours</label><input name="hours" className="field" defaultValue={store?.hours ?? ""} placeholder="Mon–Sat 8:00–18:00" maxLength={120} /></div>
      <div>
        <label className="label">Commission %</label>
        <input name="commission" className="field" inputMode="decimal" defaultValue={store ? store.commissionBp / 100 : ""} placeholder="default from fee rules" />
      </div>
      <div className="sm:col-span-2"><label className="label">Description</label><input name="description" className="field" defaultValue={store?.description ?? ""} maxLength={400} /></div>
      <div>
        <label className="label">Status</label>
        <select name="status" className="field" defaultValue={store?.status ?? "PENDING"}>
          {STORE_STATUSES.map((s) => <option key={s} value={s}>{s === "ACTIVE" ? "Active (customers can order)" : s === "PENDING" ? "Pending (setting up)" : "Suspended"}</option>)}
        </select>
      </div>
      {error && <p className="error-box sm:col-span-2">{error}</p>}
      <div className="sm:col-span-2"><button className="btn-primary" disabled={pending}>{pending ? "Saving…" : store ? "Save changes" : "Create store"}</button></div>
    </form>
  );
}

export function AddMemberForm({ storeId }: { storeId: string }) {
  const { pending, error, run } = useSubmit();
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        if (await run(() => api("POST", `/admin/stores/${storeId}/members`, { phone: new FormData(form).get("phone") }))) form.reset();
      }}
    >
      <input name="phone" className="field flex-1" placeholder="Merchant's phone number" required />
      <button className="btn-ghost" disabled={pending}>Add</button>
      {error && <p className="w-full text-sm text-red-700">{error}</p>}
    </form>
  );
}

export function PayoutForm({ storeId, owedMinor }: { storeId: string; owedMinor: number }) {
  const { pending, error, run } = useSubmit();
  return (
    <form
      className="space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        const amountMinor = Math.round(Number(String(fd.get("amount")).replace(/[$,]/g, "")) * 100);
        if (await run(() => api("POST", `/admin/stores/${storeId}/payouts`, { amountMinor, ref: fd.get("ref") }))) form.reset();
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <input name="amount" className="field" inputMode="decimal" defaultValue={(owedMinor / 100).toFixed(2)} required />
        <input name="ref" className="field" placeholder="Bank / EcoCash ref" required maxLength={80} />
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button className="btn-primary w-full" disabled={pending || owedMinor <= 0}>Record payout</button>
    </form>
  );
}
