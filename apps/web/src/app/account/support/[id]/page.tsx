import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatMoney, TICKET_CATEGORY_LABELS, TICKET_STATUS_LABELS, type TicketCategory } from "@groceryy/shared";
import { PortalShell } from "@/components/portal-shell";
import { AutoRefresh } from "@/components/order-bits";
import { ReplyForm, Thread } from "@/components/ticket-bits";
import { apiGet, requireRole } from "@/lib/api-server";
import { TICKET_TONE, type TicketDetail } from "@/lib/support";

export const metadata: Metadata = { title: "Help request" };

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await requireRole(["customer"], `/account/support/${id}`);
  const r = await apiGet<TicketDetail>(`/me/tickets/${id}`);
  if (!r.ok) notFound();
  const t = r.data;
  return (
    <PortalShell me={me} active="/account">
      <AutoRefresh seconds={20} />
      <Link href="/account/support" className="text-sm text-stone-500 hover:underline">← Help</Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{t.subject}</h1>
        <span className={`pill ${TICKET_TONE[t.status]}`}>{TICKET_STATUS_LABELS[t.status]}</span>
      </div>
      <p className="mt-1 text-sm text-stone-500">
        {t.code} · {TICKET_CATEGORY_LABELS[t.category as TicketCategory]}
        {t.order && <> · order <Link className="underline" href={`/account/orders/${t.order.id}`}>{t.order.code}</Link></>}
      </p>
      {t.credits.length > 0 && (
        <div className="mt-4 rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900">
          {t.credits.map((c) => <p key={c.id}>✓ {formatMoney(c.amountMinor, c.currency)} added to your Groceryy credit.</p>)}
        </div>
      )}
      <section className="card mt-5">
        <Thread messages={t.messages} customerId={t.customerId} />
        <div className="mt-5 border-t border-stone-100 pt-4">
          <ReplyForm path={`/me/tickets/${t.id}/messages`} />
          {t.status === "RESOLVED" && <p className="mt-2 text-xs text-stone-500">This request is resolved. Replying will reopen it.</p>}
        </div>
      </section>
    </PortalShell>
  );
}
