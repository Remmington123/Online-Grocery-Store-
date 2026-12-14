/**
 * Money is always an integer number of minor units (cents) plus a currency.
 * Never use floating point for amounts.
 */
export const CURRENCIES = ["USD", "ZWG"] as const;
export type Currency = (typeof CURRENCIES)[number];

export type Money = { amountMinor: number; currency: Currency };

export function money(amountMinor: number, currency: Currency): Money {
  if (!Number.isSafeInteger(amountMinor)) throw new Error(`Amount must be an integer number of minor units, got ${amountMinor}`);
  return { amountMinor, currency };
}

export function addMoney(a: Money, b: Money): Money {
  if (a.currency !== b.currency) throw new Error(`Cannot add ${a.currency} and ${b.currency}`);
  return money(a.amountMinor + b.amountMinor, a.currency);
}

/** Percentages are stored in basis points: 800 = 8.00%. Rounds half away from zero. */
export function percentOf(amountMinor: number, basisPoints: number): number {
  const raw = (amountMinor * basisPoints) / 10_000;
  return Math.sign(raw) * Math.round(Math.abs(raw));
}

/** Parse a user-typed decimal like "12.5" into minor units (1250). Returns null when invalid. */
export function parseMajor(input: string): number | null {
  const s = input.trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ""] = s.replace("-", "").split(".");
  const minor = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return s.startsWith("-") ? -minor : minor;
}

export function formatMoney(amountMinor: number, currency: Currency): string {
  const sign = amountMinor < 0 ? "-" : "";
  const abs = Math.abs(amountMinor);
  const major = `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
  return currency === "USD" ? `${sign}$${major}` : `${sign}ZWG ${major}`;
}

/**
 * Convert USD minor units to ZWG minor units with an admin-set rate
 * (ZWG per 1 USD, as a decimal string to avoid float drift, e.g. "26.7500").
 */
export function usdToZwg(usdMinor: number, rate: string): number {
  if (!/^\d+(\.\d{1,6})?$/.test(rate)) throw new Error(`Invalid FX rate ${rate}`);
  const [w, f = ""] = rate.split(".");
  const scale = 1_000_000;
  const rateScaled = Number(w) * scale + Number(f.padEnd(6, "0"));
  return Math.round((usdMinor * rateScaled) / scale);
}
