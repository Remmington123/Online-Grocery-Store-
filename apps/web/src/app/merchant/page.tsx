import type { Metadata } from "next";
import { PortalShell, ComingSoon } from "@/components/portal-shell";
import { requireRole } from "@/lib/api-server";

export const metadata: Metadata = { title: "My store" };

export default async function MerchantPage() {
  const me = await requireRole(["merchant"], "/merchant");
  return (
    <PortalShell me={me} active="/merchant">
      <h1 className="text-2xl font-bold">My store</h1>
      <p className="mt-1 text-stone-600">Your merchant account is active. Store tools open in Phase 2.</p>
      <div className="mt-6">
        <ComingSoon phase="Phase 2" title="Merchant dashboard" items={["Add products, prices and stock", "Accept or reject orders, update preparation", "Sales and order history"]} />
      </div>
    </PortalShell>
  );
}
