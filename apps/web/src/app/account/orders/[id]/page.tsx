import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ACTIVE_STATUSES, SUBSTITUTION_LABELS, formatMoney } from "@groceryy/shared";
import { PortalShell } from "@/components/portal-shell";
import { AutoRefresh, ItemPill, MoneyLines, StatusPill, Timeline, ActionButton } from "@/components/order-bits";
import { apiGet, requireRole } from "@/lib/api-server";
import { SERVICE_LABELS, type Order } from "@/lib/orders";
import { PayForm } from "./pay-form";
import { OrderAgainOnline, RateOrder } from "./after-delivery";
import { PhotoStrip } from "@/components/photos";

export const metadata: Metadata = { title: "Order" };

export default async function OrderPage({ params }: PageProps<"/account/orders/[id]">) {
  const { id } = await params;
  const me = await requireRole(["customer"], `/account/orders/${id}`);
  const [r, wallet] = await Promise.all([apiGet<Order>(`/orders/${id}`), apiGet<{ balanceMinor: number }>("/me/wallet")]);
  if (!r.ok) notFound();
  const o = r.data;
  const credit = wallet.ok ? wallet.data.balanceMinor : 0;
  const pending = o.payments.find((p) => p.status === "PENDING");
  const needsPayment = o.status === "AWAITING_PAYMENT" || o.status === "TOP_UP_REQUIRED";
  const canCancel = o.status === "AWAITING_PAYMENT" || o.status === "FUNDED" || (o.service === "DELIVER" && o.status === "AWAITING_PICKUP") || o.status === "STORE_REVIEW";
  const live = ACTIVE_STATUSES.includes(o.status) || o.status === "AWAITING_PAYMENT";

  return (
    <PortalShell me={me} active="/account">
      <AutoRefresh active={live} />
      <Link href="/account" className="text-sm text-emerald-800 hover:underline">← My orders</Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="font-mono text-2xl font-bold">{o.code}</h1>
        <StatusPill status={o.status} />
        <span className="text-sm text-stone-500">{SERVICE_LABELS[o.service]}{o.priority ? " · Priority" : ""}</span>
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          {needsPayment && o.paymentInstructions && (
            <section className="card border-amber-300 bg-amber-50/50">
              <h2 className="text-lg font-bold">{o.status === "TOP_UP_REQUIRED" ? "Top-up needed" : "Pay to start your order"}</h2>
              {o.paymentInstructions.paidMinor > 0 && (
                <p className="mt-1 text-sm text-emerald-800">
                  {formatMoney(o.paymentInstructions.paidMinor, o.currency)} paid so far · {formatMoney(o.paymentInstructions.remainingMinor, o.currency)} to go
                </p>
              )}
              {credit > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-white p-3 text-sm">
                  <span>You have <strong>{formatMoney(credit, o.currency)}</strong> Groceryy credit.</span>
                  <ActionButton
                    label={credit >= o.paymentInstructions.remainingMinor ? "Pay with my credit" : `Use ${formatMoney(credit, o.currency)} credit`}
                    path={`/orders/${o.id}/pay-with-credit`}
                    className="btn-primary py-1.5 text-sm"
                  />
                </div>
              )}
              <p className="mt-3 font-semibold">{credit > 0 ? "Or pay the rest: " : ""}{o.paymentInstructions.headline}</p>
              <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-stone-700">
                {o.paymentInstructions.steps.map((s) => <li key={s}>{s}</li>)}
              </ol>
              {pending ? (
                <p className="mt-3 rounded-xl bg-white p-3 text-sm">
                  ✅ We received your reference <strong>{pending.customerRef}</strong> and are checking the payment. This page updates by itself.
                </p>
              ) : null}
              <PayForm orderId={o.id} defaultPhone={me.phone} resubmit={!!pending} />
            </section>
          )}

          {o.service === "ANYWHERE" && (
            <section className="card">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-lg font-bold">Your list · {o.pickupName}</h2>
                <span className="text-xs text-stone-500">If unavailable: {SUBSTITUTION_LABELS[o.substitutionPref]}</span>
              </div>
              <ul className="mt-3 divide-y divide-stone-100">
                {o.items.map((it) => (
                  <li key={it.id} className="py-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{it.name}</span>
                      <span className="text-stone-500">× {it.quantity}</span>
                      {it.note && <span className="text-stone-400">({it.note})</span>}
                      <span className="ml-auto"><ItemPill status={it.status} /></span>
                      {it.actualPriceMinor !== null && <span className="tabular-nums">{formatMoney(it.actualPriceMinor, o.currency)}</span>}
                    </div>
                    {it.subName && (
                      <div className={`mt-2 rounded-xl p-3 ${it.status === "SUB_PROPOSED" ? "bg-amber-50" : "bg-stone-50"}`}>
                        <p>
                          Swap: <strong>{it.subName}</strong> for {formatMoney(it.subPriceMinor ?? 0, o.currency)}
                          {it.subNote && <span className="text-stone-500"> · {it.subNote}</span>}
                        </p>
                        <div className="mt-2"><PhotoStrip photos={o.photos.filter((p) => p.itemId === it.id)} title="" /></div>
                        {it.status === "SUB_PROPOSED" && (
                          <div className="mt-2 flex gap-2">
                            <ActionButton label="Accept swap" path={`/orders/${o.id}/items/${it.id}/decision`} body={{ approve: true }} className="btn-primary py-1.5 text-sm" />
                            <ActionButton label="No thanks" path={`/orders/${o.id}/items/${it.id}/decision`} body={{ approve: false }} className="btn-ghost py-1.5 text-sm" />
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {o.service === "ONLINE" && (
            <section className="card">
              <h2 className="text-lg font-bold">
                From {o.store ? <Link className="hover:underline" href={`/shop/${o.store.slug}`}>{o.store.name}</Link> : o.pickupName}
              </h2>
              <ul className="mt-3 divide-y divide-stone-100">
                {o.items.map((it) => (
                  <li key={it.id} className={`flex flex-wrap items-center gap-2 py-2.5 text-sm ${it.status === "UNAVAILABLE" ? "text-stone-400 line-through" : ""}`}>
                    <span className="font-medium">{it.name}</span>
                    <span className="text-stone-500">× {it.qty ?? it.quantity}</span>
                    {it.status === "UNAVAILABLE" && <span className="pill bg-stone-200 text-stone-700 no-underline">Out of stock, refunded</span>}
                    <span className="ml-auto tabular-nums">{formatMoney(it.estPriceMinor ?? 0, o.currency)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {o.service === "DELIVER" && (
            <section className="card text-sm">
              <h2 className="text-lg font-bold">Collect from</h2>
              <p className="mt-1">{o.pickupName} · {o.pickupAddress}{o.pickupContact ? ` · ${o.pickupContact}` : ""}</p>
              <p className="mt-1 text-stone-600">{o.packageDesc}</p>
            </section>
          )}

          {o.status === "DELIVERED" && (() => {
            const rated = new Set((o.ratings ?? []).map((r) => r.target));
            const targets = [
              o.storeId && o.store ? { target: "STORE" as const, label: o.store.name } : null,
              o.shopperId && o.shopper ? { target: "SHOPPER" as const, label: `${o.shopper.name} (shopper)` } : null,
              o.driverId && o.driver ? { target: "DRIVER" as const, label: `${o.driver.name} (driver)` } : null,
            ].filter((t): t is NonNullable<typeof t> => !!t && !rated.has(t.target));
            if (rated.size > 0)
              return (
                <section className="card text-sm">
                  <h2 className="font-bold">Your rating</h2>
                  {(o.ratings ?? []).map((r) => <p key={r.target} className="mt-1"><span className="text-amber-500">{"★".repeat(r.stars)}</span><span className="text-stone-300">{"★".repeat(5 - r.stars)}</span> {r.target.toLowerCase()}{r.comment ? ` · “${r.comment}”` : ""}</p>)}
                </section>
              );
            return targets.length > 0 ? (
              <section className="card">
                <h2 className="mb-3 text-lg font-bold">How did we do?</h2>
                <RateOrder orderId={o.id} targets={targets} />
              </section>
            ) : null;
          })()}

          {o.photos.some((p) => !p.itemId) && (
            <section className="card"><PhotoStrip photos={o.photos.filter((p) => !p.itemId)} title="Receipts & delivery photos" /></section>
          )}

          <section className="card">
            <h2 className="text-lg font-bold">Progress</h2>
            <div className="mt-3"><Timeline events={o.events} /></div>
          </section>
        </div>

        <aside className="space-y-5">
          <section className="card space-y-2 text-sm">
            <h2 className="text-lg font-bold">Delivery</h2>
            <p>{o.dropoff.recipientName} · {o.dropoff.recipientPhone}</p>
            <p className="text-stone-600">{o.dropoff.line1}, {o.dropoff.suburb} ({o.dropoff.zoneName})</p>
            {o.shopper && <p>🛒 Shopper: <strong>{o.shopper.name}</strong></p>}
            {o.driver && <p>🛵 Driver: <strong>{o.driver.name}</strong>{o.driver.phone ? <> · <a className="text-emerald-800 underline" href={`tel:${o.driver.phone}`}>{o.driver.phone}</a></> : null}</p>}
          </section>
          <section className="card">
            <h2 className="mb-2 text-lg font-bold">Money</h2>
            <MoneyLines order={o} />
          </section>
          {(o.status === "DELIVERED" || o.status === "CANCELLED") &&
            (o.service === "ONLINE" && o.store && o.storeId ? (
              <OrderAgainOnline
                store={{ id: o.storeId, slug: o.store.slug, name: o.store.name }}
                items={o.items.filter((i) => i.productId && i.qty).map((i) => ({ productId: i.productId!, qty: i.qty! }))}
              />
            ) : o.service !== "ONLINE" ? (
              <Link href={`/account/orders/new?service=${o.service}&from=${o.id}`} className="btn-primary w-full text-center">Order again</Link>
            ) : null)}
          <Link href={`/account/support?order=${o.id}`} className="btn-ghost w-full text-center">Get help with this order</Link>
          {canCancel && (
            <ActionButton
              label="Cancel order"
              path={`/orders/${o.id}/cancel`}
              body={{ reason: "Cancelled by customer" }}
              className="btn-danger w-full"
              confirmText={o.status === "AWAITING_PAYMENT" ? "Cancel this order?" : "Cancel this order? What you paid goes to your Groceryy credit."}
            />
          )}
        </aside>
      </div>
    </PortalShell>
  );
}
