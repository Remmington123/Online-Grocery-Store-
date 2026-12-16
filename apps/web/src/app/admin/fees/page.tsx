import type { Metadata } from "next";
import { PortalShell } from "@/components/portal-shell";
import { apiGet, requireRole } from "@/lib/api-server";
import { ADMIN_NAV } from "../nav";
import { FeeEditor, type AdminFeeRule } from "./fee-editor";
import { QuotePreview } from "./quote-preview";

export const metadata: Metadata = { title: "Fees" };

export default async function FeesPage() {
  const me = await requireRole(["admin"], "/admin/fees");
  const [rules, zones] = await Promise.all([
    apiGet<AdminFeeRule[]>("/admin/pricing/fee-rules"),
    apiGet<{ id: string; name: string; city: string; suburbs: string[] }[]>("/admin/pricing/zones"),
  ]);
  const zs = zones.ok ? zones.data : [];
  return (
    <PortalShell me={me} active="/admin" subnav={ADMIN_NAV}>
      <h1 className="text-2xl font-bold">Fees</h1>
      <p className="mt-1 max-w-3xl text-sm text-stone-600">
        Every fee the platform charges comes from these rules. The most specific rule wins: a rule for one service and one zone beats a
        rule for one service, which beats a rule for all services. Changes apply to new quotes immediately and are recorded in the audit log.
      </p>
      <div className="mt-5 grid gap-6 xl:grid-cols-[1fr_360px]">
        <FeeEditor initial={rules.ok ? rules.data : []} zones={zs} />
        <QuotePreview zones={zs} />
      </div>
    </PortalShell>
  );
}
