import type { Metadata } from "next";
import { PortalShell, ComingSoon } from "@/components/portal-shell";
import { requireRole } from "@/lib/api-server";

export const metadata: Metadata = { title: "My jobs" };

export default async function WorkPage() {
  const me = await requireRole(["shopper", "driver"], "/work");
  const shops = me.roles.includes("shopper");
  const drives = me.roles.includes("driver");
  return (
    <PortalShell me={me} active="/work">
      <h1 className="text-2xl font-bold">My jobs</h1>
      <p className="mt-1 text-stone-600">
        You&apos;re set up as {[shops && "a personal shopper", drives && "a delivery partner"].filter(Boolean).join(" and ")}.
      </p>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {shops && (
          <ComingSoon phase="Phase 1" title="Shopping jobs" items={["See and accept shopping requests", "Tick off items, propose swaps, ask the customer", "Upload receipts and record what you spent"]} />
        )}
        {drives && (
          <ComingSoon phase="Phase 1" title="Deliveries" items={["Accept or decline delivery jobs", "Pickup and drop-off directions", "Confirm delivery with a photo"]} />
        )}
      </div>
    </PortalShell>
  );
}
