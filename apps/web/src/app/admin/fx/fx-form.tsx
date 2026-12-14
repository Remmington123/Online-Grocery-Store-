"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "@/lib/api-client";

export function FxForm({ current }: { current: string | null }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  return (
    <form
      className="card h-fit space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const rate = String(new FormData(e.currentTarget).get("rate")).trim();
        if (!confirm(`Set the rate to ${rate} ZWG per USD for all new quotes?`)) return;
        setPending(true);
        try {
          setError(null);
          await api("POST", "/admin/pricing/fx", { rate });
          router.refresh();
        } catch (err) {
          setError(errorMessage(err));
        } finally {
          setPending(false);
        }
      }}
    >
      <label className="label" htmlFor="rate">New rate (ZWG for 1 USD)</label>
      <input id="rate" name="rate" className="field" inputMode="decimal" placeholder={current ?? "26.75"} required />
      {error && <p className="error-box">{error}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Saving…" : "Set rate"}</button>
    </form>
  );
}
