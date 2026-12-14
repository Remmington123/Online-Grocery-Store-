"use client";

import { useState } from "react";
import { api } from "@/lib/api-client";
import { useSubmit } from "@/lib/use-submit";

export function CreditDecision({ id }: { id: string }) {
  const { pending, error, run } = useSubmit();
  const [note, setNote] = useState("");
  return (
    <div className="space-y-2">
      <input className="field text-sm" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      <div className="flex gap-2">
        <button className="btn-primary py-1.5 text-sm" disabled={pending} onClick={() => run(() => api("POST", `/admin/credits/${id}/decide`, { approve: true, note: note || undefined }))}>Approve</button>
        <button className="btn-ghost py-1.5 text-sm" disabled={pending} onClick={() => run(() => api("POST", `/admin/credits/${id}/decide`, { approve: false, note: note || undefined }))}>Reject</button>
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}

export function CashoutDecision({ id }: { id: string }) {
  const { pending, error, run } = useSubmit();
  const [text, setText] = useState("");
  return (
    <div className="space-y-2">
      <input className="field text-sm" placeholder="Payment reference, or reason to reject" value={text} onChange={(e) => setText(e.target.value)} maxLength={300} />
      <div className="flex gap-2">
        <button className="btn-primary py-1.5 text-sm" disabled={pending || !text} onClick={() => run(() => api("POST", `/admin/cashouts/${id}/paid`, { ref: text }))}>I&apos;ve sent it</button>
        <button className="btn-ghost py-1.5 text-sm" disabled={pending || !text} onClick={() => run(() => api("POST", `/admin/cashouts/${id}/reject`, { reason: text }))}>Reject</button>
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
