import type { Metadata } from "next";
import Link from "next/link";
import { PortalShell } from "@/components/portal-shell";
import { AutoRefresh, StatusPill } from "@/components/order-bits";
import { apiGet, requireRole } from "@/lib/api-server";
import { SERVICE_LABELS, when, type Order } from "@/lib/orders";
import { Availability } from "./availability";

export const metadata: Metadata = { title: "My jobs" };

type Job = Pick<Order, "id" | "code" | "service" | "status" | "pickupName" | "pickupAddress" | "createdAt"> & {
  shopperId: string | null;
  driverId: string | null;
  dropoff: Order["dropoff"];
  items: { status: string }[];
  customer: { name: string };
};

export default async function WorkPage() {
  const me = await requireRole(["shopper", "driver"], "/work");
  const [r, status] = await Promise.all([
    apiGet<Job[]>("/work/jobs"),
    apiGet<{ availability: string; ratingAvg: number | null; ratingCount: number }>("/work/status"),
  ]);
  const st = status.ok ? status.data : null;
  const jobs = r.ok ? r.data : [];
  const open = jobs.filter((j) => j.status !== "DELIVERED");
  const done = jobs.filter((j) => j.status === "DELIVERED");
  return (
    <PortalShell me={me} active="/work">
      <AutoRefresh seconds={15} />
      <h1 className="text-2xl font-bold">My jobs</h1>
      <p className="mt-1 text-sm text-stone-600">Jobs are assigned by the Groceryy team. This list updates by itself.</p>
      {st && (
        <div className="card mt-4 flex flex-wrap items-center gap-4">
          <Availability current={st.availability} />
          {st.ratingCount > 0 && <span className="ml-auto text-sm text-stone-600">Your rating: <span className="text-amber-500">★</span> {st.ratingAvg?.toFixed(1)} from {st.ratingCount} customer{st.ratingCount === 1 ? "" : "s"}</span>}
        </div>
      )}
      <ul className="mt-5 space-y-3">
        {open.map((j) => <JobCard key={j.id} j={j} meId={me.id} />)}
        {open.length === 0 && <li className="card text-sm text-stone-500">No active jobs right now.</li>}
      </ul>
      {done.length > 0 && (
        <>
          <h2 className="mt-8 text-lg font-bold">Completed</h2>
          <ul className="mt-3 space-y-2">{done.map((j) => <JobCard key={j.id} j={j} meId={me.id} />)}</ul>
        </>
      )}
    </PortalShell>
  );
}

function JobCard({ j, meId }: { j: Job; meId: string }) {
  const roles = [j.shopperId === meId && "Shopping", j.driverId === meId && "Delivery"].filter(Boolean).join(" + ");
  const found = j.items.filter((i) => i.status !== "PENDING").length;
  return (
    <li>
      <Link href={`/work/jobs/${j.id}`} className="card block hover:border-emerald-600">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono font-semibold">{j.code}</span>
          <span className="pill bg-stone-100 text-stone-700">{roles}</span>
          <span className="ml-auto"><StatusPill status={j.status} /></span>
        </div>
        <p className="mt-2 text-sm">
          {SERVICE_LABELS[j.service]}: <strong>{j.pickupName}</strong> ({j.pickupAddress}) → {j.dropoff.suburb}
        </p>
        <p className="mt-1 text-xs text-stone-500">
          {j.customer.name} · {when(j.createdAt)}{j.items.length ? ` · ${found}/${j.items.length} items done` : ""}
        </p>
      </Link>
    </li>
  );
}
