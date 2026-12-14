import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PortalShell } from "@/components/portal-shell";
import { apiGet, requireRole } from "@/lib/api-server";
import { currentStore, MERCHANT_NAV } from "@/lib/merchant";
import { NewProduct, ProductRow, type Product } from "./product-editor";

export const metadata: Metadata = { title: "Products" };

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ store?: string; q?: string }> }) {
  const me = await requireRole(["merchant", "admin"], "/merchant/products");
  const sp = await searchParams;
  const { store } = await currentStore(sp.store);
  if (!store) redirect("/merchant");
  const r = await apiGet<Product[]>(`/merchant/stores/${store.id}/products`);
  const q = sp.q?.toLowerCase().trim();
  const all = r.ok ? r.data : [];
  const list = q ? all.filter((p) => `${p.brand ?? ""} ${p.name}`.toLowerCase().includes(q)) : all;
  const low = all.filter((p) => p.active && p.stockQty !== null && p.stockQty <= 5).length;
  return (
    <PortalShell me={me} active="/merchant" subnav={MERCHANT_NAV(store.id)}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Products & stock · {store.name}</h1>
        {low > 0 && <span className="pill bg-amber-100 text-amber-900">{low} running low</span>}
      </div>
      <p className="mt-1 text-sm text-stone-600">Leave stock empty if you don&apos;t count it. Tracked stock goes down when an order is placed and back up if it&apos;s cancelled.</p>
      <div className="mt-4"><NewProduct storeId={store.id} /></div>
      <section className="card mt-5">
        <form className="mb-2 flex max-w-sm gap-2">
          <input type="hidden" name="store" value={store.id} />
          <input name="q" defaultValue={sp.q} className="field py-1.5" placeholder="Find a product" />
        </form>
        <ul className="divide-y divide-stone-100">
          {list.map((p) => <ProductRow key={p.id} storeId={store.id} p={p} />)}
          {list.length === 0 && <li className="py-4 text-sm text-stone-500">No products yet.</li>}
        </ul>
      </section>
    </PortalShell>
  );
}
