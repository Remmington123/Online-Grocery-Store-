import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PAYMENT_METHOD_LABELS, formatMoney, type PaymentMethod } from "@groceryy/shared";
import { PortalShell } from "@/components/portal-shell";
import { AutoRefresh, ItemPill, MoneyLines, StatusPill, Timeline, ActionButton } from "@/components/order-bits";
import { apiGet, requireRole } from "@/lib/api-server";
import { SERVICE_LABELS, when, type Order } from "@/lib/orders";
import { ADMIN_NAV } from "../../nav";
import { AssignForm, PaymentReview, RefForm, type StaffOption } from "./admin-forms";
import { PhotoStrip } from "@/components/photos";

export const metadata: Metadata = { title: "Order" };

export default async function AdminOrderPage({ params }: PageProps<"/admin/orders/[id]">) {
  const { id } = await params;
  const me = await requireRole(["admin"], `/admin/orders/${id}`);
  const r = await apiGet<Order & { zoneId: string | null }>(`/admin/orders/${id}`);
  if (!r.ok) notFound();
  const o = r.data;
  // Staff come back best suggestion first (online, fewest jobs, local to this order's zone, well rated).
  const zone = o.zoneId ? `&zoneId=${o.zoneId}` : "";
  const [shoppers, drivers] = await Promise.all([apiGet<StaffOption[]>(`/admin/staff?role=shopper${zone}`), apiGet<StaffOption[]>(`/admin/staff?role=driver${zone}`)]);
  const m = (n: number) => formatMoney(n, o.currency);
  const driverAssignable = !["AWAITING_PAYMENT", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"].includes(o.status);

  return (
    <PortalShell me={me} active="/admin" subnav={ADMIN_NAV}>
      <AutoRefresh seconds={15} active={o.status !== "DELIVERED" && o.status !== "CANCELLED"} />
      <Link href="/admin/orders" className="text-sm text-emerald-800 hover:underline">← Orders</Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="font-mono text-2xl font-bold">{o.code}</h1>
        <StatusPill status={o.status} />
        <span className="text-sm text-stone-500">{SERVICE_LABELS[o.service]}{o.priority ? " · PRIORITY" : ""} · {when(o.createdAt)}</span>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <section className="card">
            <h2 className="text-lg font-bold">Payments</h2>
            <ul className="mt-2 divide-y divide-stone-100 text-sm">
              {o.payments.map((p) => (
                <li key={p.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong>{p.purpose === "DEPOSIT" ? "Deposit" : "Top-up"} {m(p.amountMinor)}</strong>
                    <span className="text-stone-500">{p.method === "credit" ? "from Groceryy credit" : `via ${PAYMENT_METHOD_LABELS[p.method as PaymentMethod] ?? p.method} from ${p.payerPhone}`}</span>
                    <span className={`pill ml-auto ${p.status === "CONFIRMED" ? "bg-emerald-100 text-emerald-900" : p.status === "PENDING" ? "bg-amber-100 text-amber-900" : "bg-stone-200"}`}>{p.status}</span>
                  </div>
                  {p.method !== "credit" && <p className="mt-1 text-stone-600">Customer&apos;s reference: <code>{p.customerRef}</code>{p.providerRef && <> · confirmed as <code>{p.providerRef}</code></>}</p>}
                  {p.status === "PENDING" && <PaymentReview paymentId={p.id} customerRef={p.customerRef ?? ""} amount={m(p.amountMinor)} />}
                </li>
              ))}
              {o.payments.length === 0 && <li className="py-2 text-stone-500">The customer hasn&apos;t submitted a payment yet.</li>}
            </ul>
          </section>

          <section className="card space-y-4">
            <h2 className="text-lg font-bold">Team</h2>
            {o.service === "ANYWHERE" && (
              <div>
                <p className="text-sm font-semibold">Personal shopper</p>
                {o.shopper ? (
                  <p className="text-sm">🛒 {o.shopper.name} · {o.shopper.phone} · float {m(o.floatMinor ?? 0)} (ref {o.floatRef})</p>
                ) : o.status === "FUNDED" ? (
                  <AssignForm orderId={o.id} kind="shopper" options={shoppers.ok ? shoppers.data : []} floatMinor={o.goodsMinor + o.bufferMinor} currency={o.currency} />
                ) : (
                  <p className="text-sm text-stone-500">Can be assigned once paid.</p>
                )}
              </div>
            )}
            <div>
              <p className="text-sm font-semibold">Driver</p>
              {o.driver && <p className="text-sm">🛵 {o.driver.name} · {o.driver.phone}</p>}
              {driverAssignable ? (
                <AssignForm orderId={o.id} kind="driver" options={drivers.ok ? drivers.data : []} currency={o.currency} current={o.driver?.id} />
              ) : !o.driver ? (
                <p className="text-sm text-stone-500">Can be assigned after payment, before pickup.</p>
              ) : null}
            </div>
            {o.floatMinor != null && o.actualGoodsMinor !== null && (
              <div className="rounded-xl bg-stone-50 p-3 text-sm">
                <p className="font-semibold">Shopper float</p>
                {o.floatReturnedAt ? (
                  <p>Closed {when(o.floatReturnedAt)}.</p>
                ) : o.floatMinor - o.actualGoodsMinor >= 0 ? (
                  <>
                    <p>Spent {m(o.actualGoodsMinor)} of {m(o.floatMinor)}. Collect <strong>{m(o.floatMinor - o.actualGoodsMinor)}</strong> back from the shopper.</p>
                    <RefForm path={`/admin/orders/${o.id}/float-returned`} label="Mark float returned" placeholder="EcoCash ref / cash receipt no." />
                  </>
                ) : (
                  <>
                    <p>Shopper spent {m(o.actualGoodsMinor)}, more than the {m(o.floatMinor)} float. Reimburse them <strong>{m(o.actualGoodsMinor - o.floatMinor)}</strong>.</p>
                    <RefForm path={`/admin/orders/${o.id}/float-returned`} label="Mark shopper reimbursed" placeholder="EcoCash ref" />
                  </>
                )}
              </div>
            )}
          </section>

          {o.service === "ANYWHERE" ? (
            <section className="card">
              <h2 className="text-lg font-bold">List · {o.pickupName} ({o.pickupAddress})</h2>
              {o.receiptFlagged && <p className="error-box mt-2">⚑ Receipt total doesn&apos;t match the item prices. Check the paper receipt.</p>}
              <ul className="mt-2 divide-y divide-stone-100 text-sm">
                {o.items.map((it) => (
                  <li key={it.id} className="flex flex-wrap items-center gap-2 py-2">
                    <span className="font-medium">{it.name}</span><span className="text-stone-500">× {it.quantity}</span>
                    {it.subName && <span className="text-stone-500">→ {it.subName}</span>}
                    <span className="ml-auto"><ItemPill status={it.status} /></span>
                    {it.actualPriceMinor !== null && <span className="tabular-nums">{m(it.actualPriceMinor)}</span>}
                  </li>
                ))}
              </ul>
              {o.receiptRef && <p className="mt-2 text-sm">Receipt {o.receiptRef}: <strong>{m(o.actualGoodsMinor ?? 0)}</strong></p>}
              {o.status !== "AWAITING_PAYMENT" && !o.photos.some((p) => p.kind === "RECEIPT") && o.actualGoodsMinor !== null && (
                <p className="mt-2 text-sm text-amber-800">No receipt photo uploaded. Collect the paper receipt.</p>
              )}
            </section>
          ) : o.service === "ONLINE" ? (
            <section className="card">
              <h2 className="text-lg font-bold">From {o.pickupName}</h2>
              <p className="text-sm text-stone-500">{o.pickupAddress}{o.store?.phone ? ` · ${o.store.phone}` : ""}</p>
              <ul className="mt-2 divide-y divide-stone-100 text-sm">
                {o.items.map((it) => (
                  <li key={it.id} className={`flex items-center gap-2 py-2 ${it.status === "UNAVAILABLE" ? "text-stone-400 line-through" : ""}`}>
                    <span className="font-medium">{it.qty ?? it.quantity}× {it.name}</span>
                    <span className="ml-auto tabular-nums">{m(it.estPriceMinor ?? 0)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <section className="card text-sm">
              <h2 className="text-lg font-bold">Collect from</h2>
              <p>{o.pickupName} · {o.pickupAddress}{o.pickupContact ? ` · ${o.pickupContact}` : ""}</p>
              <p className="text-stone-600">{o.packageDesc}</p>
            </section>
          )}
        </div>

        <aside className="space-y-5">
          <section className="card space-y-1 text-sm">
            <h2 className="text-lg font-bold">Customer</h2>
            <p>{o.customer.name} · <a className="text-emerald-800 underline" href={`tel:${o.customer.phone}`}>{o.customer.phone}</a></p>
            <p className="text-stone-600">To: {o.dropoff.recipientName}, {o.dropoff.line1}, {o.dropoff.suburb} ({o.dropoff.zoneName})</p>
            {o.notes && <p className="text-stone-600">Note: {o.notes}</p>}
          </section>
          <section className="card"><h2 className="mb-2 text-lg font-bold">Money</h2><MoneyLines order={o} /></section>
          {o.photos.length > 0 && <section className="card"><PhotoStrip photos={o.photos} /></section>}
          <section className="card"><h2 className="mb-3 text-lg font-bold">Timeline</h2><Timeline events={o.events} /></section>
          {(o.status === "AWAITING_PAYMENT" || o.status === "FUNDED" || o.status === "STORE_REVIEW" || (o.service === "DELIVER" && o.status === "AWAITING_PICKUP")) && (
            <ActionButton label="Cancel order" path={`/admin/orders/${o.id}/cancel`} body={{ reason: "Cancelled by Groceryy" }} className="btn-danger w-full"
              confirmText="Cancel this order? Anything paid goes to the customer's Groceryy credit." />
          )}
        </aside>
      </div>
    </PortalShell>
  );
}
