import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SUBSTITUTION_LABELS, formatMoney } from "@groceryy/shared";
import { PortalShell } from "@/components/portal-shell";
import { ActionButton, AutoRefresh, StatusPill, Timeline } from "@/components/order-bits";
import { apiGet, requireRole } from "@/lib/api-server";
import { SERVICE_LABELS, type Order } from "@/lib/orders";
import { ItemEditor, ReceiptForm, DeliverForm } from "./job-forms";
import { PhotoStrip, PhotoUpload } from "@/components/photos";

export const metadata: Metadata = { title: "Job" };

export default async function JobPage({ params }: PageProps<"/work/jobs/[id]">) {
  const { id } = await params;
  const me = await requireRole(["shopper", "driver"], `/work/jobs/${id}`);
  const r = await apiGet<Order & { shopperId: string | null; driverId: string | null }>(`/work/jobs/${id}`);
  if (!r.ok) notFound();
  const o = r.data;
  const isShopper = o.shopperId === me.id;
  const isDriver = o.driverId === me.id;
  const m = (n: number) => formatMoney(n, o.currency);
  const spent = o.items.reduce((s, i) => s + (i.status === "FOUND" || i.status === "SUB_APPROVED" ? (i.actualPriceMinor ?? 0) : 0), 0);
  const available = o.goodsMinor + o.bufferMinor;
  const waiting = o.items.filter((i) => i.status === "SUB_PROPOSED").length;
  const pendingItems = o.items.filter((i) => i.status === "PENDING").length;

  return (
    <PortalShell me={me} active="/work">
      <AutoRefresh active={o.status !== "DELIVERED"} />
      <Link href="/work" className="text-sm text-emerald-800 hover:underline">← My jobs</Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="font-mono text-2xl font-bold">{o.code}</h1>
        <StatusPill status={o.status} />
        <span className="text-sm text-stone-500">{SERVICE_LABELS[o.service]}{o.priority ? " · PRIORITY" : ""}</span>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          {isShopper && o.service === "ANYWHERE" && (
            <section className="card">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-lg font-bold">Shopping list · {o.pickupName}</h2>
                {o.status === "SHOPPER_ASSIGNED" && <ActionButton label="I'm at the shop: start" path={`/work/jobs/${o.id}/start`} />}
              </div>
              <p className="mt-1 text-sm text-stone-600">If unavailable: <strong>{SUBSTITUTION_LABELS[o.substitutionPref]}</strong></p>
              <div className={`mt-3 rounded-xl p-3 text-sm ${spent > available ? "bg-red-50 text-red-900" : "bg-stone-50"}`}>
                Spent so far <strong className="tabular-nums">{m(spent)}</strong> of <strong className="tabular-nums">{m(available)}</strong> available
                {o.floatMinor ? <> · float you were sent: {m(o.floatMinor)}</> : null}
              </div>
              <ul className="mt-3 divide-y divide-stone-100">
                {o.items.map((it) => <ItemEditor key={it.id} orderId={o.id} item={it} editable={o.status === "SHOPPING"} currency={o.currency} allowSwap={o.substitutionPref !== "NEVER"} />)}
              </ul>
              {o.status === "SHOPPING" && (
                <div className="mt-4 border-t border-stone-100 pt-4">
                  {pendingItems > 0 || waiting > 0 ? (
                    <p className="text-sm text-stone-600">
                      {pendingItems > 0 && `${pendingItems} item(s) still to mark. `}
                      {waiting > 0 && `Waiting for the customer to answer ${waiting} swap(s).`}
                    </p>
                  ) : (
                    <ReceiptForm orderId={o.id} suggestedMinor={spent} />
                  )}
                </div>
              )}
              {o.actualGoodsMinor !== null && <p className="mt-3 text-sm">Receipt: <strong>{m(o.actualGoodsMinor)}</strong> ({o.receiptRef})</p>}
              {["SHOPPING", "TOP_UP_REQUIRED", "AWAITING_PICKUP"].includes(o.status) && (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-stone-100 pt-4">
                  <PhotoUpload orderId={o.id} kind="RECEIPT" label="Photo of receipt" />
                  <PhotoUpload orderId={o.id} kind="ITEM" label="Photo of an item / shelf" />
                </div>
              )}
              <div className="mt-3"><PhotoStrip photos={o.photos.filter((p) => ["RECEIPT", "ITEM", "SUBSTITUTION"].includes(p.kind))} title="Your photos" /></div>
            </section>
          )}

          {isDriver && (
            <section className="card space-y-3 text-sm">
              <h2 className="text-lg font-bold">Delivery</h2>
              <div>
                <p className="font-semibold">Collect from</p>
                <p>{o.service === "ANYWHERE" ? `${o.shopper?.name ?? "The shopper"} at ${o.pickupName}, ${o.pickupAddress}` : `${o.pickupName}, ${o.pickupAddress}`}</p>
                {o.pickupContact && <p>Contact: <a className="text-emerald-800 underline" href={`tel:${o.pickupContact}`}>{o.pickupContact}</a></p>}
                {o.packageDesc && <p className="text-stone-600">{o.packageDesc}</p>}
              </div>
              <div>
                <p className="font-semibold">Deliver to</p>
                <p>{o.dropoff.recipientName} · <a className="text-emerald-800 underline" href={`tel:${o.dropoff.recipientPhone}`}>{o.dropoff.recipientPhone}</a></p>
                <p>{o.dropoff.line1}, {o.dropoff.suburb}{o.dropoff.landmark ? ` (${o.dropoff.landmark})` : ""}</p>
                {o.notes && <p className="text-stone-600">Note: {o.notes}</p>}
              </div>
              {o.status === "AWAITING_PICKUP" && <ActionButton label="I've collected it" path={`/work/jobs/${o.id}/pickup`} />}
              {o.status === "OUT_FOR_DELIVERY" && <DeliverForm orderId={o.id} defaultName={o.dropoff.recipientName} />}
              {(o.status === "OUT_FOR_DELIVERY" || o.status === "AWAITING_PICKUP") && (
                <div className="flex flex-wrap gap-2">
                  {o.status === "AWAITING_PICKUP" && <PhotoUpload orderId={o.id} kind="PICKUP" label="Photo at pickup" />}
                  {o.status === "OUT_FOR_DELIVERY" && <PhotoUpload orderId={o.id} kind="DELIVERY" label="Proof of delivery photo" />}
                </div>
              )}
              <PhotoStrip photos={o.photos.filter((p) => p.kind === "PICKUP" || p.kind === "DELIVERY")} title="Delivery photos" />
              {o.status === "DELIVERED" && <p className="font-semibold text-emerald-800">Delivered to {o.deliveredTo}. Thank you!</p>}
              {["FUNDED", "SHOPPER_ASSIGNED", "SHOPPING", "TOP_UP_REQUIRED"].includes(o.status) && <p className="text-stone-500">Not ready for collection yet. This page updates by itself.</p>}
            </section>
          )}
        </div>

        <aside className="card h-fit">
          <h2 className="mb-3 text-lg font-bold">Timeline</h2>
          <Timeline events={o.events} />
        </aside>
      </div>
    </PortalShell>
  );
}
