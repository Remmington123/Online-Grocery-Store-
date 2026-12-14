import type { Metadata } from "next";
import Link from "next/link";
import { PortalShell } from "@/components/portal-shell";
import { apiGet, requireRole } from "@/lib/api-server";
import type { Address } from "../../address-book";
import { NewOrderForm } from "./new-order-form";

export const metadata: Metadata = { title: "New order" };

export default async function NewOrderPage({ searchParams }: PageProps<"/account/orders/new">) {
  const me = await requireRole(["customer"], "/account/orders/new");
  const service = (await searchParams).service === "DELIVER" ? "DELIVER" : "ANYWHERE";
  const addresses = await apiGet<Address[]>("/me/addresses");
  const usable = (addresses.ok ? addresses.data : []).filter((a) => a.zone);
  return (
    <PortalShell me={me} active="/account">
      <Link href="/account" className="text-sm text-emerald-800 hover:underline">← My account</Link>
      <h1 className="mt-2 text-2xl font-bold">{service === "ANYWHERE" ? "Shop Anywhere" : "Deliver for Me"}</h1>
      <p className="mt-1 text-stone-600">
        {service === "ANYWHERE"
          ? "Tell us the shop and what you need. You pay your budget plus a small buffer up front; whatever isn't spent comes back as credit."
          : "Tell us where to collect from and what it is. We'll bring it to you."}
      </p>
      {usable.length === 0 ? (
        <div className="card mt-5">
          <p>First add a delivery address in one of our zones.</p>
          <Link href="/account" className="btn-primary mt-3">Add an address</Link>
        </div>
      ) : (
        <NewOrderForm service={service} addresses={usable} />
      )}
    </PortalShell>
  );
}
