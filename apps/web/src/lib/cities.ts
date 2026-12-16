import { apiGet } from "@/lib/api-server";
import type { CityOption } from "@/app/admin/stores/store-form";

export type AdminCity = {
  name: string; active: boolean; sortOrder: number; zones: number; activeZones: number; stores: number; staff: number; launchProblems: string[];
};

/** Admin only: every city with the suburbs of its active zones. */
export async function adminCityOptions(): Promise<CityOption[]> {
  const [cities, zones] = await Promise.all([
    apiGet<AdminCity[]>("/admin/pricing/cities"),
    apiGet<{ city: string; suburbs: string[]; active: boolean }[]>("/admin/pricing/zones"),
  ]);
  const zs = zones.ok ? zones.data.filter((z) => z.active) : [];
  return (cities.ok ? cities.data : []).map((c) => ({
    name: c.name, active: c.active, suburbs: [...new Set(zs.filter((z) => z.city === c.name).flatMap((z) => z.suburbs))].sort(),
  }));
}
