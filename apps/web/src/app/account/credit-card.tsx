"use client";

import { useState } from "react";
import { formatMoney, PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from "@groceryy/shared";
import { api } from "@/lib/api-client";
import { toMinor, useSubmit } from "@/lib/use-submit";

type Cashout = { id: string; amountMinor: number; method: string; toPhone: string; status: string; ref: string | null; decisionNote: string | null; createdAt: string };

const LABEL: Record<string, string> = { REQUESTED: "Being processed", APPROVED: "Sent", REJECTED: "Not paid, returned to credit", CANCELLED: "Cancelled" };

/** Credit balance, plus withdrawing it as mobile money. */
export function CreditCard({ balanceMinor, cashouts, phone }: { balanceMinor: number; cashouts: Cashout[]; phone: string }) {
  const [open, setOpen] = useState(false);
  const { pending, error, run } = useSubmit();
  if (balanceMinor <= 0 && cashouts.length === 0) return null;
  return (
    <section className="card">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm text-stone-500">Groceryy credit</p>
          <p className="text-2xl font-bold tabular-nums">{formatMoney(balanceMinor, "USD")}</p>
        </div>
        {balanceMinor >= 100 && !open && <button className="btn-ghost text-sm" onClick={() => setOpen(true)}>Cash out</button>}
      </div>
      <p className="mt-1 text-xs text-stone-500">Used automatically when you choose &ldquo;Pay with my credit&rdquo; on an order.</p>
      {open && (
        <form
          className="mt-4 space-y-3 border-t border-stone-100 pt-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            if (await run(() => api("POST", "/me/cashouts", { amountMinor: toMinor(fd.get("amount")), method: fd.get("method"), toPhone: fd.get("toPhone") }))) setOpen(false);
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="amount">Amount (USD)</label>
              <input id="amount" name="amount" className="field" inputMode="decimal" defaultValue={(balanceMinor / 100).toFixed(2)} required />
            </div>
            <div>
              <label className="label" htmlFor="method">Send to</label>
              <select id="method" name="method" className="field" defaultValue="ecocash">
                {PAYMENT_METHODS.filter((m) => m !== "bank_transfer").map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="toPhone">Number</label>
            <input id="toPhone" name="toPhone" type="tel" className="field" defaultValue={"0" + phone.slice(4)} required />
          </div>
          {error && <p className="error-box">{error}</p>}
          <div className="flex gap-2">
            <button className="btn-primary" disabled={pending}>{pending ? "Sending…" : "Request cash-out"}</button>
            <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
          </div>
          <p className="text-xs text-stone-500">We send it within one working day. The amount is set aside from your credit straight away.</p>
        </form>
      )}
      {cashouts.length > 0 && (
        <ul className="mt-4 space-y-2 border-t border-stone-100 pt-3 text-sm">
          {cashouts.slice(0, 5).map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-x-2">
              <span className="tabular-nums font-medium">{formatMoney(c.amountMinor, "USD")}</span>
              <span className="text-stone-500">to {c.toPhone}</span>
              <span className="ml-auto text-xs text-stone-500">{LABEL[c.status] ?? c.status}{c.ref ? ` · ref ${c.ref}` : ""}</span>
              {c.status === "REQUESTED" && (
                <button className="text-xs text-red-700 underline" disabled={pending} onClick={() => run(() => api("POST", `/me/cashouts/${c.id}/cancel`, {}))}>
                  cancel
                </button>
              )}
              {c.decisionNote && c.status === "REJECTED" && <span className="w-full text-xs text-stone-500">{c.decisionNote}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
