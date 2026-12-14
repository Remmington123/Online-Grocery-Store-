import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatMoney } from "@groceryy/shared";
import { PortalShell } from "@/components/portal-shell";
import { ActionButton, AutoRefresh } from "@/components/order-bits";
import { apiGet, requireRole } from "@/lib/api-server";
import { when } from "@/lib/orders";
import { currentStore, MERCHANT_NAV, STORE_STATUS_TEXT, type StoreOrder } from "@/lib/merchant";
import { ItemToggle, RejectForm } from "./order-actions";

export const metadata: Metadata = { title: "Store order" };

export default async function MerchantOrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ store?: string }> }) {
  const { id } = await params;
  const me = await requireRole(["merchant", "admin"], `/merchant/orders/${id}`);
  const { stores, store: preferred } = await currentStore((await searchParams).store);
  // Notification links don't say which store; find the one this order belongs to.
  let found: { storeId: string; order: StoreOrder } | null = null;
  for (const s of preferred ? [preferred, ...stores.filter((x) => x.id !== preferred.id)] : stores) {
    const r = await apiGet<StoreOrder>(`/merchant/stores/${s.id}/orders/${id}`);
    if (r.ok) { found = { storeId: s.id, order: r.data }; break; }
  }
  if (!found) notFound();
  const { storeId, order: o } = found;
  const base = `/merchant/stores/${storeId}/orders/${o.id}`;
  const usd = (n: number) => formatMoney(n, "USD");
  const live = ["STORE_REVIEW", "PREPARING", "AWAITING_PICKUP"].includes(o.status);
  return (
    <PortalShell me={me} active="/merchant" subnav={MERCHANT_NAV(storeId)}>
      <AutoRefresh active={live} seconds={15} />
      <Link href={`/merchant?store=${storeId}`} className="text-sm text-stone-500 hover:underline">← Orders</Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="font-mono text-2xl font-bold">{o.code}</h1>
        <span className="pill bg-sky-100 text-sky-900">{STORE_STATUS_TEXT[o.status] ?? o.status}</span>
        <span className="text-sm text-stone-500">{when(o.createdAt)}{o.customerFirstName ? ` · for ${o.customerFirstName}` : ""}</span>
      </div>
      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="card">
          <h2 className="font-bold">To pack</h2>
          <ul className="mt-2 divide-y divide-stone-100">
            {o.items.map((it) => (
              <li key={it.id} className={`flex items-center gap-3 py-3 ${it.status === "UNAVAILABLE" ? "text-stone-400 line-through" : ""}`}>
                <span className="w-10 text-center text-lg font-bold no-underline">{it.qty}×</span>
                <span className="flex-1">{it.name}</span>
                <span className="tabular-nums">{usd(it.lineMinor ?? 0)}</span>
                {o.status === "PREPARING" && <ItemToggle base={base} itemId={it.id} available={it.status !== "UNAVAILABLE"} />}
              </li>
            ))}
          </ul>
          {o.notes && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm">📝 {o.notes}</p>}
        </section>
        <aside className="space-y-4">
          <section className="card space-y-1 text-sm">
            <div className="flex justify-between"><span className="text-stone-600">Ordered</span><span className="tabular-nums">{usd(o.goodsMinor)}</span></div>
            {o.actualGoodsMinor !== null && <div className="flex justify-between font-semibold"><span>Handed over</span><span className="tabular-nums">{usd(o.actualGoodsMinor)}</span></div>}
            <p className="pt-2 text-xs text-stone-500">The customer has already paid Groceryy. You&apos;re paid for what you hand over, less commission.</p>
          </section>
          {o.status === "STORE_REVIEW" && (
            <section className="card flex flex-wrap gap-2">
              <ActionButton label="Accept and start packing" path={`${base}/accept`} />
              <RejectForm base={base} />
            </section>
          )}
          {o.status === "PREPARING" && (
            <section className="card space-y-2">
              <p className="text-sm text-stone-600">Mark anything you don&apos;t have as out of stock, then:</p>
              <ActionButton label="Packed, ready for the driver" path={`${base}/ready`} className="btn-primary w-full" />
              <RejectForm base={base} />
            </section>
          )}
          {o.driver && (
            <section className="card text-sm">
              <p className="font-semibold">Driver: {o.driver.name}</p>
              {o.driver.phone && <a className="text-emerald-800 underline" href={`tel:${o.driver.phone}`}>{o.driver.phone}</a>}
              <p className="mt-1 text-xs text-stone-500">Hand the order over when they quote the code {o.code}.</p>
            </section>
          )}
        </aside>
      </div>
    </PortalShell>
  );
}
