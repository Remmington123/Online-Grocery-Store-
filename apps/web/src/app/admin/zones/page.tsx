import type { Metadata } from "next";
import { PortalShell } from "@/components/portal-shell";
import { apiGet, requireRole } from "@/lib/api-server";
import { ADMIN_NAV } from "../nav";
import { ZonesEditor, type Zone } from "./zones-editor";

export const metadata: Metadata = { title: "Delivery zones" };

export default async function ZonesPage() {
  const me = await requireRole(["admin"], "/admin/zones");
  const r = await apiGet<Zone[]>("/admin/pricing/zones");
  return (
    <PortalShell me={me} active="/admin" subnav={ADMIN_NAV}>
      <h1 className="text-2xl font-bold">Delivery zones</h1>
      <p className="mt-1 text-sm text-stone-600">Addresses are matched to a zone by suburb. Delivery fees can be set per zone on the Fees page.</p>
      <ZonesEditor initial={r.ok ? r.data : []} />
    </PortalShell>
  );
}
