import type { Metadata } from "next";
import { PortalShell, ComingSoon } from "@/components/portal-shell";
import { requireRole } from "@/lib/api-server";
import { CustomerLookup } from "./customer-lookup";

export const metadata: Metadata = { title: "Support desk" };

export default async function SupportPage() {
  const me = await requireRole(["support", "admin"], "/support");
  return (
    <PortalShell me={me} active="/support">
      <h1 className="text-2xl font-bold">Support desk</h1>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <CustomerLookup />
        <ComingSoon phase="Phase 1" title="Tickets & refunds" items={["Complaints and order issues", "Receipt review and reconciliation", "Refunds and wallet credit with approvals"]} />
      </div>
    </PortalShell>
  );
}
