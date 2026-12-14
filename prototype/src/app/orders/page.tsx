import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { formatTimestamp, listOrdersForUser } from "@/lib/orders";
import { formatDate, money } from "@/lib/pricing";
import { StatusBadge } from "@/components/status-badge";

export default async function OrdersPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/orders");
  const orders = listOrdersForUser(user.id);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">My orders</h1>
      {orders.length === 0 ? (
        <div className="card text-center">
          <p className="text-stone-600">You haven&apos;t placed any orders yet.</p>
          <Link href="/" className="btn-primary mt-4">Start shopping</Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {orders.map((o) => (
            <li key={o.id}>
              <Link href={`/orders/${o.code}`} className="card flex items-center gap-4 hover:border-emerald-600">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{o.code}</p>
                  <p className="text-sm text-stone-500">
                    Placed {formatTimestamp(o.created_at)} · Delivery {formatDate(o.delivery_date)},{" "}
                    {o.delivery_slot}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <StatusBadge status={o.status} />
                  <span className="font-semibold tabular-nums">{money(o.total_cents)}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
