import type { Metadata } from "next";
import { PortalShell } from "@/components/portal-shell";
import { apiGet, requireRole } from "@/lib/api-server";
import { ADMIN_NAV } from "../nav";
import { UsersTable, type AdminUser } from "./users-table";

export const metadata: Metadata = { title: "Users & roles" };

export default async function UsersPage({ searchParams }: PageProps<"/admin/users">) {
  const me = await requireRole(["admin"], "/admin/users");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const role = typeof sp.role === "string" ? sp.role : "";
  const r = await apiGet<AdminUser[]>(`/admin/users?q=${encodeURIComponent(q)}&role=${encodeURIComponent(role)}`);
  return (
    <PortalShell me={me} active="/admin" subnav={ADMIN_NAV}>
      <h1 className="text-2xl font-bold">Users & roles</h1>
      <p className="mt-1 text-sm text-stone-600">
        Staff roles (shopper, driver, merchant, support, admin) are only ever granted here, after vetting. Every change is recorded in the audit log.
      </p>
      <UsersTable users={r.ok ? r.data : []} meId={me.id} q={q} role={role} />
    </PortalShell>
  );
}
