"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ORDER_STATUS_LABELS, ITEM_STATUS_LABELS, formatMoney, type Currency, type OrderStatus, type ItemStatus } from "@groceryy/shared";
import { STATUS_TONE, when, type Order } from "@/lib/orders";
import { api, errorMessage } from "@/lib/api-client";

export function StatusPill({ status }: { status: OrderStatus }) {
  return <span className={`pill ${STATUS_TONE[status]}`}>{ORDER_STATUS_LABELS[status]}</span>;
}

const ITEM_TONE: Record<ItemStatus, string> = {
  PENDING: "bg-stone-100 text-stone-700",
  FOUND: "bg-emerald-100 text-emerald-900",
  UNAVAILABLE: "bg-red-100 text-red-900",
  SUB_PROPOSED: "bg-amber-100 text-amber-900",
  SUB_APPROVED: "bg-emerald-100 text-emerald-900",
  SUB_REJECTED: "bg-stone-200 text-stone-700",
};
export function ItemPill({ status }: { status: ItemStatus }) {
  return <span className={`pill ${ITEM_TONE[status]}`}>{ITEM_STATUS_LABELS[status]}</span>;
}

/** Re-fetch the server-rendered page every few seconds while an order is moving (simple live updates). */
export function AutoRefresh({ seconds = 8, active = true }: { seconds?: number; active?: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds, active]);
  return null;
}

export function Timeline({ events }: { events: Order["events"] }) {
  return (
    <ol className="space-y-3">
      {[...events].reverse().map((e, i) => (
        <li key={e.id} className="flex gap-3 text-sm">
          <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${i === 0 ? "bg-emerald-600" : "bg-stone-300"}`} />
          <div>
            <p className={i === 0 ? "font-medium" : "text-stone-600"}>{e.message}</p>
            <p className="text-xs text-stone-400">{when(e.createdAt)}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function MoneyLines({ order }: { order: Order }) {
  const m = (n: number) => formatMoney(n, order.currency as Currency);
  return (
    <div className="space-y-1 text-sm">
      {order.service === "ANYWHERE" && <Row label="Groceries (your budget)" v={m(order.goodsMinor)} />}
      {order.service === "ONLINE" && <Row label="Groceries" v={m(order.goodsMinor)} />}
      {order.bufferMinor > 0 && <Row label="Price buffer (unspent part comes back)" v={m(order.bufferMinor)} />}
      {order.feeLines.map((f) => <Row key={f.type} label={f.label} v={m(f.amountMinor)} />)}
      <div className="flex justify-between border-t border-stone-100 pt-2 font-bold"><span>Paid up front</span><span className="tabular-nums">{m(order.totalMinor)}</span></div>
      {order.actualGoodsMinor !== null && order.actualGoodsMinor !== order.goodsMinor && <Row label="Groceries actually cost" v={m(order.actualGoodsMinor)} />}
      {order.topUpMinor ? <Row label="Top-up" v={m(order.topUpMinor)} /> : null}
      {order.creditedMinor ? <div className="flex justify-between font-semibold text-emerald-800"><span>Credited to your Groceryy wallet</span><span className="tabular-nums">{m(order.creditedMinor)}</span></div> : null}
    </div>
  );
}

function Row({ label, v }: { label: string; v: string }) {
  return <div className="flex justify-between gap-3"><span className="text-stone-600">{label}</span><span className="tabular-nums">{v}</span></div>;
}

/** Button that calls the API then refreshes the page; shows errors inline. */
export function ActionButton({
  label, method = "POST", path, body, confirmText, className = "btn-primary", onDone,
}: {
  label: string; method?: "POST" | "DELETE"; path: string; body?: unknown; confirmText?: string; className?: string; onDone?: () => void;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col gap-1">
      <button
        className={className}
        disabled={pending}
        onClick={async () => {
          if (confirmText && !confirm(confirmText)) return;
          setPending(true);
          setError(null);
          try {
            await api(method, path, body ?? {});
            onDone?.();
            router.refresh();
          } catch (e) {
            setError(errorMessage(e));
          } finally {
            setPending(false);
          }
        }}
      >
        {pending ? "Please wait…" : label}
      </button>
      {error && <span className="text-sm text-red-700">{error}</span>}
    </span>
  );
}
