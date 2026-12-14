import { describe, expect, it } from "vitest";
import { applyRule, pickRule, quote, type FeeRule } from "./fees";
import { formatMoney, parseMajor, percentOf, usdToZwg } from "./money";
import { normaliseZwPhone } from "./schemas";

const rule = (p: Partial<FeeRule>): FeeRule => ({
  id: Math.random().toString(36),
  feeType: "SERVICE",
  service: "ALL",
  zoneId: null,
  calc: "FLAT",
  value: 0,
  minMinor: null,
  maxMinor: null,
  currency: "USD",
  active: true,
  ...p,
});

const RULES: FeeRule[] = [
  rule({ feeType: "SERVICE", calc: "PERCENT_MIN", value: 800, minMinor: 100 }),
  rule({ feeType: "SHOPPING", service: "ANYWHERE", calc: "PERCENT_MIN", value: 1000, minMinor: 300 }),
  rule({ feeType: "DELIVERY", calc: "FLAT", value: 500 }),
  rule({ feeType: "DELIVERY", zoneId: "zone-a", calc: "FLAT", value: 300 }),
  rule({ feeType: "DELIVERY", service: "DELIVER", zoneId: "zone-a", calc: "FLAT", value: 400 }),
  rule({ feeType: "PRIORITY", calc: "FLAT", value: 300 }),
  rule({ feeType: "BUFFER", service: "ANYWHERE", calc: "PERCENT", value: 1500 }),
  rule({ feeType: "MIN_ORDER", calc: "FLAT", value: 1000 }),
  rule({ feeType: "SERVICE", calc: "FLAT", value: 9999, active: false }),
];

describe("money", () => {
  it("rounds percentages half away from zero", () => {
    expect(percentOf(1250, 800)).toBe(100);
    expect(percentOf(1, 5000)).toBe(1);
    expect(percentOf(-1, 5000)).toBe(-1);
  });
  it("parses and formats decimals exactly", () => {
    expect(parseMajor("12.5")).toBe(1250);
    expect(parseMajor("0.07")).toBe(7);
    expect(parseMajor("12.345")).toBeNull();
    expect(parseMajor("abc")).toBeNull();
    expect(formatMoney(4064, "USD")).toBe("$40.64");
    expect(formatMoney(-5, "ZWG")).toBe("-ZWG 0.05");
  });
  it("converts USD to ZWG without float drift", () => {
    expect(usdToZwg(100, "26.75")).toBe(2675);
    expect(usdToZwg(3333, "26.7512")).toBe(89162); // 89161.75 rounds up
  });
});

describe("fee rules", () => {
  it("prefers the most specific rule", () => {
    expect(pickRule(RULES, "DELIVERY", "ANYWHERE", "zone-a", "USD")?.value).toBe(300);
    expect(pickRule(RULES, "DELIVERY", "DELIVER", "zone-a", "USD")?.value).toBe(400);
    expect(pickRule(RULES, "DELIVERY", "ANYWHERE", "zone-z", "USD")?.value).toBe(500);
    expect(pickRule(RULES, "DELIVERY", "ANYWHERE", null, "ZWG")).toBeUndefined();
  });
  it("ignores inactive rules", () => {
    expect(pickRule(RULES, "SERVICE", "ONLINE", null, "USD")?.calc).toBe("PERCENT_MIN");
  });
  it("applies minimums and caps", () => {
    expect(applyRule(rule({ calc: "PERCENT_MIN", value: 800, minMinor: 100 }), 500)).toBe(100);
    expect(applyRule(rule({ calc: "PERCENT", value: 800, maxMinor: 50 }), 5000)).toBe(50);
  });
});

describe("quote", () => {
  it("builds a Shop Anywhere estimate with buffer and separate fee lines", () => {
    const q = quote(RULES, { service: "ANYWHERE", zoneId: "zone-a", currency: "USD", goodsMinor: 4000, priority: false });
    expect(q.bufferMinor).toBe(600);
    expect(q.fees.map((f) => [f.type, f.amountMinor])).toEqual([
      ["SERVICE", 320],
      ["SHOPPING", 400],
      ["DELIVERY", 300],
    ]);
    expect(q.totalMinor).toBe(4000 + 600 + 320 + 400 + 300);
    expect(q.belowMinimum).toBe(false);
  });
  it("adds priority and has no buffer for Deliver for Me", () => {
    const q = quote(RULES, { service: "DELIVER", zoneId: "zone-a", currency: "USD", goodsMinor: 0, priority: true });
    expect(q.bufferMinor).toBe(0);
    expect(q.fees.find((f) => f.type === "DELIVERY")?.amountMinor).toBe(400);
    expect(q.fees.find((f) => f.type === "PRIORITY")?.amountMinor).toBe(300);
    expect(q.belowMinimum).toBe(false);
  });
  it("flags orders below the minimum", () => {
    expect(quote(RULES, { service: "ONLINE", zoneId: null, currency: "USD", goodsMinor: 900, priority: false }).belowMinimum).toBe(true);
  });
});

describe("phones", () => {
  it("normalises Zimbabwean mobile formats", () => {
    expect(normaliseZwPhone("077 123 4567")).toBe("+263771234567");
    expect(normaliseZwPhone("+263 77 123 4567")).toBe("+263771234567");
    expect(normaliseZwPhone("263771234567")).toBe("+263771234567");
    expect(normaliseZwPhone("0242123456")).toBeNull();
  });
});
