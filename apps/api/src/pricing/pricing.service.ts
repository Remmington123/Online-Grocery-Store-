import { Injectable } from "@nestjs/common";
import { quote, type FeeRule, type QuoteInput } from "@groceryy/shared";
import { PrismaService } from "../prisma/prisma.service";

@Injectable()
export class PricingService {
  constructor(private readonly prisma: PrismaService) {}

  async activeRules(): Promise<FeeRule[]> {
    const rows = await this.prisma.feeRule.findMany({ where: { active: true } });
    return rows.map(toShared);
  }

  async quote(input: QuoteInput) {
    return quote(await this.activeRules(), input);
  }

  /**
   * Zone for a suburb in a city (both case-insensitive), or null if we don't deliver there yet.
   * Only active zones in live cities count.
   */
  async zoneForSuburb(suburb: string, city: string) {
    const zones = await this.prisma.zone.findMany({
      where: { active: true, city: { equals: city.trim(), mode: "insensitive" }, cityRef: { active: true } },
    });
    const s = suburb.trim().toLowerCase();
    return zones.find((z) => z.suburbs.some((x) => x.toLowerCase() === s)) ?? null;
  }

  /** The official spelling of a city name, or null if it isn't one we know. */
  async cityName(city: string) {
    const c = await this.prisma.city.findFirst({ where: { name: { equals: city.trim(), mode: "insensitive" } }, select: { name: true } });
    return c?.name ?? null;
  }

  /** Live cities with the suburbs we deliver to, for address forms and the store finder. */
  async liveCities() {
    const cities = await this.prisma.city.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: { zones: { where: { active: true }, select: { suburbs: true } } },
    });
    return cities.map((c) => ({ name: c.name, suburbs: [...new Set(c.zones.flatMap((z) => z.suburbs))].sort() }));
  }

  /**
   * Why a city can't go live yet (empty when it can): it needs at least one active zone, and every
   * active zone needs a delivery fee (its own rule or one that applies to every zone).
   */
  async cityLaunchProblems(city: string) {
    const zones = await this.prisma.zone.findMany({ where: { city, active: true }, select: { id: true, name: true } });
    if (zones.length === 0) return [`${city} has no active delivery zones yet. Add one on the Delivery zones page.`];
    const rules = await this.prisma.feeRule.findMany({ where: { feeType: "DELIVERY", active: true }, select: { zoneId: true } });
    if (rules.some((r) => r.zoneId === null)) return [];
    const covered = new Set(rules.map((r) => r.zoneId));
    return zones.filter((z) => !covered.has(z.id)).map((z) => `${city} ${z.name} has no delivery fee. Add one on the Fees page.`);
  }

  async currentFxRate() {
    return this.prisma.fxRate.findFirst({
      where: { base: "USD", quote: "ZWG", effectiveFrom: { lte: new Date() } },
      orderBy: { effectiveFrom: "desc" },
    });
  }
}

export function toShared(r: {
  id: string;
  feeType: string;
  service: string;
  zoneId: string | null;
  calc: string;
  value: number;
  minMinor: number | null;
  maxMinor: number | null;
  currency: string;
  active: boolean;
}): FeeRule {
  return { ...r } as FeeRule;
}
