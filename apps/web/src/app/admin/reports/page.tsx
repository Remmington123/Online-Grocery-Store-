import type { Metadata } from "next";
import { formatMoney, ORDER_STATUS_LABELS, type OrderStatus } from "@groceryy/shared";
import { PortalShell } from "@/components/portal-shell";
import { apiGet, requireRole } from "@/lib/api-server";
import { SERVICE_LABELS } from "@/lib/orders";
import { ADMIN_NAV } from "../nav";

export const metadata: Metadata = { title: "Reports" };

type Report = {
  from: string; to: string;
  byService: { service: keyof typeof SERVICE_LABELS; orders: number; totalMinor: number }[];
  byStatus: { status: OrderStatus; orders: number }[];
  delivered: { orders: number; goodsMinor: number; feesMinor: number; creditedMinor: number };
  revenue: { feesMinor: number; commissionMinor: number; goodwillMinor: number };
  ratings: { target: string; avg: number | null; count: number }[];
  topStores: { name: string; orders: number; salesMinor: number }[];
  daily: { day: string; orders: number; delivered: number; totalMinor: number }[];
};

const usd = (n: number) => formatMoney(n, "USD");
const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Africa/Harare" });

/** The last 30 days, as Harare dates. */
function last30Days() {
  const now = new Date();
  return { from: ymd(new Date(now.getTime() - 29 * 86_400_000)), to: ymd(now) };
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; city?: string }> }) {
  const me = await requireRole(["admin"], "/admin/reports");
  const sp = await searchParams;
  const fallback = last30Days();
  const to = sp.to ?? fallback.to;
  const from = sp.from ?? fallback.from;
  const city = sp.city || "";
  const qs = new URLSearchParams({ from, to, ...(city ? { city } : {}) }).toString();
  const [r, cities] = await Promise.all([apiGet<Report>(`/admin/reports?${qs}`), apiGet<{ name: string; zones: number }[]>("/admin/pricing/cities")]);
  const rep = r.ok ? r.data : null;
  const peak = rep ? Math.max(1, ...rep.daily.map((d) => d.orders)) : 1;
  return (
    <PortalShell me={me} active="/admin" subnav={ADMIN_NAV}>
      <h1 className="text-2xl font-bold">Reports</h1>
      <form className="mt-4 flex flex-wrap items-end gap-3">
        <div><label className="label" htmlFor="from">From</label><input id="from" name="from" type="date" className="field" defaultValue={from} /></div>
        <div><label className="label" htmlFor="to">To</label><input id="to" name="to" type="date" className="field" defaultValue={to} /></div>
        <div>
          <label className="label" htmlFor="city">City</label>
          <select id="city" name="city" className="field" defaultValue={city}>
            <option value="">All of Zimbabwe</option>
            {(cities.ok ? cities.data : []).filter((c) => c.zones > 0).map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
        </div>
        <button className="btn-primary">Show</button>
        <a className="btn-ghost" href={`/api/admin/reports/orders.csv?${qs}`}>Download orders (CSV)</a>
        <a className="btn-ghost" href={`/api/admin/reports/ledger.csv?${qs}`}>Download ledger (CSV)</a>
      </form>
      {!rep ? (
        <p className="error-box mt-5">{!r.ok && "message" in r ? String((r as { message?: string }).message ?? "Couldn't load the report.") : "Couldn't load the report."}</p>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Tile label="Delivered orders" value={String(rep.delivered.orders)} />
            <Tile label="Fees earned" value={usd(rep.revenue.feesMinor)} />
            <Tile label="Store commission" value={usd(rep.revenue.commissionMinor)} />
            <Tile label="Goodwill credit given" value={usd(rep.revenue.goodwillMinor)} />
          </div>

          <section className="card mt-6">
            <h2 className="font-bold">Orders per day</h2>
            <div className="mt-4 flex h-40 gap-1" role="img" aria-label="Orders per day">
              {rep.daily.map((d) => (
                <div key={d.day} className="flex h-full max-w-12 flex-1 flex-col" title={`${d.day}: ${d.orders} orders, ${d.delivered} delivered, ${usd(d.totalMinor)}`}>
                  <div className="flex min-h-0 flex-1 flex-col justify-end">
                    <div className="flex flex-col justify-end overflow-hidden rounded-t bg-emerald-200" style={{ height: `${(d.orders / peak) * 100}%` }}>
                      <div className="bg-emerald-700" style={{ height: `${d.orders ? (d.delivered / d.orders) * 100 : 0}%` }} />
                    </div>
                  </div>
                  <span className="mt-1 text-center text-[10px] text-stone-500">{d.day.slice(8)}</span>
                </div>
              ))}
              {rep.daily.length === 0 && <p className="self-center text-sm text-stone-500">No orders in this period.</p>}
            </div>
            <p className="mt-2 text-xs text-stone-500">Light: all orders · dark: delivered. Hover a bar for the day.</p>
          </section>

          <div className="mt-6 grid gap-6 lg:grid-cols-3">
            <section className="card">
              <h2 className="font-bold">By service</h2>
              <table className="table mt-2"><tbody>
                {rep.byService.map((s) => <tr key={s.service}><td>{SERVICE_LABELS[s.service]}</td><td className="text-right tabular-nums">{s.orders}</td><td className="text-right tabular-nums">{usd(s.totalMinor)}</td></tr>)}
              </tbody></table>
            </section>
            <section className="card">
              <h2 className="font-bold">By status</h2>
              <table className="table mt-2"><tbody>
                {rep.byStatus.map((s) => <tr key={s.status}><td>{ORDER_STATUS_LABELS[s.status]}</td><td className="text-right tabular-nums">{s.orders}</td></tr>)}
              </tbody></table>
            </section>
            <section className="card">
              <h2 className="font-bold">Ratings</h2>
              <table className="table mt-2"><tbody>
                {rep.ratings.map((x) => <tr key={x.target}><td className="capitalize">{x.target.toLowerCase()}s</td><td className="text-right"><span className="text-amber-500">★</span> {x.avg?.toFixed(2)}</td><td className="text-right tabular-nums">{x.count}</td></tr>)}
                {rep.ratings.length === 0 && <tr><td className="text-stone-500">No ratings yet.</td></tr>}
              </tbody></table>
            </section>
          </div>

          {rep.topStores.length > 0 && (
            <section className="card mt-6">
              <h2 className="font-bold">Top stores (delivered Shop Online sales)</h2>
              <table className="table mt-2"><tbody>
                {rep.topStores.map((s) => <tr key={s.name}><td>{s.name}</td><td className="text-right tabular-nums">{s.orders} orders</td><td className="text-right tabular-nums">{usd(s.salesMinor)}</td></tr>)}
              </tbody></table>
            </section>
          )}
          <p className="mt-4 text-xs text-stone-500">{city ? `${city} only: money counts postings tied to ${city} orders. ` : ""}Money is in USD. Delivered goods total {usd(rep.delivered.goodsMinor)}; {usd(rep.delivered.creditedMinor)} was returned to customers as credit.</p>
        </>
      )}
    </PortalShell>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="card">
      <p className="text-sm text-stone-500">{label}</p>
      <p className="mt-1 text-xl font-extrabold tabular-nums">{value}</p>
    </div>
  );
}
