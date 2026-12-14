import type { Metadata } from "next";
import { PortalShell } from "@/components/portal-shell";
import { apiGet, requireRole } from "@/lib/api-server";
import { ADMIN_NAV } from "../nav";
import { FxForm } from "./fx-form";

export const metadata: Metadata = { title: "Exchange rate" };

type Row = { id: string; rate: string; effectiveFrom: string; setBy: { name: string } | null };

export default async function FxPage() {
  const me = await requireRole(["admin"], "/admin/fx");
  const r = await apiGet<Row[]>("/admin/pricing/fx");
  const rows = r.ok ? r.data : [];
  return (
    <PortalShell me={me} active="/admin" subnav={ADMIN_NAV}>
      <h1 className="text-2xl font-bold">USD → ZWG exchange rate</h1>
      <p className="mt-1 max-w-2xl text-sm text-stone-600">
        ZWG prices are calculated from USD with this rate. Each order stores the rate it was quoted with, so changing it never alters past orders.
        Rates are never edited, only replaced, so the history stays complete.
      </p>
      <div className="mt-5 grid gap-6 lg:grid-cols-[360px_1fr]">
        <FxForm current={rows[0]?.rate ?? null} />
        <section className="card overflow-x-auto p-0">
          <table className="table">
            <thead><tr><th>Rate (ZWG per USD)</th><th>From</th><th>Set by</th></tr></thead>
            <tbody>
              {rows.map((x, i) => (
                <tr key={x.id}>
                  <td className="font-semibold tabular-nums">{Number(x.rate).toFixed(4)} {i === 0 && <span className="pill ml-1 bg-emerald-100 text-emerald-900">current</span>}</td>
                  <td>{new Date(x.effectiveFrom).toLocaleString("en-GB", { timeZone: "Africa/Harare" })}</td>
                  <td>{x.setBy?.name ?? "Seed (placeholder)"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </PortalShell>
  );
}
