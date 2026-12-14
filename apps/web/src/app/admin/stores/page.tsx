import type { Metadata } from "next";
import Link from "next/link";
import { PortalShell } from "@/components/portal-shell";
import { apiGet, requireRole } from "@/lib/api-server";
import { ADMIN_NAV } from "../nav";
import { StoreForm, type AdminStore } from "./store-form";

export const metadata: Metadata = { title: "Stores" };

type Row = AdminStore & { members: { user: { name: string } }[]; _count: { products: number; orders: number } };
const TONE = { ACTIVE: "bg-emerald-100 text-emerald-900", PENDING: "bg-amber-100 text-amber-900", SUSPENDED: "bg-red-100 text-red-900" };

export default async function StoresPage() {
  const me = await requireRole(["admin"], "/admin/stores");
  const [r, zones] = await Promise.all([apiGet<Row[]>("/admin/stores"), apiGet<{ suburbs: string[] }[]>("/pricing/zones")]);
  const stores = r.ok ? r.data : [];
  const suburbs = zones.ok ? zones.data.flatMap((z) => z.suburbs).sort() : [];
  return (
    <PortalShell me={me} active="/admin" subnav={ADMIN_NAV}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Stores</h1>
        <Link href="/admin/store-requests" className="ml-auto text-sm text-emerald-800 underline">Customer suggestions →</Link>
      </div>
      <section className="card mt-5 overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Store</th><th>Status</th><th>Commission</th><th>Merchants</th><th>Products</th><th>Orders</th></tr></thead>
          <tbody>
            {stores.map((s) => (
              <tr key={s.id}>
                <td><Link className="font-semibold text-emerald-800 hover:underline" href={`/admin/stores/${s.id}`}>{s.name}</Link><p className="text-xs text-stone-500">{s.suburb}</p></td>
                <td><span className={`pill ${TONE[s.status]}`}>{s.status.toLowerCase()}</span></td>
                <td className="tabular-nums">{s.commissionBp / 100}%</td>
                <td>{s.members.map((m) => m.user.name).join(", ") || <span className="text-amber-800">none yet</span>}</td>
                <td className="tabular-nums">{s._count.products}</td>
                <td className="tabular-nums">{s._count.orders}</td>
              </tr>
            ))}
            {stores.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-stone-500">No stores yet.</td></tr>}
          </tbody>
        </table>
      </section>
      <section className="card mt-6">
        <h2 className="mb-3 text-lg font-bold">Register a store</h2>
        <StoreForm suburbs={suburbs} />
      </section>
    </PortalShell>
  );
}
