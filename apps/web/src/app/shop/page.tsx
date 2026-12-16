import type { Metadata } from "next";
import Link from "next/link";
import { ShopShell } from "@/components/shop-shell";
import { apiGet, getMe } from "@/lib/api-server";
import type { LiveCity, StoreCard } from "@/lib/shop";
import type { Address } from "../account/address-book";
import { CartBar } from "./cart-bits";

export const metadata: Metadata = { title: "Shop Online" };

export default async function ShopPage({ searchParams }: { searchParams: Promise<{ q?: string; city?: string }> }) {
  const sp = await searchParams;
  const q = sp.q;
  const [me, citiesRes] = await Promise.all([getMe(), apiGet<LiveCity[]>("/pricing/cities")]);
  const cities = citiesRes.ok ? citiesRes.data : [];
  // Which city: the one picked, else where the customer's first deliverable address is, else the first live city.
  let city = cities.find((c) => c.name.toLowerCase() === sp.city?.toLowerCase())?.name;
  if (!city && me) {
    const a = await apiGet<Address[]>("/me/addresses");
    const home = a.ok ? a.data.find((x) => x.zone) : undefined;
    city = cities.find((c) => c.name === (home?.zone?.city ?? home?.city))?.name;
  }
  city ??= cities[0]?.name ?? "Harare";
  const params = new URLSearchParams({ city, ...(q ? { q } : {}) });
  const r = await apiGet<StoreCard[]>(`/stores?${params}`);
  const stores = r.ok ? r.data : [];
  return (
    <ShopShell me={me}>
      <h1 className="text-2xl font-bold">Shop Online</h1>
      <p className="mt-1 text-stone-600">Order from registered stores in {city} at their real prices. We deliver to your door.</p>
      <form className="mt-4 flex max-w-xl flex-wrap gap-2" action="/shop">
        {cities.length > 1 ? (
          <select name="city" defaultValue={city} className="field w-auto" aria-label="City">
            {cities.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
        ) : (
          <input type="hidden" name="city" value={city} />
        )}
        <input name="q" defaultValue={q} className="field min-w-40 flex-1" placeholder="Search stores" />
        <button className="btn-ghost">{cities.length > 1 ? "Show" : "Search"}</button>
      </form>
      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stores.map((s) => (
          <Link key={s.id} href={`/shop/${s.slug}`} className="card group hover:border-emerald-600">
            <h2 className="text-lg font-bold group-hover:text-emerald-800">{s.name}</h2>
            <p className="text-sm text-stone-500">{s.address}, {s.suburb}</p>
            {s.description && <p className="mt-2 line-clamp-2 text-sm text-stone-600">{s.description}</p>}
            <p className="mt-3 text-xs text-stone-500">
              {s.ratingCount > 0 && <><span className="text-amber-500">★</span> {s.ratingAvg?.toFixed(1)} ({s.ratingCount}) · </>}
              {s.productCount} products{s.hours ? ` · ${s.hours}` : ""}
            </p>
          </Link>
        ))}
        {stores.length === 0 && <p className="text-stone-500">{q ? "No stores match that search." : `No stores in ${city} yet. Shop Anywhere works with any shop.`}</p>}
      </div>
      <section className="card mt-8 border-dashed">
        <h2 className="font-bold">Your store isn&apos;t here?</h2>
        <p className="mt-1 text-sm text-stone-600">
          Use <Link className="font-semibold text-emerald-800 underline" href="/account/orders/new?service=ANYWHERE">Shop Anywhere</Link>: a personal shopper buys from any shop.
          You can also <Link className="font-semibold text-emerald-800 underline" href="/account/suggest-store">suggest the store</Link> and we&apos;ll invite them.
        </p>
      </section>
      <CartBar />
    </ShopShell>
  );
}
