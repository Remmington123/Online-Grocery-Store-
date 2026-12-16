"use client";

import { useState } from "react";
import { api, errorMessage } from "@/lib/api-client";

export type Zone = { id: string; name: string; city: string; suburbs: string[]; active: boolean };

export function ZonesEditor({ initial, cities }: { initial: Zone[]; cities: string[] }) {
  const [zones, setZones] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  async function save(id: string | null, fd: FormData) {
    const body = {
      name: String(fd.get("name")),
      city: String(fd.get("city")),
      suburbs: String(fd.get("suburbs")).split(/[,\n]/).map((s) => s.trim()).filter(Boolean),
      active: fd.get("active") === "on",
    };
    try {
      setError(null);
      if (id) await api("PUT", `/admin/pricing/zones/${id}`, body);
      else await api("POST", "/admin/pricing/zones", body);
      setZones(await api<Zone[]>("GET", "/admin/pricing/zones"));
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    }
  }

  return (
    <div className="mt-5 space-y-4">
      {error && <p className="error-box">{error}</p>}
      {[...zones, null].map((z, i, all) => (
        <div key={z?.id ?? "new"}>
        {(i === 0 || z?.city !== all[i - 1]?.city) && <h3 className="mb-2 mt-4 font-semibold text-stone-700">{z ? z.city : "Add a zone"}</h3>}
        <form
          className="card grid gap-3 sm:grid-cols-[1fr_1fr_auto]"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            if ((await save(z?.id ?? null, new FormData(form))) && !z) form.reset();
          }}
        >
          <div>
            <label className="label">Zone name</label>
            <input name="name" className="field" defaultValue={z?.name ?? ""} placeholder={z ? "" : "New zone, e.g. Zone D"} required />
          </div>
          <div>
            <label className="label">City</label>
            <select name="city" className="field" defaultValue={z?.city ?? cities[0] ?? "Harare"} required>
              {cities.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <label className="flex items-center gap-2 self-end pb-3 text-sm">
            <input type="checkbox" name="active" defaultChecked={z?.active ?? true} className="h-4 w-4 accent-emerald-700" /> Active
          </label>
          <div className="sm:col-span-3">
            <label className="label">Suburbs (comma separated)</label>
            <textarea name="suburbs" rows={2} className="field" defaultValue={z?.suburbs.join(", ") ?? ""} />
          </div>
          <div className="sm:col-span-3">
            <button className={z ? "btn-ghost" : "btn-primary"}>{z ? "Save changes" : "Add zone"}</button>
          </div>
        </form>
        </div>
      ))}
    </div>
  );
}
