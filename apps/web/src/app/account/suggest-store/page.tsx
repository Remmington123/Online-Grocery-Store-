import type { Metadata } from "next";
import Link from "next/link";
import { STORE_REQUEST_LABELS, type StoreRequestStatus } from "@groceryy/shared";
import { PortalShell } from "@/components/portal-shell";
import { apiGet, requireRole } from "@/lib/api-server";
import { when } from "@/lib/orders";
import { SuggestForm } from "./suggest-form";

export const metadata: Metadata = { title: "Suggest a store" };

type Req = { id: string; name: string; area: string; status: StoreRequestStatus; createdAt: string };

export default async function SuggestStorePage({ searchParams }: { searchParams: Promise<{ name?: string }> }) {
  const me = await requireRole(["customer"], "/account/suggest-store");
  const { name } = await searchParams;
  const r = await apiGet<Req[]>("/me/store-requests");
  const list = r.ok ? r.data : [];
  return (
    <PortalShell me={me} active="/account">
      <Link href="/account" className="text-sm text-stone-500 hover:underline">← My account</Link>
      <h1 className="mt-2 text-2xl font-bold">Suggest a store</h1>
      <p className="mt-1 text-stone-600">
        Want to order from a store directly? Tell us and we&apos;ll invite them. Meanwhile you can still get anything from it with{" "}
        <Link className="font-semibold text-emerald-800 underline" href="/account/orders/new?service=ANYWHERE">Shop Anywhere</Link>.
      </p>
      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_340px]">
        <section className="card"><SuggestForm defaultName={name} /></section>
        <section className="card">
          <h2 className="font-bold">Your suggestions</h2>
          <ul className="mt-2 divide-y divide-stone-100 text-sm">
            {list.map((x) => (
              <li key={x.id} className="py-2">
                <p className="font-medium">{x.name}</p>
                <p className="text-xs text-stone-500">{x.area} · {when(x.createdAt)} · {STORE_REQUEST_LABELS[x.status]}</p>
              </li>
            ))}
            {list.length === 0 && <li className="py-2 text-stone-500">None yet.</li>}
          </ul>
        </section>
      </div>
    </PortalShell>
  );
}
