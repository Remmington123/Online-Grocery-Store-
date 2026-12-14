import { adminSetPaid, adminSetStatus, isAdmin } from "@/app/actions";
import { formatTimestamp, getOrderItems, listAllOrders } from "@/lib/orders";
import { ORDER_STATUSES, PAYMENT_METHODS, SUBSTITUTION_OPTIONS, formatDate, money } from "@/lib/pricing";
import { StatusBadge } from "@/components/status-badge";
import { AdminLoginForm } from "./login-form";

/**
 * Minimal operator page: see incoming orders and move them through the statuses
 * (drivers are assigned by phone for now). Protected by ADMIN_PIN in .env.local.
 * This grows into the full admin dashboard in a later phase.
 */
export default async function AdminPage() {
  if (!(await isAdmin())) return <AdminLoginForm />;

  const orders = listAllOrders();
  const open = orders.filter((o) => o.status !== "delivered" && o.status !== "cancelled");
  const revenue = orders
    .filter((o) => o.status === "delivered")
    .reduce((s, o) => s + o.service_fee_cents, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold">Orders — operator view</h1>
        <div className="flex gap-3 text-sm">
          <span className="card px-4 py-2"><strong>{open.length}</strong> open</span>
          <span className="card px-4 py-2"><strong>{orders.length}</strong> total</span>
          <span className="card px-4 py-2">Service fees earned: <strong>{money(revenue)}</strong></span>
        </div>
      </div>

      {orders.length === 0 && <p className="card text-stone-600">No orders yet.</p>}

      <ul className="space-y-4">
        {orders.map((o) => {
          const items = getOrderItems(o.id);
          return (
            <li key={o.id} className="card space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-lg font-bold">{o.code}</p>
                <StatusBadge status={o.status} />
                <span className="text-sm text-stone-500">placed {formatTimestamp(o.created_at)}</span>
                <span className="ml-auto text-lg font-bold tabular-nums">{money(o.total_cents)}</span>
              </div>
              <div className="grid gap-3 text-sm sm:grid-cols-3">
                <div>
                  <p className="font-semibold">Deliver to</p>
                  <p>{o.recipient_name} · <a className="text-emerald-800 underline" href={`tel:${o.recipient_phone}`}>{o.recipient_phone}</a></p>
                  <p>{o.address}, {o.suburb}</p>
                  <p>{formatDate(o.delivery_date)}, {o.delivery_slot}</p>
                  {o.notes && <p className="text-stone-600">Note: {o.notes}</p>}
                </div>
                <div>
                  <p className="font-semibold">Shopping list ({o.item_count} items)</p>
                  <ul>
                    {items.map((i) => <li key={i.id}>{i.qty} × {i.name} ({i.unit})</li>)}
                  </ul>
                  {o.special_requests && <p className="mt-1"><strong>Extra:</strong> {o.special_requests}</p>}
                </div>
                <div>
                  <p className="font-semibold">Preferences</p>
                  <p>Substitutions: {SUBSTITUTION_OPTIONS.find((s) => s.id === o.substitution_pref)?.label}</p>
                  {o.preferred_store && <p>Shop: {o.preferred_store}</p>}
                  <p>
                    Pay: {PAYMENT_METHODS.find((p) => p.id === o.payment_method)?.label} —{" "}
                    {o.payment_status === "paid" ? <span className="text-emerald-700">paid</span> : <span className="text-amber-700">pending</span>}
                  </p>
                  {o.payment_status !== "paid" && (
                    <form action={adminSetPaid}>
                      <input type="hidden" name="code" value={o.code} />
                      <button className="mt-1 text-emerald-800 underline">Mark as paid</button>
                    </form>
                  )}
                </div>
              </div>
              {o.status !== "delivered" && o.status !== "cancelled" && (
                <form action={adminSetStatus} className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3">
                  <input type="hidden" name="code" value={o.code} />
                  <select name="status" defaultValue={nextStatus(o.status)} className="field w-auto">
                    {ORDER_STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                    <option value="cancelled">Cancelled</option>
                  </select>
                  <input name="note" placeholder="Note for customer (optional), e.g. Driver: Tendai, ABC 1234" className="field min-w-0 flex-1" />
                  <button className="btn-primary py-2.5">Update</button>
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function nextStatus(current: string): string {
  const idx = ORDER_STATUSES.findIndex((s) => s.id === current);
  return ORDER_STATUSES[Math.min(idx + 1, ORDER_STATUSES.length - 1)].id;
}
