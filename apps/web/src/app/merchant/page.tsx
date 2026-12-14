import type { Metadata } from "next";
import Link from "next/link";
import { formatMoney } from "@groceryy/shared";
import { PortalShell } from "@/components/portal-shell";
import { AutoRefresh } from "@/components/order-bits";
import { apiGet, requireRole } from "@/lib/api-server";
import { when } from "@/lib/orders";
import { currentStore, MERCHANT_NAV, STORE_STATUS_TEXT, type Statement, type StoreOrder } from "@/lib/merchant";

export const metadata: Metadata = { title: "My store" };

const GROUPS: { title: string; statuses: string[] }[] = [
  { title: "New orders", statuses: ["STORE_REVIEW"] },
  { title: "Packing", statuses: ["PREPARING"] },
  { title: "Waiting for the driver", statuses: ["AWAITING_PICKUP"] },
  { title: "Recent", statuses: ["OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"] },
];

export default async function MerchantPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
  const me = await requireRole(["merchant", "admin"], "/merchant");
  const { stores, store } = await currentStore((await searchParams).store);
  if (!store) {
    return (
      <PortalShell me={me} active="/merchant">
        <h1 className="text-2xl font-bold">My store</h1>
        <p className="card mt-5">Your account isn&apos;t linked to a store yet. Groceryy will set this up once your store is registered.</p>
      </PortalShell>
    );
  }
  const [orders, statement] = await Promise.all([apiGet<StoreOrder[]>(`/merchant/stores/${store.id}/orders`), apiGet<Statement>(`/merchant/stores/${store.id}/statement`)]);
  const list = orders.ok ? orders.data : [];
  const st = statement.ok ? statement.data : null;
  const usd = (n: number) => formatMoney(n, "USD");
  return (
    <PortalShell me={me} active="/merchant" subnav={MERCHANT_NAV(store.id)}>
      <AutoRefresh seconds={15} />
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{store.name}</h1>
        {store.status !== "ACTIVE" && <span className="pill bg-amber-100 text-amber-900">{store.status.toLowerCase()}: not visible to customers</span>}
        {stores.length > 1 && (
          <div className="ml-auto flex gap-1">
            {stores.map((s) => <Link key={s.id} href={`/merchant?store=${s.id}`} className={`rounded-full px-3 py-1 text-sm ${s.id === store.id ? "bg-stone-900 text-white" : "bg-stone-100"}`}>{s.name}</Link>)}
          </div>
        )}
      </div>
      {st && (
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile label="Open orders" value={String(st.openOrders)} />
          <Tile label="Owed to you" value={usd(st.payableMinor)} />
          <Tile label="Sales (collected)" value={usd(st.salesMinor)} />
          <Tile label="Commission" value={`${store.commissionBp / 100}%`} />
        </div>
      )}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {GROUPS.map((g) => {
          const rows = list.filter((o) => g.statuses.includes(o.status)).slice(0, g.title === "Recent" ? 15 : 50);
          return (
            <section key={g.title} className="card p-0">
              <h2 className="p-4 pb-2 font-bold">{g.title} <span className="text-stone-400">{rows.length}</span></h2>
              <ul className="divide-y divide-stone-100">
                {rows.map((o) => (
                  <li key={o.id}>
                    <Link href={`/merchant/orders/${o.id}?store=${store.id}`} className="flex flex-wrap items-center gap-x-3 px-4 py-3 hover:bg-stone-50">
                      <span className="font-mono text-sm font-semibold">{o.code}</span>
                      <span className="text-sm text-stone-600">{o.items.length} lines · {usd(o.actualGoodsMinor ?? o.goodsMinor)}</span>
                      <span className="ml-auto text-xs text-stone-500">{STORE_STATUS_TEXT[o.status] ?? o.status} · {when(o.createdAt)}</span>
                    </Link>
                  </li>
                ))}
                {rows.length === 0 && <li className="px-4 pb-4 text-sm text-stone-500">None.</li>}
              </ul>
            </section>
          );
        })}
      </div>
      {st && st.payouts.length > 0 && (
        <section className="card mt-6">
          <h2 className="font-bold">Payouts received</h2>
          <ul className="mt-2 divide-y divide-stone-100 text-sm">
            {st.payouts.map((p) => <li key={p.id} className="flex justify-between py-2"><span>{when(p.createdAt)} · ref {p.ref}</span><span className="tabular-nums">{usd(p.amountMinor)}</span></li>)}
          </ul>
        </section>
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
