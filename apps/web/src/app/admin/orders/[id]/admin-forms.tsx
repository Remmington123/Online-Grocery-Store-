"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatMoney, type Currency } from "@groceryy/shared";
import { api, errorMessage } from "@/lib/api-client";

export type StaffOption = {
  id: string; name: string; phone: string; canShop: boolean; canDrive: boolean; maxFloatMinor: number; outstandingFloatMinor: number;
  availability?: "ONLINE" | "BUSY" | "OFFLINE"; activeJobs?: number; ratingAvg?: number | null; ratingCount?: number; homeZone?: { name: string } | null;
};

function describe(o: StaffOption) {
  const bits = [o.availability === "ONLINE" ? "online" : o.availability === "BUSY" ? "busy" : "offline", `${o.activeJobs ?? 0} job${o.activeJobs === 1 ? "" : "s"}`];
  if (o.ratingCount) bits.push(`★ ${o.ratingAvg?.toFixed(1)} (${o.ratingCount})`);
  if (o.homeZone) bits.push(o.homeZone.name);
  return bits.join(" · ");
}

function useRun() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setPending(true);
    setError(null);
    try {
      await fn();
      router.refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(false);
    }
  };
  return { pending, error, run };
}

export function PaymentReview({ paymentId, customerRef, amount }: { paymentId: string; customerRef: string; amount: string }) {
  const { pending, error, run } = useRun();
  return (
    <form
      className="mt-2 flex flex-wrap items-end gap-2 rounded-xl bg-amber-50 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const ref = String(new FormData(e.currentTarget).get("ref"));
        if (!confirm(`Confirm you've seen ${amount} arrive (ref ${ref})? This releases the order.`)) return;
        run(() => api("POST", `/admin/payments/${paymentId}/confirm`, { ref }));
      }}
    >
      <div>
        <label className="label" htmlFor={`ref-${paymentId}`}>Reference on our statement</label>
        <input id={`ref-${paymentId}`} name="ref" className="field" defaultValue={customerRef} required />
      </div>
      <button className="btn-primary" disabled={pending}>Confirm received</button>
      <button
        type="button"
        className="btn-danger"
        disabled={pending}
        onClick={() => {
          const reason = prompt("Why? The customer will see this.", "No matching payment found");
          if (reason) run(() => api("POST", `/admin/payments/${paymentId}/reject`, { reason }));
        }}
      >
        Not found
      </button>
      {error && <p className="w-full text-sm text-red-700">{error}</p>}
    </form>
  );
}

export function AssignForm({ orderId, kind, options, floatMinor, currency, current }: { orderId: string; kind: "shopper" | "driver"; options: StaffOption[]; floatMinor?: number; currency: Currency; current?: string }) {
  const { pending, error, run } = useRun();
  const usable = options.filter((o) => (kind === "shopper" ? o.canShop : o.canDrive));
  const m = (n: number) => formatMoney(n, currency);
  return (
    <form
      className="mt-1 flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const body = kind === "shopper" ? { shopperId: fd.get("who"), floatRef: fd.get("floatRef") } : { driverId: fd.get("who") };
        run(() => api("POST", `/admin/orders/${orderId}/assign`, body));
      }}
    >
      <select name="who" className="field w-auto max-w-full" defaultValue={current ?? usable[0]?.id ?? ""} required aria-label={`Choose ${kind}`}>
        <option value="" disabled>Choose {kind}…</option>
        {usable.map((o, i) => (
          <option key={o.id} value={o.id}>
            {i === 0 && !current ? "★ Suggested: " : ""}{o.name} — {describe(o)}{kind === "shopper" ? ` · holding ${m(o.outstandingFloatMinor)} of ${m(o.maxFloatMinor)}` : ""}
          </option>
        ))}
      </select>
      {kind === "shopper" && (
        <input name="floatRef" className="field w-56" placeholder={`Ref for ${m(floatMinor ?? 0)} sent`} required aria-label="Float reference" />
      )}
      <button className="btn-primary" disabled={pending}>{current ? "Change driver" : "Assign"}</button>
      {kind === "shopper" && <p className="w-full text-xs text-stone-500">Send the shopper {m(floatMinor ?? 0)} (groceries + buffer) first, then record the reference here.</p>}
      {usable.length === 0 && <p className="w-full text-sm text-amber-800">No active {kind}s. Grant the role in Users & roles.</p>}
      {error && <p className="w-full text-sm text-red-700">{error}</p>}
    </form>
  );
}

export function RefForm({ path, label, placeholder }: { path: string; label: string; placeholder: string }) {
  const { pending, error, run } = useRun();
  return (
    <form
      className="mt-2 flex flex-wrap gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => api("POST", path, { ref: new FormData(e.currentTarget).get("ref") }));
      }}
    >
      <input name="ref" className="field w-56" placeholder={placeholder} required aria-label="Reference" />
      <button className="btn-ghost" disabled={pending}>{label}</button>
      {error && <p className="w-full text-sm text-red-700">{error}</p>}
    </form>
  );
}
