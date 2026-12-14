"use client";

import { useState } from "react";
import { api } from "@/lib/api-client";
import { toMinor, useSubmit } from "@/lib/use-submit";

export function CreditRequestForm({ customerId, ticketId, orderId }: { customerId: string; ticketId: string; orderId?: string }) {
  const [open, setOpen] = useState(false);
  const { pending, error, run } = useSubmit();
  if (!open) return <button className="btn-ghost w-full text-sm" onClick={() => setOpen(true)}>Request credit for customer…</button>;
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        if (await run(() => api("POST", "/desk/credits", { customerId, ticketId, orderId, amountMinor: toMinor(fd.get("amount")), reason: fd.get("reason") }))) setOpen(false);
      }}
    >
      <div>
        <label className="label" htmlFor="amount">Credit (USD)</label>
        <input id="amount" name="amount" className="field" inputMode="decimal" placeholder="2.50" required />
      </div>
      <div>
        <label className="label" htmlFor="reason">Reason (the customer sees this)</label>
        <input id="reason" name="reason" className="field" placeholder="Bread was missing from your order" required minLength={3} maxLength={300} />
      </div>
      {error && <p className="error-box">{error}</p>}
      <div className="flex gap-2">
        <button className="btn-primary text-sm" disabled={pending}>{pending ? "Sending…" : "Ask admin to approve"}</button>
        <button type="button" className="btn-ghost text-sm" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}
