import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatMoney } from "@groceryy/shared";
import { PortalShell } from "@/components/portal-shell";
import { ActionButton } from "@/components/order-bits";
import { apiGet, requireRole } from "@/lib/api-server";
import { when } from "@/lib/orders";
import type { Statement } from "@/lib/merchant";
import { ADMIN_NAV } from "../../nav";
import { adminCityOptions } from "@/lib/cities";
import { AddMemberForm, PayoutForm, StoreForm, type AdminStore } from "../store-form";

export const metadata: Metadata = { title: "Store" };

type Row = AdminStore & { members: { user: { id: string; name: string; phone: string } }[] };

export default async function AdminStorePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await requireRole(["admin"], `/admin/stores/${id}`);
  const [r, st, zones] = await Promise.all([apiGet<Row[]>("/admin/stores"), apiGet<Statement>(`/admin/stores/${id}/statement`), adminCityOptions()]);
  const store = r.ok ? r.data.find((s) => s.id === id) : undefined;
  if (!store) notFound();
  const s = st.ok ? st.data : null;
  const usd = (n: number) => formatMoney(n, "USD");
  return (
    <PortalShell me={me} active="/admin" subnav={ADMIN_NAV}>
      <Link href="/admin/stores" className="text-sm text-stone-500 hover:underline">← Stores</Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{store.name}</h1>
        {store.status === "ACTIVE" && <Link className="text-sm text-emerald-800 underline" href={`/shop/${store.slug}`}>View in shop</Link>}
        <Link className="text-sm text-emerald-800 underline" href={`/merchant?store=${store.id}`}>Open store dashboard</Link>
      </div>
      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_340px]">
        <section className="card"><StoreForm store={store} cities={zones} /></section>
        <aside className="space-y-4">
          <section className="card space-y-3">
            <h2 className="font-bold">Merchants</h2>
            <ul className="space-y-2 text-sm">
              {store.members.map((m) => (
                <li key={m.user.id} className="flex items-center gap-2">
                  <span className="flex-1">{m.user.name} <span className="text-stone-500">{m.user.phone}</span></span>
                  <ActionButton label="Remove" method="DELETE" path={`/admin/stores/${store.id}/members/${m.user.id}`} className="text-xs text-red-700 underline" confirmText={`Remove ${m.user.name} from ${store.name}?`} />
                </li>
              ))}
              {store.members.length === 0 && <li className="text-stone-500">Nobody can run this store yet.</li>}
            </ul>
            <AddMemberForm storeId={store.id} />
            <p className="text-xs text-stone-500">Give the person the Merchant role under Users &amp; roles first.</p>
          </section>
          {s && (
            <section className="card space-y-3 text-sm">
              <h2 className="font-bold">Money</h2>
              <div className="flex justify-between"><span className="text-stone-600">Sales collected</span><span className="tabular-nums">{usd(s.salesMinor)} ({s.ordersFulfilled} orders)</span></div>
              <div className="flex justify-between font-semibold"><span>Owed to store</span><span className="tabular-nums">{usd(s.payableMinor)}</span></div>
              <PayoutForm storeId={store.id} owedMinor={s.payableMinor} />
              {s.payouts.length > 0 && (
                <ul className="divide-y divide-stone-100 border-t border-stone-100 pt-2">
                  {s.payouts.map((p) => <li key={p.id} className="flex justify-between py-1.5"><span>{when(p.createdAt)} · {p.ref}</span><span className="tabular-nums">{usd(p.amountMinor)}</span></li>)}
                </ul>
              )}
            </section>
          )}
        </aside>
      </div>
    </PortalShell>
  );
}
