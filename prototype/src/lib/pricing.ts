/**
 * Business rules: fees, delivery zones, time slots, order statuses.
 * Shared by client and server — keep it free of server-only imports.
 * This file is where your profit model lives; tune the numbers here.
 */

/** Service fee: a % of the basket, with a minimum. This is your main margin. */
export const SERVICE_FEE_RATE = 0.08;
export const SERVICE_FEE_MIN_CENTS = 100;

/** Minimum basket so a trip is worth the driver's time. */
export const MIN_ORDER_CENTS = 1000;

/** Delivery zones (flat fee per zone). Split this with the transport partner. */
export const ZONES: { name: string; feeCents: number; suburbs: string[] }[] = [
  {
    name: "Zone A",
    feeCents: 300,
    suburbs: ["Avondale", "Belgravia", "Milton Park", "Eastlea", "Alexandra Park", "CBD"],
  },
  {
    name: "Zone B",
    feeCents: 500,
    suburbs: ["Borrowdale", "Mount Pleasant", "Highlands", "Marlborough", "Mabelreign", "Greendale", "Belvedere", "Hatfield", "Msasa", "Chisipite"],
  },
  {
    name: "Zone C",
    feeCents: 700,
    suburbs: ["Glen Lorne", "Greystone Park", "Mandara", "Waterfalls", "Borrowdale Brooke", "Ruwa", "Westgate"],
  },
];

export const SUBURBS = ZONES.flatMap((z) => z.suburbs).sort();

export function deliveryFeeFor(suburb: string): number | null {
  const zone = ZONES.find((z) => z.suburbs.includes(suburb));
  return zone ? zone.feeCents : null;
}

export function serviceFeeFor(subtotalCents: number): number {
  if (subtotalCents <= 0) return 0;
  return Math.max(SERVICE_FEE_MIN_CENTS, Math.round(subtotalCents * SERVICE_FEE_RATE));
}

export const DELIVERY_SLOTS = ["09:00 – 12:00", "12:00 – 15:00", "15:00 – 18:00"];

export const PAYMENT_METHODS = [
  { id: "ecocash", label: "EcoCash", hint: "We'll send a payment prompt to your phone" },
  { id: "innbucks", label: "InnBucks", hint: "Pay with an InnBucks code" },
  { id: "card_on_delivery", label: "Card on delivery", hint: "Driver brings a card machine" },
  { id: "cash_on_delivery", label: "Cash on delivery (USD)", hint: "Please have exact change" },
] as const;

export const SUBSTITUTION_OPTIONS = [
  { id: "call", label: "Call me first", hint: "The shopper phones you before swapping anything" },
  { id: "best_match", label: "Use the best match", hint: "Same item, similar brand or size" },
  { id: "skip", label: "Don't substitute", hint: "Leave it out and don't charge me" },
] as const;

export const ORDER_STATUSES = [
  { id: "placed", label: "Order placed", detail: "We've received your order." },
  { id: "confirmed", label: "Confirmed", detail: "A shopper has been assigned." },
  { id: "shopping", label: "Shopping", detail: "Your shopper is picking your items in store." },
  { id: "on_the_way", label: "On the way", detail: "Your groceries are out for delivery." },
  { id: "delivered", label: "Delivered", detail: "Enjoy! Thanks for shopping with us." },
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number]["id"] | "cancelled";

export function statusLabel(status: string): string {
  if (status === "cancelled") return "Cancelled";
  return ORDER_STATUSES.find((s) => s.id === status)?.label ?? status;
}

export function money(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

/** Next N delivery dates as YYYY-MM-DD (today is excluded after 15:00). */
export function upcomingDeliveryDates(days = 5, now = new Date()): string[] {
  const out: string[] = [];
  const start = new Date(now);
  if (now.getHours() >= 15) start.setDate(start.getDate() + 1);
  for (let i = 0; i < days; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    out.push(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
    );
  }
  return out;
}

export function formatDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}
