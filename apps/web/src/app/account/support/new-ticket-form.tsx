"use client";

import { TICKET_CATEGORIES, TICKET_CATEGORY_LABELS } from "@groceryy/shared";
import { api } from "@/lib/api-client";
import { useSubmit } from "@/lib/use-submit";

export function NewTicketForm({ orders, defaultOrderId }: { orders: { id: string; code: string; label: string }[]; defaultOrderId?: string }) {
  const { pending, error, run, router } = useSubmit();
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        void run(
          () => api<{ id: string }>("POST", "/me/tickets", {
            orderId: fd.get("orderId") || undefined,
            category: fd.get("category"),
            subject: fd.get("subject"),
            body: fd.get("body"),
          }),
          (t) => router.push(`/account/support/${t.id}`),
        );
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="orderId">Which order?</label>
          <select id="orderId" name="orderId" className="field" defaultValue={defaultOrderId ?? ""}>
            <option value="">Not about an order</option>
            {orders.map((o) => <option key={o.id} value={o.id}>{o.code} · {o.label}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="category">What happened?</label>
          <select id="category" name="category" className="field" defaultValue="MISSING_ITEM">
            {TICKET_CATEGORIES.map((c) => <option key={c} value={c}>{TICKET_CATEGORY_LABELS[c]}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="subject">Subject</label>
        <input id="subject" name="subject" className="field" placeholder="e.g. The bread was missing" required minLength={3} maxLength={120} />
      </div>
      <div>
        <label className="label" htmlFor="body">Tell us more</label>
        <textarea id="body" name="body" className="field min-h-28" required maxLength={2000} />
      </div>
      {error && <p className="error-box">{error}</p>}
      <button className="btn-primary" disabled={pending}>{pending ? "Sending…" : "Send to support"}</button>
    </form>
  );
}
