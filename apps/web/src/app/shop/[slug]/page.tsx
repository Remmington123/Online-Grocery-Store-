import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatMoney } from "@groceryy/shared";
import { ShopShell } from "@/components/shop-shell";
import { apiGet, getMe } from "@/lib/api-server";
import { productTitle, type Catalogue } from "@/lib/shop";
import { AddToCart, CartBar } from "../cart-bits";

export const metadata: Metadata = { title: "Store" };

export default async function StorePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ q?: string; category?: string }> }) {
  const { slug } = await params;
  const { q, category } = await searchParams;
  const qs = new URLSearchParams({ ...(q ? { q } : {}), ...(category ? { category } : {}) });
  const [me, r] = await Promise.all([getMe(), apiGet<Catalogue>(`/stores/${encodeURIComponent(slug)}?${qs}`)]);
  if (!r.ok) notFound();
  const { store, categories, products } = r.data;
  const ref = { id: store.id, slug: store.slug, name: store.name };
  const href = (c?: string) => `/shop/${slug}?${new URLSearchParams({ ...(q ? { q } : {}), ...(c ? { category: c } : {}) })}`;
  return (
    <ShopShell me={me}>
      <Link href="/shop" className="text-sm text-stone-500 hover:underline">← All stores</Link>
      <h1 className="mt-2 text-2xl font-bold">{store.name}</h1>
      <p className="text-sm text-stone-500">{store.address}, {store.suburb}{store.hours ? ` · ${store.hours}` : ""}</p>
      {store.description && <p className="mt-1 text-stone-600">{store.description}</p>}

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Link href={href()} className={`rounded-full px-3 py-1.5 text-sm ${!category ? "bg-stone-900 text-white" : "bg-stone-100 hover:bg-stone-200"}`}>All</Link>
        {categories.map((c) => (
          <Link key={c.name} href={href(c.name)} className={`rounded-full px-3 py-1.5 text-sm ${category === c.name ? "bg-stone-900 text-white" : "bg-stone-100 hover:bg-stone-200"}`}>
            {c.name} <span className="opacity-60">{c.count}</span>
          </Link>
        ))}
        <form action={`/shop/${slug}`} className="ml-auto flex gap-2">
          {category && <input type="hidden" name="category" value={category} />}
          <input name="q" defaultValue={q} className="field py-1.5" placeholder="Search this store" />
        </form>
      </div>

      <ul className="mt-5 grid gap-3 pb-24 sm:grid-cols-2 lg:grid-cols-3">
        {products.map((p) => (
          <li key={p.id} className="card flex flex-col gap-2 p-4">
            <div className="flex-1">
              <p className="text-xs text-stone-500">{p.category}</p>
              <p className="font-semibold">{productTitle(p)}</p>
              {p.description && <p className="text-sm text-stone-500">{p.description}</p>}
            </div>
            <div className="flex items-center gap-3">
              <span className="text-lg font-bold tabular-nums">{formatMoney(p.priceMinor, p.currency)}</span>
              {p.stock.startsWith("only") && <span className="text-xs text-amber-800">{p.stock}</span>}
              <span className="ml-auto"><AddToCart store={ref} product={{ id: p.id, title: productTitle(p), priceMinor: p.priceMinor }} disabled={p.stock === "out"} /></span>
            </div>
          </li>
        ))}
        {products.length === 0 && <li className="text-stone-500">Nothing found.</li>}
      </ul>
      <CartBar />
    </ShopShell>
  );
}
