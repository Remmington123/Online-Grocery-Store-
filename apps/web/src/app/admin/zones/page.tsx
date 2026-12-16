import type { Metadata } from "next";
import { PortalShell } from "@/components/portal-shell";
import { apiGet, requireRole } from "@/lib/api-server";
import type { AdminCity } from "@/lib/cities";
import { ADMIN_NAV } from "../nav";
import { CitiesEditor } from "./cities-editor";
import { ZonesEditor, type Zone } from "./zones-editor";

export const metadata: Metadata = { title: "Cities & zones" };

export default async function ZonesPage() {
  const me = await requireRole(["admin"], "/admin/zones");
  const [zones, cities] = await Promise.all([apiGet<Zone[]>("/admin/pricing/zones"), apiGet<AdminCity[]>("/admin/pricing/cities")]);
  const cityList = cities.ok ? cities.data : [];
  return (
    <PortalShell me={me} active="/admin" subnav={ADMIN_NAV}>
      <h1 className="text-2xl font-bold">Cities & delivery zones</h1>
      <p className="mt-1 text-sm text-stone-600">Addresses are matched to a zone by city and suburb. Delivery fees can be set per zone on the Fees page.</p>
      <div className="mt-5"><CitiesEditor cities={cityList} /></div>
      <h2 className="mt-8 text-lg font-bold">Delivery zones</h2>
      <ZonesEditor initial={zones.ok ? zones.data : []} cities={cityList.map((c) => c.name)} />
    </PortalShell>
  );
}
