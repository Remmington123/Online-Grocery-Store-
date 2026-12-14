import type { Metadata } from "next";
import Link from "next/link";
import type { StoreRequestStatus } from "@groceryy/shared";
import { PortalShell } from "@/components/portal-shell";
import { apiGet, requireRole } from "@/lib/api-server";
import { when } from "@/lib/orders";
import { ADMIN_NAV } from "../nav";
import { RequestUpdate } from "./request-row";

export const metadata: Metadata = { title: "Store suggestions" };

type Req = {
  id: string; name: string; area: string; contact: string | null; note: string | null; status: StoreRequestStatus; adminNote: string | null; votes: number;
  storeId: string | null; createdAt: string; requester: { name: string; phone: string };
};

export default async function StoreRequestsPage() {
  const me = await requireRole(["admin"], "/admin/store-requests");
  const [r, stores] = await Promise.all([apiGet<Req[]>("/admin/store-requests"), apiGet<{ id: string; name: string }[]>("/admin/stores")]);
  const list = r.ok ? r.data : [];
  const storeOptions = stores.ok ? stores.data.map((s) => ({ id: s.id, name: s.name })) : [];
  return (
    <PortalShell me={me} active="/admin" subnav={ADMIN_NAV}>
      <h1 className="text-2xl font-bold">Store suggestions</h1>
      <p className="mt-1 text-sm text-stone-600">
        Stores customers want on Groceryy, most requested first. When one signs up, <Link className="text-emerald-800 underline" href="/admin/stores">register it</Link> and mark the suggestion &ldquo;Now on Groceryy&rdquo;: everyone who asked gets told.
      </p>
      <ul className="mt-5 space-y-3">
        {list.map((x) => (
          <li key={x.id} className="card space-y-2">
            <div className="flex flex-wrap items-baseline gap-x-3">
              <span className="text-lg font-bold">{x.name}</span>
              <span className="text-sm text-stone-500">{x.area}</span>
              {x.votes > 1 && <span className="pill bg-violet-100 text-violet-900">{x.votes} customers asked</span>}
              <span className="ml-auto text-xs text-stone-500">{x.requester.name} · {when(x.createdAt)}</span>
            </div>
            {(x.contact || x.note) && <p className="text-sm text-stone-600">{[x.contact, x.note].filter(Boolean).join(" · ")}</p>}
            <RequestUpdate id={x.id} status={x.status} adminNote={x.adminNote} storeId={x.storeId} stores={storeOptions} />
          </li>
        ))}
        {list.length === 0 && <li className="card text-stone-500">No suggestions yet.</li>}
      </ul>
    </PortalShell>
  );
}
