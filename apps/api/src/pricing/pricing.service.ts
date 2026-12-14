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

  /** Zone for a suburb name (case-insensitive), or null if we don't deliver there yet. */
  async zoneForSuburb(suburb: string, city = "Harare") {
    const zones = await this.prisma.zone.findMany({ where: { active: true, city } });
    const s = suburb.trim().toLowerCase();
    return zones.find((z) => z.suburbs.some((x) => x.toLowerCase() === s)) ?? null;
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
