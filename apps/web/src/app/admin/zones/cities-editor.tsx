"use client";

import { api } from "@/lib/api-client";
import type { AdminCity } from "@/lib/cities";
import { useSubmit } from "@/lib/use-submit";

/** Switch cities on and off, and add new ones. A city can only go live once it has zones and delivery fees. */
export function CitiesEditor({ cities }: { cities: AdminCity[] }) {
  const { pending, error, run } = useSubmit();
  const toggle = (c: AdminCity) => run(() => api("PUT", `/admin/pricing/cities/${encodeURIComponent(c.name)}`, { name: c.name, sortOrder: c.sortOrder, active: !c.active }));
  return (
    <section className="card">
      <h2 className="text-lg font-bold">Cities</h2>
      <p className="mt-1 text-sm text-stone-600">
        Customers can only order in live cities. Before switching a city on, add its delivery zones (below), a delivery fee for each zone (Fees page),
        and local shoppers and drivers with that city as their home zone.
      </p>
      <table className="table mt-3">
        <thead><tr><th>City</th><th>Zones</th><th>Stores</th><th>Staff</th><th>Status</th><th /></tr></thead>
        <tbody>
          {cities.map((c) => (
            <tr key={c.name}>
              <td className="font-semibold">{c.name}</td>
              <td className="tabular-nums">{c.activeZones}{c.zones !== c.activeZones ? ` of ${c.zones}` : ""}</td>
              <td className="tabular-nums">{c.stores}</td>
              <td className="tabular-nums">{c.staff}</td>
              <td>
                {c.active ? <span className="pill bg-emerald-100 text-emerald-900">Live</span> : <span className="pill bg-stone-100 text-stone-600">Not live</span>}
                {!c.active && c.zones > 0 && c.launchProblems.length > 0 && <p className="mt-1 text-xs text-amber-800">{c.launchProblems[0]}</p>}
              </td>
              <td className="text-right">
                <button
                  className={c.active ? "btn-ghost py-1 text-sm" : "btn-primary py-1 text-sm"}
                  disabled={pending || (!c.active && c.launchProblems.length > 0)}
                  title={!c.active && c.launchProblems.length ? c.launchProblems.join(" ") : undefined}
                  onClick={() => {
                    if (c.active && !confirm(`Stop taking new orders in ${c.name}? Orders already placed carry on.`)) return;
                    void toggle(c);
                  }}
                >
                  {c.active ? "Switch off" : "Go live"}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form
        className="mt-4 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const name = String(new FormData(form).get("name") ?? "").trim();
          void run(() => api("POST", "/admin/pricing/cities", { name, active: false }), () => form.reset());
        }}
      >
        <input name="name" className="field w-56" placeholder="Add a city or town, e.g. Chegutu" required maxLength={80} aria-label="New city" />
        <button className="btn-ghost" disabled={pending}>Add city</button>
      </form>
      {error && <p className="error-box mt-3">{error}</p>}
    </section>
  );
}
