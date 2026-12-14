import type { Metadata } from "next";
import Link from "next/link";
import { TICKET_CATEGORY_LABELS, TICKET_STATUSES, type TicketCategory, type TicketStatus } from "@groceryy/shared";
import { PortalShell } from "@/components/portal-shell";
import { AutoRefresh } from "@/components/order-bits";
import { apiGet, requireRole } from "@/lib/api-server";
import { when } from "@/lib/orders";
import { DESK_STATUS_LABELS, TICKET_TONE, type TicketSummary } from "@/lib/support";
import { CustomerLookup } from "./customer-lookup";

export const metadata: Metadata = { title: "Support desk" };

export default async function SupportPage({ searchParams }: { searchParams: Promise<{ status?: string; mine?: string }> }) {
  const me = await requireRole(["support", "admin"], "/support");
  const sp = await searchParams;
  const status = TICKET_STATUSES.includes(sp.status as TicketStatus) ? (sp.status as TicketStatus) : sp.status === "all" ? undefined : "OPEN";
  const qs = new URLSearchParams({ ...(status ? { status } : {}), ...(sp.mine ? { mine: "1" } : {}) });
  const r = await apiGet<TicketSummary[]>(`/desk/tickets?${qs}`);
  const list = r.ok ? r.data : [];
  const tab = (label: string, href: string, on: boolean) => (
    <Link key={href} href={href} className={`rounded-full px-3 py-1.5 text-sm ${on ? "bg-stone-900 text-white" : "bg-stone-100 text-stone-700 hover:bg-stone-200"}`}>{label}</Link>
  );
  return (
    <PortalShell me={me} active="/support">
      <AutoRefresh seconds={30} />
      <h1 className="text-2xl font-bold">Support desk</h1>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <section className="card p-0">
          <div className="flex flex-wrap gap-2 p-4">
            {TICKET_STATUSES.map((s) => tab(DESK_STATUS_LABELS[s], `/support?status=${s}${sp.mine ? "&mine=1" : ""}`, status === s))}
            {tab("All", `/support?status=all${sp.mine ? "&mine=1" : ""}`, !status)}
            <span className="ml-auto">{tab(sp.mine ? "Mine only ✓" : "Mine only", `/support?status=${status ?? "all"}${sp.mine ? "" : "&mine=1"}`, !!sp.mine)}</span>
          </div>
          <ul className="divide-y divide-stone-100 border-t border-stone-100">
            {list.map((t) => (
              <li key={t.id}>
                <Link href={`/support/tickets/${t.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-stone-50">
                  <span className="font-mono text-xs font-semibold">{t.code}</span>
                  <span className="font-medium">{t.subject}</span>
                  <span className={`pill ml-auto ${TICKET_TONE[t.status]}`}>{DESK_STATUS_LABELS[t.status]}</span>
                  <span className="w-full text-xs text-stone-500">
                    {t.customer?.name} · {TICKET_CATEGORY_LABELS[t.category as TicketCategory]}{t.order ? ` · ${t.order.code}` : ""} · updated {when(t.updatedAt)}
                    {t.assignee ? ` · ${t.assignee.name}` : " · unassigned"}
                  </span>
                </Link>
              </li>
            ))}
            {list.length === 0 && <li className="px-4 py-6 text-center text-sm text-stone-500">Nothing here. 🎉</li>}
          </ul>
        </section>
        <CustomerLookup />
      </div>
    </PortalShell>
  );
}
