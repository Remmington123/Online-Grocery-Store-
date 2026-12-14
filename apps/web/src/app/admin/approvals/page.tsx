import type { Metadata } from "next";
import Link from "next/link";
import { formatMoney, PAYMENT_METHOD_LABELS, type PaymentMethod } from "@groceryy/shared";
import { PortalShell } from "@/components/portal-shell";
import { apiGet, requireRole } from "@/lib/api-server";
import { when } from "@/lib/orders";
import { ADMIN_NAV } from "../nav";
import { CashoutDecision, CreditDecision } from "./approval-forms";

export const metadata: Metadata = { title: "Approvals" };

type Credit = { id: string; amountMinor: number; currency: "USD"; reason: string; status: string; createdAt: string; customer: { name: string; phone: string }; ticket: { id: string; code: string } | null };
type Cashout = { id: string; amountMinor: number; currency: "USD"; method: string; toPhone: string; status: string; ref: string | null; createdAt: string; customer: { name: string; phone: string } };

export default async function ApprovalsPage() {
  const me = await requireRole(["admin"], "/admin/approvals");
  const [credits, cashouts, recentCredits, recentCashouts] = await Promise.all([
    apiGet<Credit[]>("/desk/credits?status=REQUESTED"),
    apiGet<Cashout[]>("/admin/cashouts?status=REQUESTED"),
    apiGet<Credit[]>("/desk/credits"),
    apiGet<Cashout[]>("/admin/cashouts"),
  ]);
  const cr = credits.ok ? credits.data : [];
  const co = cashouts.ok ? cashouts.data : [];
  const history = [
    ...(recentCredits.ok ? recentCredits.data : []).filter((c) => c.status !== "REQUESTED").map((c) => ({ id: c.id, at: c.createdAt, text: `Credit ${formatMoney(c.amountMinor, c.currency)} to ${c.customer.name}: ${c.reason}`, status: c.status })),
    ...(recentCashouts.ok ? recentCashouts.data : []).filter((c) => c.status !== "REQUESTED").map((c) => ({ id: c.id, at: c.createdAt, text: `Cash-out ${formatMoney(c.amountMinor, c.currency)} to ${c.toPhone}${c.ref ? ` (ref ${c.ref})` : ""}`, status: c.status === "APPROVED" ? "PAID" : c.status })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20);
  return (
    <PortalShell me={me} active="/admin" subnav={ADMIN_NAV}>
      <h1 className="text-2xl font-bold">Approvals</h1>
      <p className="mt-1 text-sm text-stone-600">Anything that moves customer money waits here for an admin.</p>
      <div className="mt-5 grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="text-lg font-bold">Credits requested by support</h2>
          <ul className="mt-3 space-y-4">
            {cr.map((c) => (
              <li key={c.id} className="rounded-xl border border-stone-200 p-3">
                <p className="font-semibold">{formatMoney(c.amountMinor, c.currency)} → {c.customer.name} <span className="font-normal text-stone-500">({c.customer.phone})</span></p>
                <p className="text-sm text-stone-600">{c.reason}</p>
                <p className="mb-2 text-xs text-stone-400">{when(c.createdAt)}{c.ticket && <> · <Link className="underline" href={`/support/tickets/${c.ticket.id}`}>{c.ticket.code}</Link></>}</p>
                <CreditDecision id={c.id} />
              </li>
            ))}
            {cr.length === 0 && <li className="text-sm text-stone-500">Nothing to approve.</li>}
          </ul>
        </section>
        <section className="card">
          <h2 className="text-lg font-bold">Cash-outs to pay</h2>
          <p className="text-xs text-stone-500">Send the money from the business account first, then record the reference here.</p>
          <ul className="mt-3 space-y-4">
            {co.map((c) => (
              <li key={c.id} className="rounded-xl border border-stone-200 p-3">
                <p className="font-semibold">{formatMoney(c.amountMinor, c.currency)} → {c.toPhone} <span className="font-normal text-stone-500">via {PAYMENT_METHOD_LABELS[c.method as PaymentMethod] ?? c.method}</span></p>
                <p className="mb-2 text-xs text-stone-400">{c.customer.name} ({c.customer.phone}) · {when(c.createdAt)}</p>
                <CashoutDecision id={c.id} />
              </li>
            ))}
            {co.length === 0 && <li className="text-sm text-stone-500">Nothing to pay.</li>}
          </ul>
        </section>
      </div>
      {history.length > 0 && (
        <section className="card mt-6">
          <h2 className="text-lg font-bold">Recently decided</h2>
          <ul className="mt-2 divide-y divide-stone-100 text-sm">
            {history.map((h) => (
              <li key={h.id} className="flex gap-3 py-2"><span className="flex-1">{h.text}</span><span className="text-stone-500">{h.status.toLowerCase()}</span></li>
            ))}
          </ul>
        </section>
      )}
    </PortalShell>
  );
}
