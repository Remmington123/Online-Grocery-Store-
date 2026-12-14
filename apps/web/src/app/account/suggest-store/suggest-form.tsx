"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { useSubmit } from "@/lib/use-submit";

type Result = { duplicateOf?: "store" | "request"; store?: { name: string; slug: string } };

export function SuggestForm({ defaultName }: { defaultName?: string }) {
  const { pending, error, run } = useSubmit();
  const [result, setResult] = useState<Result | null>(null);
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        const s = (k: string) => String(fd.get(k) ?? "").trim() || undefined;
        await run(() => api<Result>("POST", "/me/store-requests", { name: s("name"), area: s("area"), contact: s("contact"), note: s("note") }), (r) => {
          setResult(r);
          form.reset();
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="name">Store name</label><input id="name" name="name" className="field" defaultValue={defaultName} required maxLength={120} /></div>
        <div><label className="label" htmlFor="area">Where is it?</label><input id="area" name="area" className="field" placeholder="e.g. Sam Levy's Village, Borrowdale" required maxLength={200} /></div>
      </div>
      <div><label className="label" htmlFor="contact">Phone or contact person (if you know it)</label><input id="contact" name="contact" className="field" maxLength={120} /></div>
      <div><label className="label" htmlFor="note">Anything else?</label><textarea id="note" name="note" className="field" maxLength={400} /></div>
      {error && <p className="error-box">{error}</p>}
      {result && (
        <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
          {result.duplicateOf === "store" && result.store ? (
            <>Good news: <Link className="font-semibold underline" href={`/shop/${result.store.slug}`}>{result.store.name}</Link> is already on Groceryy.</>
          ) : result.duplicateOf === "request" ? (
            "Thanks! Others asked for this store too. We've added your vote."
          ) : (
            "Thanks! We'll look into it and let you know."
          )}
        </p>
      )}
      <button className="btn-primary" disabled={pending}>{pending ? "Sending…" : "Suggest store"}</button>
    </form>
  );
}
