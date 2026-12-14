import type { Metadata } from "next";
import { PortalShell, ComingSoon } from "@/components/portal-shell";
import { apiGet, requireRole } from "@/lib/api-server";
import { AddressBook, type Address } from "./address-book";

export const metadata: Metadata = { title: "My account" };

export default async function AccountPage() {
  const me = await requireRole(["customer"], "/account");
  const addresses = await apiGet<Address[]>("/me/addresses");
  const zones = await apiGet<{ id: string; name: string; suburbs: string[] }[]>("/pricing/zones");
  const suburbs = zones.ok ? zones.data.flatMap((z) => z.suburbs).sort() : [];
  return (
    <PortalShell me={me} active="/account">
      <h1 className="text-2xl font-bold">Hi {me.name.split(" ")[0]} 👋</h1>
      <p className="mt-1 text-stone-600">Save your delivery addresses now so checkout is quick when ordering opens.</p>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <AddressBook initial={addresses.ok ? addresses.data : []} suburbs={suburbs} defaultName={me.name} defaultPhone={me.phone} />
        <div className="space-y-4">
          <ComingSoon phase="Phase 1" title="Shop Anywhere & Deliver for Me" items={["Order from any shop with your own list", "Approve swaps from your phone", "Live tracking and receipts"]} />
          <ComingSoon phase="Phase 2" title="Shop Online" items={["Browse registered stores", "Cart and checkout"]} />
        </div>
      </div>
    </PortalShell>
  );
}
