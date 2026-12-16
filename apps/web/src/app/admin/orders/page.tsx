import type { Metadata } from "next";
import Link from "next/link";
import { ORDER_STATUSES, ORDER_STATUS_LABELS, formatMoney } from "@groceryy/shared";
import { PortalShell } from "@/components/portal-shell";
import { AutoRefresh, StatusPill } from "@/components/order-bits";
import { apiGet, requireRole } from "@/lib/api-server";
import { SERVICE_LABELS, when, type Order } from "@/lib/orders";
import { ADMIN_NAV } from "../nav";

export const metadata: Metadata = { title: "Orders" };

type Row = Pick<Order, "id" | "code" | "service" | "status" | "pickupName" | "totalMinor" | "currency" | "createdAt" | "dropoff"> & {
  customer: { name: string; phone: string };
  shopper: { name: string } | null;
  driver: { name: string } | null;
  payments: { id: string }[];
};

/** What needs someone's attention, in the order it usually happens. */
const NEEDS_ACTION: Record<string, string> = {
  AWAITING_PAYMENT: "Check payment",
  FUNDED: "Assign shopper",
  TOP_UP_REQUIRED: "Check top-up",
  AWAITING_PICKUP: "Driver needed?",
};

export default async function AdminOrdersPage({ searchParams }: PageProps<"/admin/orders">) {
  const me = await requireRole(["admin"], "/admin/orders");
  const sp = await searchParams;
  const filter = typeof sp.status === "string" ? sp.status : "";
  const city = typeof sp.city === "string" ? sp.city : "";
  const qs = new URLSearchParams({ ...(filter ? { status: filter } : {}), ...(city ? { city } : {}) }).toString();
  const [r, cities] = await Promise.all([apiGet<Row[]>(`/admin/orders${qs ? `?${qs}` : ""}`), apiGet<{ name: string; active: boolean }[]>("/admin/pricing/cities")]);
  const rows = r.ok ? r.data : [];
  const live = (cities.ok ? cities.data : []).filter((c) => c.active);
  const withCity = (href: string) => (city ? `${href}${href.includes("?") ? "&" : "?"}city=${encodeURIComponent(city)}` : href);
  return (
    <PortalShell me={me} active="/admin" subnav={ADMIN_NAV}>
      <AutoRefresh seconds={15} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Orders</h1>
        {live.length > 1 && (
          <form className="flex gap-2" action="/admin/orders">
            {filter && <input type="hidden" name="status" value={filter} />}
            <select name="city" defaultValue={city} className="field w-auto py-1.5 text-sm" aria-label="City">
              <option value="">All cities</option>
              {live.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
            </select>
            <button className="btn-ghost py-1.5 text-sm">Show</button>
          </form>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-1 text-sm">
        <Link href={withCity("/admin/orders")} className={`rounded-full px-3 py-1 ${!filter ? "bg-stone-800 text-white" : "bg-white ring-1 ring-stone-200"}`}>All</Link>
        {ORDER_STATUSES.map((s) => (
          <Link key={s} href={withCity(`/admin/orders?status=${s}`)} className={`rounded-full px-3 py-1 ${filter === s ? "bg-stone-800 text-white" : "bg-white ring-1 ring-stone-200"}`}>
            {ORDER_STATUS_LABELS[s]}
          </Link>
        ))}
      </div>
      <section className="card mt-4 overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Order</th><th>Customer</th><th>From → to</th><th>Team</th><th>Total</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((o) => {
              const action = o.status === "AWAITING_PAYMENT" && o.payments.length === 0 ? null : o.status === "AWAITING_PICKUP" && o.driver ? null : NEEDS_ACTION[o.status];
              return (
                <tr key={o.id}>
                  <td>
                    <Link href={`/admin/orders/${o.id}`} className="font-mono font-semibold text-emerald-800 hover:underline">{o.code}</Link>
                    <p className="text-xs text-stone-500">{SERVICE_LABELS[o.service]} · {when(o.createdAt)}</p>
                  </td>
                  <td>{o.customer.name}<p className="text-xs text-stone-500">{o.customer.phone}</p></td>
                  <td>{o.pickupName} → {o.dropoff.suburb}{o.dropoff.city ? `, ${o.dropoff.city}` : ""}</td>
                  <td className="text-xs">{o.shopper && <p>🛒 {o.shopper.name}</p>}{o.driver && <p>🛵 {o.driver.name}</p>}</td>
                  <td className="tabular-nums">{formatMoney(o.totalMinor, o.currency)}</td>
                  <td className="space-y-1">
                    <StatusPill status={o.status} />
                    {action && <p><span className="pill bg-red-100 text-red-900">⚑ {action}</span></p>}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={6} className="text-stone-500">No orders.</td></tr>}
          </tbody>
        </table>
      </section>
    </PortalShell>
  );
}
