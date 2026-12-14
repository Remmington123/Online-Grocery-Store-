"use client";

import { useState } from "react";
import { formatMoney, PRODUCT_CATEGORIES } from "@groceryy/shared";
import { api } from "@/lib/api-client";
import { toMinor, useSubmit } from "@/lib/use-submit";

export type Product = {
  id: string; name: string; brand: string | null; size: string | null; category: string; description: string | null;
  priceMinor: number; stockQty: number | null; active: boolean;
};

function fromForm(fd: FormData) {
  const stock = String(fd.get("stockQty") ?? "").trim();
  const s = (k: string) => String(fd.get(k) ?? "").trim() || undefined;
  return {
    name: s("name"), brand: s("brand"), size: s("size"), category: fd.get("category"), description: s("description"),
    priceMinor: toMinor(fd.get("price")),
    stockQty: stock === "" ? null : Number(stock),
    active: fd.get("active") === "on",
  };
}

function Fields({ p }: { p?: Product }) {
  return (
    <div className="grid gap-3 sm:grid-cols-6">
      <div className="sm:col-span-2"><label className="label">Name</label><input name="name" className="field" defaultValue={p?.name} required maxLength={120} /></div>
      <div><label className="label">Brand</label><input name="brand" className="field" defaultValue={p?.brand ?? ""} maxLength={60} /></div>
      <div><label className="label">Size</label><input name="size" className="field" defaultValue={p?.size ?? ""} placeholder="2 kg" maxLength={40} /></div>
      <div className="sm:col-span-2">
        <label className="label">Aisle</label>
        <select name="category" className="field" defaultValue={p?.category ?? "Pantry"}>
          {PRODUCT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div><label className="label">Price (USD)</label><input name="price" className="field" inputMode="decimal" defaultValue={p ? (p.priceMinor / 100).toFixed(2) : ""} required /></div>
      <div><label className="label">Stock</label><input name="stockQty" className="field" inputMode="numeric" defaultValue={p?.stockQty ?? ""} placeholder="not tracked" /></div>
      <div className="sm:col-span-3"><label className="label">Description</label><input name="description" className="field" defaultValue={p?.description ?? ""} maxLength={400} /></div>
      <label className="mt-6 flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={p?.active ?? true} /> On sale</label>
    </div>
  );
}

export function NewProduct({ storeId }: { storeId: string }) {
  const [open, setOpen] = useState(false);
  const { pending, error, run } = useSubmit();
  if (!open) return <button className="btn-primary" onClick={() => setOpen(true)}>Add product</button>;
  return (
    <form
      className="card space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        if (await run(() => api("POST", `/merchant/stores/${storeId}/products`, fromForm(new FormData(form))))) form.reset();
      }}
    >
      <h2 className="font-bold">New product</h2>
      <Fields />
      {error && <p className="error-box">{error}</p>}
      <div className="flex gap-2">
        <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save and add another"}</button>
        <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Done</button>
      </div>
    </form>
  );
}

export function ProductRow({ storeId, p }: { storeId: string; p: Product }) {
  const [editing, setEditing] = useState(false);
  const { pending, error, run } = useSubmit();
  if (editing) {
    return (
      <li className="py-3">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run(() => api("PUT", `/merchant/stores/${storeId}/products/${p.id}`, fromForm(new FormData(e.currentTarget))))) setEditing(false);
          }}
        >
          <Fields p={p} />
          {error && <p className="error-box">{error}</p>}
          <div className="flex gap-2">
            <button className="btn-primary py-1.5 text-sm" disabled={pending}>Save</button>
            <button type="button" className="btn-ghost py-1.5 text-sm" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      </li>
    );
  }
  return (
    <li className={`flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm ${p.active ? "" : "text-stone-400"}`}>
      <span className="flex-1 font-medium">{[p.brand, p.name, p.size].filter(Boolean).join(" ")}</span>
      <span className="text-xs text-stone-500">{p.category}</span>
      <span className={`w-24 text-right text-xs ${p.stockQty !== null && p.stockQty <= 5 ? "font-semibold text-amber-800" : "text-stone-500"}`}>
        {p.stockQty === null ? "not tracked" : `${p.stockQty} in stock`}
      </span>
      <span className="w-20 text-right font-semibold tabular-nums">{formatMoney(p.priceMinor, "USD")}</span>
      {!p.active && <span className="pill bg-stone-200 text-stone-700">hidden</span>}
      <button className="text-emerald-800 underline" onClick={() => setEditing(true)}>Edit</button>
    </li>
  );
}
