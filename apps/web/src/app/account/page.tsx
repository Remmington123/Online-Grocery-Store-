import type { Metadata } from "next";
import Link from "next/link";
import { formatMoney } from "@groceryy/shared";
import { PortalShell } from "@/components/portal-shell";
import { StatusPill } from "@/components/order-bits";
import { apiGet, requireRole } from "@/lib/api-server";
import { SERVICE_LABELS, when, type OrderSummary } from "@/lib/orders";
import { AddressBook, type Address } from "./address-book";
import { CreditCard } from "./credit-card";

export const metadata: Metadata = { title: "My account" };

export default async function AccountPage() {
  const me = await requireRole(["customer"], "/account");
  const [addresses, zones, orders, wallet, cashouts] = await Promise.all([
    apiGet<Address[]>("/me/addresses"),
    apiGet<{ id: string; name: string; suburbs: string[] }[]>("/pricing/zones"),
    apiGet<OrderSummary[]>("/orders"),
    apiGet<{ balanceMinor: number }>("/me/wallet"),
    apiGet<Parameters<typeof CreditCard>[0]["cashouts"]>("/me/cashouts"),
  ]);
  const suburbs = zones.ok ? zones.data.flatMap((z) => z.suburbs).sort() : [];
  const list = orders.ok ? orders.data : [];
  const credit = wallet.ok ? wallet.data.balanceMinor : 0;
  return (
    <PortalShell me={me} active="/account">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Hi {me.name.split(" ")[0]} 👋</h1>
          <p className="mt-1 text-stone-600">What can we get for you today?</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {credit > 0 && (
            <div className="rounded-2xl bg-emerald-50 px-4 py-2 text-sm text-emerald-900">
              Groceryy credit: <strong className="tabular-nums">{formatMoney(credit, "USD")}</strong>
            </div>
          )}
          <Link href="/account/support" className="btn-ghost text-sm">Help</Link>
        </div>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        <Link href="/shop" className="card group hover:border-emerald-600">
          <span className="pill bg-violet-100 text-violet-900">Real prices</span>
          <h2 className="mt-2 text-xl font-bold group-hover:text-emerald-800">Shop Online →</h2>
          <p className="mt-1 text-sm text-stone-600">Browse registered stores, add to cart and check out. The store packs it and we deliver.</p>
        </Link>
        <Link href="/account/orders/new?service=ANYWHERE" className="card group hover:border-emerald-600">
          <span className="pill bg-emerald-100 text-emerald-900">Most popular</span>
          <h2 className="mt-2 text-xl font-bold group-hover:text-emerald-800">Shop Anywhere →</h2>
          <p className="mt-1 text-sm text-stone-600">Any supermarket, market or shop. Send your list and budget; a personal shopper buys it and we deliver.</p>
        </Link>
        <Link href="/account/orders/new?service=DELIVER" className="card group hover:border-emerald-600">
          <span className="pill bg-sky-100 text-sky-900">Already paid?</span>
          <h2 className="mt-2 text-xl font-bold group-hover:text-emerald-800">Deliver for Me →</h2>
          <p className="mt-1 text-sm text-stone-600">We collect something you&apos;ve already bought, or a parcel from family, and bring it to your door.</p>
        </Link>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_380px]">
        <section className="card p-0">
          <h2 className="p-5 pb-2 text-lg font-bold">My orders</h2>
          <ul className="divide-y divide-stone-100">
            {list.map((o) => (
              <li key={o.id}>
                <Link href={`/account/orders/${o.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 hover:bg-stone-50">
                  <span className="font-mono text-sm font-semibold">{o.code}</span>
                  <span className="text-sm text-stone-600">{SERVICE_LABELS[o.service]} · {o.pickupName}</span>
                  <span className="ml-auto"><StatusPill status={o.status} /></span>
                  <span className="w-full text-xs text-stone-400">{when(o.createdAt)} · {formatMoney(o.totalMinor, o.currency)}</span>
                </Link>
              </li>
            ))}
            {list.length === 0 && <li className="px-5 pb-5 text-sm text-stone-500">No orders yet. Start one above.</li>}
          </ul>
        </section>
        <div className="space-y-6">
          <CreditCard balanceMinor={credit} cashouts={cashouts.ok ? cashouts.data : []} phone={me.phone} />
          <AddressBook initial={addresses.ok ? addresses.data : []} suburbs={suburbs} defaultName={me.name} defaultPhone={me.phone} />
        </div>
      </div>
    </PortalShell>
  );
}
