"use client";

import { STORE_REQUEST_LABELS, STORE_REQUEST_STATUSES, type StoreRequestStatus } from "@groceryy/shared";
import { api } from "@/lib/api-client";
import { useSubmit } from "@/lib/use-submit";

export function RequestUpdate({ id, status, adminNote, storeId, stores }: { id: string; status: StoreRequestStatus; adminNote: string | null; storeId: string | null; stores: { id: string; name: string }[] }) {
  const { pending, error, run } = useSubmit();
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        void run(() => api("PUT", `/admin/store-requests/${id}`, { status: fd.get("status"), adminNote: String(fd.get("adminNote") ?? "") || undefined, storeId: fd.get("storeId") || undefined }));
      }}
    >
      <select name="status" className="field w-auto py-1.5 text-sm" defaultValue={status}>
        {STORE_REQUEST_STATUSES.map((s) => <option key={s} value={s}>{STORE_REQUEST_LABELS[s]}</option>)}
      </select>
      <select name="storeId" className="field w-auto py-1.5 text-sm" defaultValue={storeId ?? ""}>
        <option value="">(registered as…)</option>
        {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <input name="adminNote" className="field min-w-40 flex-1 py-1.5 text-sm" defaultValue={adminNote ?? ""} placeholder="Note (shown to the customer if rejected)" maxLength={300} />
      <button className="btn-ghost py-1.5 text-sm" disabled={pending}>Save</button>
      {error && <span className="w-full text-sm text-red-700">{error}</span>}
    </form>
  );
}
