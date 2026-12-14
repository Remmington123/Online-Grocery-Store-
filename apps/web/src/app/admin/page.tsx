import type { Metadata } from "next";
import Link from "next/link";
import { PortalShell, ComingSoon } from "@/components/portal-shell";
import { apiGet, requireRole } from "@/lib/api-server";
import { ADMIN_NAV } from "./nav";

export const metadata: Metadata = { title: "Admin" };

type Overview = Record<"customers" | "merchants" | "shoppers" | "drivers" | "support" | "admins" | "zones" | "feeRules" | "suspended", number>;

export default async function AdminHome() {
  const me = await requireRole(["admin"], "/admin");
  const r = await apiGet<Overview>("/admin/overview");
  const o = r.ok ? r.data : null;
  const tiles: [string, number | undefined, string][] = [
    ["Customers", o?.customers, "/admin/users?role=customer"],
    ["Personal shoppers", o?.shoppers, "/admin/users?role=shopper"],
    ["Delivery partners", o?.drivers, "/admin/users?role=driver"],
    ["Merchants", o?.merchants, "/admin/users?role=merchant"],
    ["Support agents", o?.support, "/admin/users?role=support"],
    ["Suspended accounts", o?.suspended, "/admin/users"],
    ["Active delivery zones", o?.zones, "/admin/zones"],
    ["Active fee rules", o?.feeRules, "/admin/fees"],
  ];
  return (
    <PortalShell me={me} active="/admin" subnav={ADMIN_NAV}>
      <h1 className="text-2xl font-bold">Platform overview</h1>
      {!o && <p className="error-box mt-4">Couldn&apos;t load figures — is the API running?</p>}
      <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        {tiles.map(([label, n, href]) => (
          <Link key={label} href={href} className="card hover:border-emerald-600">
            <p className="text-sm text-stone-500">{label}</p>
            <p className="mt-1 text-3xl font-extrabold tabular-nums">{n ?? "–"}</p>
          </Link>
        ))}
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <ComingSoon phase="Phase 1" title="Orders & money" items={["Orders by status, cancellations", "Revenue, commissions, pending payments, refunds", "Shopper floats outstanding and shopping expenses", "Manual assignment of shoppers and drivers"]} />
        <ComingSoon phase="Phase 2–3" title="Stores & performance" items={["Store registration requests", "Shopper and delivery performance", "Complaints, reports and exports"]} />
      </div>
    </PortalShell>
  );
}
