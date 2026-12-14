"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatMoney, parseMajor, type Currency } from "@groceryy/shared";
import { ItemPill } from "@/components/order-bits";
import { PhotoUpload } from "@/components/photos";
import { api, errorMessage } from "@/lib/api-client";
import type { OrderItem } from "@/lib/orders";

function useSubmit() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(fn: () => Promise<unknown>) {
    setPending(true);
    setError(null);
    try {
      await fn();
      router.refresh();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setPending(false);
    }
  }
  return { pending, error, setError, run };
}

export function ItemEditor({ orderId, item, editable, currency, allowSwap }: { orderId: string; item: OrderItem; editable: boolean; currency: Currency; allowSwap: boolean }) {
  const [mode, setMode] = useState<"none" | "found" | "swap">("none");
  const { pending, error, setError, run } = useSubmit();
  const path = `/work/jobs/${orderId}/items/${item.id}`;
  const locked = item.status === "SUB_APPROVED" || item.status === "SUB_REJECTED";

  return (
    <li className="py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{item.name}</span>
        <span className="text-stone-500">× {item.quantity}</span>
        {item.note && <span className="text-stone-400">({item.note})</span>}
        <span className="ml-auto"><ItemPill status={item.status} /></span>
        {item.actualPriceMinor !== null && <span className="tabular-nums">{formatMoney(item.actualPriceMinor, currency)}</span>}
      </div>
      {item.subName && <p className="mt-1 text-stone-600">Swap: {item.subName} ({formatMoney(item.subPriceMinor ?? 0, currency)})</p>}
      {editable && item.status === "SUB_PROPOSED" && (
        <div className="mt-2"><PhotoUpload orderId={orderId} kind="SUBSTITUTION" itemId={item.id} label="Show the customer a photo" /></div>
      )}
      {editable && !locked && (
        <div className="mt-2 flex flex-wrap gap-2">
          <button className="btn-ghost py-1 text-sm" onClick={() => setMode(mode === "found" ? "none" : "found")}>Found</button>
          <button className="btn-ghost py-1 text-sm" disabled={pending} onClick={() => run(() => api("POST", path, { status: "UNAVAILABLE" }))}>Not available</button>
          {allowSwap && <button className="btn-ghost py-1 text-sm" onClick={() => setMode(mode === "swap" ? "none" : "swap")}>Suggest swap</button>}
        </div>
      )}
      {mode !== "none" && (
        <form
          className="mt-2 flex flex-wrap items-end gap-2 rounded-xl bg-stone-50 p-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const price = parseMajor(String(fd.get("price")));
            if (price === null) return setError("Enter the price like 2.50");
            const body = mode === "found" ? { status: "FOUND", actualPriceMinor: price } : { status: "SUB_PROPOSED", subName: fd.get("subName"), subPriceMinor: price, subNote: fd.get("subNote") };
            if (await run(() => api("POST", path, body))) setMode("none");
          }}
        >
          {mode === "swap" && (
            <>
              <input name="subName" className="field w-48" placeholder="Replacement" required />
              <input name="subNote" className="field w-48" placeholder="Why / size (optional)" />
            </>
          )}
          <input name="price" className="field w-28" inputMode="decimal" placeholder="Price $" required autoFocus />
          <button className="btn-primary py-2 text-sm" disabled={pending}>{mode === "found" ? "Save" : "Ask customer"}</button>
        </form>
      )}
      {error && <p className="mt-1 text-red-700">{error}</p>}
    </li>
  );
}

export function ReceiptForm({ orderId, suggestedMinor }: { orderId: string; suggestedMinor: number }) {
  const { pending, error, setError, run } = useSubmit();
  return (
    <form
      className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const total = parseMajor(String(fd.get("total")));
        if (total === null) return setError("Enter the receipt total like 43.20");
        if (!confirm(`Submit receipt total of $${(total / 100).toFixed(2)}? This can't be changed afterwards.`)) return;
        await run(() => api("POST", `/work/jobs/${orderId}/receipt`, { actualGoodsMinor: total, receiptRef: fd.get("ref") }));
      }}
    >
      <div>
        <label className="label" htmlFor="total">Receipt total</label>
        <input id="total" name="total" className="field" inputMode="decimal" defaultValue={(suggestedMinor / 100).toFixed(2)} required />
      </div>
      <div>
        <label className="label" htmlFor="ref">Receipt / till number</label>
        <input id="ref" name="ref" className="field" placeholder="e.g. TILL 3 #004512" required />
      </div>
      <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Finish shopping"}</button>
      <p className="text-xs text-stone-500 sm:col-span-3">Keep the paper receipt and hand it over with the groceries. Photo upload is coming soon.</p>
      {error && <p className="error-box sm:col-span-3">{error}</p>}
    </form>
  );
}

export function DeliverForm({ orderId, defaultName }: { orderId: string; defaultName: string }) {
  const { pending, error, run } = useSubmit();
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        await run(() => api("POST", `/work/jobs/${orderId}/deliver`, { receivedBy: new FormData(e.currentTarget).get("receivedBy") }));
      }}
    >
      <div>
        <label className="label" htmlFor="receivedBy">Received by</label>
        <input id="receivedBy" name="receivedBy" className="field" defaultValue={defaultName} required />
      </div>
      <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Mark delivered"}</button>
      {error && <p className="w-full text-red-700">{error}</p>}
    </form>
  );
}
