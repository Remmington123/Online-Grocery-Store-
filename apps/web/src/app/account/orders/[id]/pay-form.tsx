"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from "@groceryy/shared";
import { api, errorMessage } from "@/lib/api-client";

export function PayForm({ orderId, defaultPhone, resubmit }: { orderId: string; defaultPhone: string; resubmit: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(!resubmit);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (!open) {
    return <button className="mt-2 text-sm text-emerald-800 underline" onClick={() => setOpen(true)}>Correct the reference</button>;
  }
  return (
    <form
      className="mt-4 grid gap-3 sm:grid-cols-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setPending(true);
        setError(null);
        try {
          await api("POST", `/orders/${orderId}/payments`, { method: fd.get("method"), payerPhone: fd.get("payerPhone"), customerRef: fd.get("customerRef") });
          setOpen(false);
          router.refresh();
        } catch (err) {
          setError(errorMessage(err));
        } finally {
          setPending(false);
        }
      }}
    >
      <div>
        <label className="label" htmlFor="method">Paid with</label>
        <select id="method" name="method" className="field" defaultValue="ecocash">
          {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="payerPhone">From number</label>
        <input id="payerPhone" name="payerPhone" type="tel" className="field" defaultValue={"0" + defaultPhone.slice(4)} required />
      </div>
      <div>
        <label className="label" htmlFor="customerRef">Transaction reference</label>
        <input id="customerRef" name="customerRef" className="field" placeholder="e.g. MP241214.1530.A12345" required />
      </div>
      {error && <p className="error-box sm:col-span-3">{error}</p>}
      <button className="btn-primary sm:col-span-3" disabled={pending}>{pending ? "Sending…" : "I've paid"}</button>
    </form>
  );
}
