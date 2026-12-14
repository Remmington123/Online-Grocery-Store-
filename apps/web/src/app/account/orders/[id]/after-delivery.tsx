"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api-client";
import { useCart } from "@/lib/cart";
import { useSubmit } from "@/lib/use-submit";

type Target = "STORE" | "SHOPPER" | "DRIVER";

/** One row of stars per party who served the order. */
export function RateOrder({ orderId, targets }: { orderId: string; targets: { target: Target; label: string }[] }) {
  const [stars, setStars] = useState<Record<string, number>>({});
  const [comment, setComment] = useState("");
  const { pending, error, run } = useSubmit();
  return (
    <div className="space-y-3">
      {targets.map((t) => (
        <div key={t.target} className="flex flex-wrap items-center gap-3">
          <span className="w-40 text-sm">{t.label}</span>
          <span className="flex gap-1" role="radiogroup" aria-label={`Rate ${t.label}`}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={stars[t.target] === n}
                aria-label={`${n} star${n > 1 ? "s" : ""}`}
                className={`text-2xl leading-none ${n <= (stars[t.target] ?? 0) ? "text-amber-500" : "text-stone-300 hover:text-amber-300"}`}
                onClick={() => setStars((s) => ({ ...s, [t.target]: n }))}
              >
                ★
              </button>
            ))}
          </span>
        </div>
      ))}
      <input className="field" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Anything to add? (optional)" maxLength={300} />
      {error && <p className="error-box">{error}</p>}
      <button
        className="btn-primary"
        disabled={pending || Object.keys(stars).length === 0}
        onClick={() =>
          run(() =>
            api("POST", `/orders/${orderId}/ratings`, {
              ratings: Object.entries(stars).map(([target, n]) => ({ target, stars: n, comment: comment || undefined })),
            }),
          )
        }
      >
        Send rating
      </button>
    </div>
  );
}

/** Shop Online: refill the cart with the same products at today's prices, then go to checkout. */
export function OrderAgainOnline({ store, items }: { store: { id: string; slug: string; name: string }; items: { productId: string; qty: number }[] }) {
  const router = useRouter();
  const { setQty, clear } = useCart();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col gap-1">
      <button
        className="btn-primary w-full"
        onClick={async () => {
          const res = await fetch(`/api/stores/${store.slug}`);
          if (!res.ok) return setMsg("That store isn't taking orders right now.");
          const cat = (await res.json()) as { products: { id: string; name: string; brand: string | null; size: string | null; priceMinor: number; stock: string }[] };
          const byId = new Map(cat.products.map((p) => [p.id, p]));
          clear();
          let added = 0;
          for (const it of items) {
            const p = byId.get(it.productId);
            if (!p || p.stock === "out") continue;
            setQty(store, p.id, { name: [p.brand, p.name, p.size].filter(Boolean).join(" "), priceMinor: p.priceMinor }, it.qty);
            added++;
          }
          if (added === 0) return setMsg("None of these items are available any more.");
          router.push(`/shop/${store.slug}/checkout`);
        }}
      >
        Order again
      </button>
      {msg && <span className="text-sm text-red-700">{msg}</span>}
    </span>
  );
}
