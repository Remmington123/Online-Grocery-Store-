import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PortalShell } from "@/components/portal-shell";
import { apiGet, requireRole } from "@/lib/api-server";
import type { Catalogue } from "@/lib/shop";
import type { Address } from "../../../account/address-book";
import { CheckoutForm } from "./checkout-form";

export const metadata: Metadata = { title: "Checkout" };

export default async function CheckoutPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const me = await requireRole(["customer"], `/shop/${slug}/checkout`);
  const [cat, addresses] = await Promise.all([apiGet<Catalogue>(`/stores/${encodeURIComponent(slug)}`), apiGet<Address[]>("/me/addresses")]);
  if (!cat.ok) notFound();
  const all = addresses.ok ? addresses.data : [];
  const storeCity = cat.data.store.city;
  // A store only delivers in its own city.
  const list = all.filter((a) => (a.zone?.city ?? a.city) === storeCity);
  return (
    <PortalShell me={me} active="/shop">
      <Link href={`/shop/${slug}`} className="text-sm text-stone-500 hover:underline">← Back to {cat.data.store.name}</Link>
      <h1 className="mt-2 text-2xl font-bold">Checkout</h1>
      {list.length === 0 ? (
        <p className="card mt-5">
          {cat.data.store.name} delivers in {storeCity}.{" "}
          {all.length > 0 ? `None of your saved addresses are in ${storeCity}. ` : ""}
          Add a {storeCity} delivery address on <Link className="font-semibold text-emerald-800 underline" href="/account">your account page</Link> first.
        </p>
      ) : (
        <CheckoutForm store={{ id: cat.data.store.id, slug, name: cat.data.store.name }} addresses={list} prices={Object.fromEntries(cat.data.products.map((p) => [p.id, p.priceMinor]))} />
      )}
    </PortalShell>
  );
}
