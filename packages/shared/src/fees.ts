import { percentOf, type Currency } from "./money";

/**
 * Fees are data, not code: admins edit fee rules in the dashboard, and this
 * calculator applies them. Keep it pure so the API and the UI agree exactly.
 */
export const FEE_TYPES = ["SERVICE", "SHOPPING", "DELIVERY", "PRIORITY", "COMMISSION", "BUFFER", "MIN_ORDER"] as const;
export type FeeType = (typeof FEE_TYPES)[number];

export const SERVICES = ["ONLINE", "ANYWHERE", "DELIVER", "ALL"] as const;
export type Service = (typeof SERVICES)[number];

export const FEE_CALCS = ["FLAT", "PERCENT", "PERCENT_MIN"] as const;
export type FeeCalc = (typeof FEE_CALCS)[number];

export const FEE_TYPE_LABELS: Record<FeeType, string> = {
  SERVICE: "Service fee",
  SHOPPING: "Personal shopping fee",
  DELIVERY: "Delivery fee",
  PRIORITY: "Priority delivery",
  COMMISSION: "Store commission",
  BUFFER: "Shopping buffer (held, unspent part returned)",
  MIN_ORDER: "Minimum order",
};

export type FeeRule = {
  id: string;
  feeType: FeeType;
  service: Service;
  zoneId: string | null; // null = every zone
  calc: FeeCalc;
  /** FLAT: minor units. PERCENT / PERCENT_MIN: basis points. */
  value: number;
  /** PERCENT_MIN: the minimum in minor units. */
  minMinor: number | null;
  /** Optional cap in minor units. */
  maxMinor: number | null;
  currency: Currency;
  active: boolean;
};

/** Pick the most specific active rule: exact service+zone beats service-only beats ALL. */
export function pickRule(
  rules: readonly FeeRule[],
  feeType: FeeType,
  service: Exclude<Service, "ALL">,
  zoneId: string | null,
  currency: Currency,
): FeeRule | undefined {
  const candidates = rules.filter(
    (r) =>
      r.active &&
      r.feeType === feeType &&
      r.currency === currency &&
      (r.service === service || r.service === "ALL") &&
      (r.zoneId === null || r.zoneId === zoneId),
  );
  const score = (r: FeeRule) => (r.service === service ? 2 : 0) + (r.zoneId !== null ? 1 : 0);
  return candidates.sort((a, b) => score(b) - score(a))[0];
}

export function applyRule(rule: FeeRule | undefined, baseMinor: number): number {
  if (!rule) return 0;
  let fee: number;
  switch (rule.calc) {
    case "FLAT":
      fee = rule.value;
      break;
    case "PERCENT":
      fee = percentOf(baseMinor, rule.value);
      break;
    case "PERCENT_MIN":
      fee = Math.max(rule.minMinor ?? 0, percentOf(baseMinor, rule.value));
      break;
  }
  if (rule.maxMinor !== null) fee = Math.min(fee, rule.maxMinor);
  return Math.max(0, fee);
}

export type QuoteInput = {
  service: Exclude<Service, "ALL">;
  zoneId: string | null;
  currency: Currency;
  /** Estimated cost of the goods (customer budget for Shop Anywhere, cart subtotal for Shop Online). 0 for Deliver for Me. */
  goodsMinor: number;
  priority: boolean;
};

export type QuoteLine = { type: FeeType; label: string; amountMinor: number };

export type Quote = {
  currency: Currency;
  goodsMinor: number;
  bufferMinor: number;
  fees: QuoteLine[];
  feesTotalMinor: number;
  /** What the customer pays up front: goods + buffer + fees. */
  totalMinor: number;
  minimumOrderMinor: number;
  belowMinimum: boolean;
};

/** Build the customer-facing estimate with groceries, buffer and each fee on its own line. */
export function quote(rules: readonly FeeRule[], input: QuoteInput): Quote {
  const { service, zoneId, currency, goodsMinor, priority } = input;
  const r = (t: FeeType) => pickRule(rules, t, service, zoneId, currency);
  const lines: QuoteLine[] = [];
  const push = (type: FeeType, base: number) => {
    const amountMinor = applyRule(r(type), base);
    if (amountMinor > 0) lines.push({ type, label: FEE_TYPE_LABELS[type], amountMinor });
  };

  push("SERVICE", goodsMinor);
  if (service === "ANYWHERE") push("SHOPPING", goodsMinor);
  push("DELIVERY", goodsMinor);
  if (priority) push("PRIORITY", goodsMinor);

  const bufferMinor = service === "ANYWHERE" ? applyRule(r("BUFFER"), goodsMinor) : 0;
  const minimumOrderMinor = applyRule(r("MIN_ORDER"), goodsMinor);
  const feesTotalMinor = lines.reduce((s, l) => s + l.amountMinor, 0);
  return {
    currency,
    goodsMinor,
    bufferMinor,
    fees: lines,
    feesTotalMinor,
    totalMinor: goodsMinor + bufferMinor + feesTotalMinor,
    minimumOrderMinor,
    belowMinimum: service !== "DELIVER" && goodsMinor < minimumOrderMinor,
  };
}
