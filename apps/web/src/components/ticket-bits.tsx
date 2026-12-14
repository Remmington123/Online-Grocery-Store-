"use client";

import { useState } from "react";
import { api } from "@/lib/api-client";
import { useSubmit } from "@/lib/use-submit";

export type TicketMessage = { id: string; body: string; internal: boolean; createdAt: string; authorId: string; author: { id: string; name: string } };

/** The conversation. Internal notes (staff only) are shaded yellow. */
export function Thread({ messages, customerId }: { messages: TicketMessage[]; customerId: string }) {
  return (
    <ol className="space-y-3">
      {messages.map((m) => {
        const fromCustomer = m.authorId === customerId;
        return (
          <li
            key={m.id}
            className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${
              m.internal ? "mx-auto border border-amber-200 bg-amber-50" : fromCustomer ? "bg-stone-100" : "ml-auto bg-emerald-50"
            }`}
          >
            <p className="text-xs font-semibold text-stone-500">
              {m.internal ? "Internal note · " : ""}
              {m.author.name} · {new Date(m.createdAt).toLocaleString("en-ZW", { dateStyle: "medium", timeStyle: "short" })}
            </p>
            <p className="mt-1 whitespace-pre-wrap">{m.body}</p>
          </li>
        );
      })}
    </ol>
  );
}

/** Reply box. Staff can tick "internal note" to leave a note customers never see. */
export function ReplyForm({ path, staff = false }: { path: string; staff?: boolean }) {
  const { pending, error, run } = useSubmit();
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  return (
    <form
      className="space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run(() => api("POST", path, staff ? { body, internal } : { body }))) setBody("");
      }}
    >
      <textarea className="field min-h-24" value={body} onChange={(e) => setBody(e.target.value)} placeholder={staff ? "Write to the customer…" : "Write a reply…"} required maxLength={2000} />
      {error && <p className="error-box">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={pending}>{pending ? "Sending…" : internal ? "Add internal note" : "Send"}</button>
        {staff && (
          <label className="flex items-center gap-2 text-sm text-stone-600">
            <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} /> Internal note (customer won&apos;t see it)
          </label>
        )}
      </div>
    </form>
  );
}
