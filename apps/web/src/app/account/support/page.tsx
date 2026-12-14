import type { Metadata } from "next";
import Link from "next/link";
import { TICKET_CATEGORY_LABELS, TICKET_STATUS_LABELS, type TicketCategory } from "@groceryy/shared";
import { PortalShell } from "@/components/portal-shell";
import { apiGet, requireRole } from "@/lib/api-server";
import { SERVICE_LABELS, when, type OrderSummary } from "@/lib/orders";
import { TICKET_TONE, type TicketSummary } from "@/lib/support";
import { NewTicketForm } from "./new-ticket-form";

export const metadata: Metadata = { title: "Help" };

export default async function SupportListPage({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const me = await requireRole(["customer"], "/account/support");
  const { order } = await searchParams;
  const [tickets, orders] = await Promise.all([apiGet<TicketSummary[]>("/me/tickets"), apiGet<OrderSummary[]>("/orders")]);
  const list = tickets.ok ? tickets.data : [];
  const orderOptions = (orders.ok ? orders.data : []).slice(0, 30).map((o) => ({ id: o.id, code: o.code, label: `${SERVICE_LABELS[o.service]} · ${o.pickupName}` }));
  return (
    <PortalShell me={me} active="/account">
      <Link href="/account" className="text-sm text-stone-500 hover:underline">← My account</Link>
      <h1 className="mt-2 text-2xl font-bold">Help</h1>
      <p className="mt-1 text-stone-600">Something not right? Tell us and a real person will get back to you.</p>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_380px]">
        <section className="card">
          <h2 className="mb-3 text-lg font-bold">New request</h2>
          <NewTicketForm orders={orderOptions} defaultOrderId={orderOptions.some((o) => o.id === order) ? order : undefined} />
        </section>
        <section className="card p-0">
          <h2 className="p-5 pb-2 text-lg font-bold">Your requests</h2>
          <ul className="divide-y divide-stone-100">
            {list.map((t) => (
              <li key={t.id}>
                <Link href={`/account/support/${t.id}`} className="block px-5 py-3 hover:bg-stone-50">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold">{t.code}</span>
                    <span className={`pill ml-auto ${TICKET_TONE[t.status]}`}>{TICKET_STATUS_LABELS[t.status]}</span>
                  </div>
                  <p className="mt-1 text-sm font-medium">{t.subject}</p>
                  <p className="text-xs text-stone-400">
                    {TICKET_CATEGORY_LABELS[t.category as TicketCategory]}{t.order ? ` · ${t.order.code}` : ""} · {when(t.updatedAt)}
                  </p>
                </Link>
              </li>
            ))}
            {list.length === 0 && <li className="px-5 pb-5 text-sm text-stone-500">No requests yet.</li>}
          </ul>
        </section>
      </div>
    </PortalShell>
  );
}
