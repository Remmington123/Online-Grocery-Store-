"use client";

import { useState } from "react";
import { api } from "@/lib/api-client";
import { useSubmit } from "@/lib/use-submit";

export function RejectForm({ base }: { base: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { pending, error, run } = useSubmit();
  if (!open) return <button className="btn-ghost" onClick={() => setOpen(true)}>Reject…</button>;
  return (
    <div className="w-full space-y-2">
      <input className="field" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why? The customer sees this (e.g. closing early today)" maxLength={200} />
      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button className="btn-danger" disabled={pending || !reason.trim()} onClick={() => run(() => api("POST", `${base}/reject`, { reason }))}>Reject order</button>
        <button className="btn-ghost" onClick={() => setOpen(false)}>Back</button>
      </div>
    </div>
  );
}

export function ItemToggle({ base, itemId, available }: { base: string; itemId: string; available: boolean }) {
  const { pending, error, run } = useSubmit();
  return (
    <span className="inline-flex flex-col items-end">
      <button className={`${available ? "btn-ghost" : "btn-primary"} py-1 text-xs`} disabled={pending} onClick={() => run(() => api("POST", `${base}/items/${itemId}`, { available: !available }))}>
        {available ? "Out of stock" : "Have it after all"}
      </button>
      {error && <span className="text-xs text-red-700">{error}</span>}
    </span>
  );
}
