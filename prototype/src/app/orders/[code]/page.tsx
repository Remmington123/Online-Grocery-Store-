import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cancelOrder } from "@/app/actions";
import { getCurrentUser } from "@/lib/auth";
import { formatTimestamp, getOrderByCode, getOrderEvents, getOrderItems } from "@/lib/orders";
import {
  ORDER_STATUSES,
  PAYMENT_METHODS,
  SUBSTITUTION_OPTIONS,
  formatDate,
  money,
  statusLabel,
} from "@/lib/pricing";
import { StatusBadge } from "@/components/status-badge";
import { AutoRefresh, ClearCart } from "@/components/order-live";

export default async function OrderPage({ params, searchParams }: PageProps<"/orders/[code]">) {
  const { code } = await params;
  const { new: isNew } = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/orders/${encodeURIComponent(code)}`);

  const order = getOrderByCode(code);
  if (!order || order.user_id !== user.id) notFound();

  const items = getOrderItems(order.id);
  const events = getOrderEvents(order.id);
  const cancelled = order.status === "cancelled";
  const currentIdx = ORDER_STATUSES.findIndex((s) => s.id === order.status);
  const reachedAt = (status: string) => events.findLast((e) => e.status === status)?.created_at;
  const canCancel = order.status === "placed" || order.status === "confirmed";

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {isNew && <ClearCart />}
      <AutoRefresh active={!cancelled && order.status !== "delivered"} />

      {isNew && (
        <div className="rounded-2xl bg-emerald-700 p-5 text-white">
          <p className="text-lg font-bold">Thank you! Your order is in. 🎉</p>
          <p className="text-emerald-100">
            We&apos;ll call {order.recipient_phone} to confirm. Keep this page open to follow your
            order.
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href="/orders" className="text-sm text-emerald-800 hover:underline">← My orders</Link>
          <h1 className="text-2xl font-bold">Order {order.code}</h1>
          <p className="text-sm text-stone-500">Placed {formatTimestamp(order.created_at)}</p>
        </div>
        <StatusBadge status={order.status} />
      </div>

      {/* Tracking timeline */}
      <section className="card">
        <h2 className="mb-4 text-lg font-bold">Tracking</h2>
        {cancelled ? (
          <p className="rounded-xl bg-red-50 p-3 text-red-800">
            This order was cancelled.{" "}
            {events.findLast((e) => e.status === "cancelled")?.note ?? ""}
          </p>
        ) : (
          <ol className="relative space-y-5 border-l-2 border-stone-200 pl-6">
            {ORDER_STATUSES.map((s, idx) => {
              const done = idx <= currentIdx;
              const at = reachedAt(s.id);
              return (
                <li key={s.id} className="relative">
                  <span
                    className={`absolute -left-[33px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full border-2 ${
                      done ? "border-emerald-700 bg-emerald-700" : "border-stone-300 bg-white"
                    } ${idx === currentIdx ? "ring-4 ring-emerald-200" : ""}`}
                  />
                  <p className={`font-semibold ${done ? "text-stone-900" : "text-stone-400"}`}>
                    {s.label}
                    {at && <span className="ml-2 text-xs font-normal text-stone-500">{formatTimestamp(at)}</span>}
                  </p>
                  {done && <p className="text-sm text-stone-600">{s.detail}</p>}
                </li>
              );
            })}
          </ol>
        )}
        {events.some((e) => e.note && e.status !== "placed") && (
          <div className="mt-5 rounded-xl bg-stone-50 p-3 text-sm">
            <p className="mb-1 font-semibold">Updates from your shopper</p>
            <ul className="space-y-1">
              {events
                .filter((e) => e.note && e.status !== "placed")
                .map((e) => (
                  <li key={e.id}>
                    <span className="text-stone-500">{formatTimestamp(e.created_at)} · {statusLabel(e.status)}:</span>{" "}
                    {e.note}
                  </li>
                ))}
            </ul>
          </div>
        )}
      </section>

      <div className="grid gap-5 sm:grid-cols-2">
        <section className="card space-y-1 text-sm">
          <h2 className="mb-2 text-lg font-bold">Delivery</h2>
          <p><strong>{order.recipient_name}</strong> · {order.recipient_phone}</p>
          <p>{order.address}, {order.suburb}</p>
          <p>{formatDate(order.delivery_date)}, {order.delivery_slot}</p>
          {order.notes && <p className="text-stone-600">Note: {order.notes}</p>}
        </section>
        <section className="card space-y-1 text-sm">
          <h2 className="mb-2 text-lg font-bold">Payment & preferences</h2>
          <p>
            {PAYMENT_METHODS.find((p) => p.id === order.payment_method)?.label} ·{" "}
            <span className={order.payment_status === "paid" ? "text-emerald-700" : "text-amber-700"}>
              {order.payment_status === "paid" ? "Paid" : "Payment pending"}
            </span>
          </p>
          <p>Out of stock: {SUBSTITUTION_OPTIONS.find((s) => s.id === order.substitution_pref)?.label}</p>
          {order.preferred_store && <p>Preferred shop: {order.preferred_store}</p>}
        </section>
      </div>

      <section className="card">
        <h2 className="mb-3 text-lg font-bold">Items</h2>
        <ul className="divide-y divide-stone-100 text-sm">
          {items.map((i) => (
            <li key={i.id} className="flex justify-between gap-2 py-2">
              <span>{i.qty} × {i.name} <span className="text-stone-500">({i.unit})</span></span>
              <span className="tabular-nums">{money(i.qty * i.price_cents)}</span>
            </li>
          ))}
          {order.special_requests && (
            <li className="py-2">
              <span className="font-medium">Special requests:</span> {order.special_requests}
              <span className="block text-xs text-stone-500">Priced in store, added to the final bill.</span>
            </li>
          )}
        </ul>
        <div className="mt-3 space-y-1 border-t border-stone-100 pt-3 text-sm">
          <div className="flex justify-between"><span>Items (estimate)</span><span className="tabular-nums">{money(order.subtotal_cents)}</span></div>
          <div className="flex justify-between text-stone-600"><span>Service fee</span><span className="tabular-nums">{money(order.service_fee_cents)}</span></div>
          <div className="flex justify-between text-stone-600"><span>Delivery ({order.suburb})</span><span className="tabular-nums">{money(order.delivery_fee_cents)}</span></div>
          <div className="flex justify-between pt-1 text-base font-bold"><span>Total</span><span className="tabular-nums">{money(order.total_cents)}</span></div>
        </div>
      </section>

      {canCancel && (
        <form action={cancelOrder} className="text-center">
          <input type="hidden" name="code" value={order.code} />
          <button className="text-sm font-medium text-red-700 hover:underline">Cancel this order</button>
        </form>
      )}
    </div>
  );
}
