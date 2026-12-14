import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatMoney, TICKET_CATEGORY_LABELS, ORDER_STATUS_LABELS, type OrderStatus, type TicketCategory } from "@groceryy/shared";
import { PortalShell } from "@/components/portal-shell";
import { ActionButton, AutoRefresh } from "@/components/order-bits";
import { ReplyForm, Thread } from "@/components/ticket-bits";
import { apiGet, requireRole } from "@/lib/api-server";
import { DESK_STATUS_LABELS, TICKET_TONE, type TicketDetail } from "@/lib/support";
import { CreditRequestForm } from "./desk-forms";

export const metadata: Metadata = { title: "Ticket" };

const CREDIT_TONE: Record<string, string> = { REQUESTED: "text-amber-800", APPROVED: "text-emerald-800", REJECTED: "text-red-700" };

export default async function DeskTicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await requireRole(["support", "admin"], `/support/tickets/${id}`);
  const r = await apiGet<TicketDetail>(`/desk/tickets/${id}`);
  if (!r.ok) notFound();
  const t = r.data;
  const isAdmin = me.roles.includes("admin");
  return (
    <PortalShell me={me} active="/support">
      <AutoRefresh seconds={20} />
      <Link href="/support" className="text-sm text-stone-500 hover:underline">← Support desk</Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{t.subject}</h1>
        <span className={`pill ${TICKET_TONE[t.status]}`}>{DESK_STATUS_LABELS[t.status]}</span>
      </div>
      <p className="mt-1 text-sm text-stone-500">{t.code} · {TICKET_CATEGORY_LABELS[t.category as TicketCategory]}</p>

      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="card">
          <Thread messages={t.messages} customerId={t.customerId} />
          <div className="mt-5 border-t border-stone-100 pt-4">
            <ReplyForm path={`/desk/tickets/${t.id}/messages`} staff />
          </div>
        </section>
        <aside className="space-y-4">
          <section className="card space-y-1 text-sm">
            <p className="font-semibold">{t.customer.name}</p>
            <p><a className="text-emerald-800 underline" href={`tel:${t.customer.phone}`}>{t.customer.phone}</a></p>
            <p className="text-stone-500">Handled by: {t.assignee?.name ?? "nobody yet"}</p>
            {t.assignee?.id !== me.id && <div className="pt-2"><ActionButton label="Assign to me" path={`/desk/tickets/${t.id}/assign-me`} className="btn-ghost text-sm" /></div>}
          </section>
          {t.order && (
            <section className="card text-sm">
              <p className="font-semibold">Order {t.order.code}</p>
              <p className="text-stone-600">{ORDER_STATUS_LABELS[t.order.status as OrderStatus]} · {formatMoney(t.order.totalMinor, t.order.currency)}</p>
              {t.order.creditedMinor ? <p className="text-stone-600">Already credited {formatMoney(t.order.creditedMinor, t.order.currency)}</p> : null}
              {isAdmin && <Link className="mt-1 inline-block text-emerald-800 underline" href={`/admin/orders/${t.order.id}`}>Open in admin</Link>}
            </section>
          )}
          <section className="card space-y-2">
            <p className="text-sm font-semibold">Status</p>
            <div className="flex flex-wrap gap-2">
              {t.status !== "RESOLVED" && <ActionButton label="Mark resolved" path={`/desk/tickets/${t.id}/status`} body={{ status: "RESOLVED" }} className="btn-primary text-sm" />}
              {t.status !== "OPEN" && <ActionButton label="Reopen" path={`/desk/tickets/${t.id}/status`} body={{ status: "OPEN" }} className="btn-ghost text-sm" />}
            </div>
          </section>
          <section className="card space-y-3">
            <p className="text-sm font-semibold">Credit</p>
            {t.credits.map((c) => (
              <p key={c.id} className={`text-sm ${CREDIT_TONE[c.status] ?? ""}`}>
                {formatMoney(c.amountMinor, c.currency)} · {c.status.toLowerCase()} — {c.reason}
              </p>
            ))}
            <CreditRequestForm customerId={t.customerId} ticketId={t.id} orderId={t.order?.id} />
            {isAdmin && <Link href="/admin/approvals" className="block text-xs text-emerald-800 underline">Approve in Admin → Approvals</Link>}
          </section>
        </aside>
      </div>
    </PortalShell>
  );
}
