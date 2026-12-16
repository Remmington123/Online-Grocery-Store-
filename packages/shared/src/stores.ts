import { z } from "zod";

export const STORE_STATUSES = ["PENDING", "ACTIVE", "SUSPENDED"] as const;
export type StoreStatus = (typeof STORE_STATUSES)[number];

/** Aisles customers browse by. Stores pick one per product. */
export const PRODUCT_CATEGORIES = [
  "Fruit & veg",
  "Meat & fish",
  "Dairy & eggs",
  "Bakery",
  "Pantry",
  "Drinks",
  "Frozen",
  "Household",
  "Personal care",
  "Baby",
  "Other",
] as const;

const text = (max: number) => z.string().trim().min(1).max(max);
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || undefined);

export const storeSchema = z.object({
  name: text(120),
  description: optText(400),
  address: text(200),
  suburb: text(80),
  city: text(80).default("Harare"),
  phone: optText(30),
  hours: optText(120),
  /** Leave empty to use the Store commission fee rule. */
  commissionBp: z.number().int().min(0).max(5000, "Commission above 50% isn't allowed").optional(),
  status: z.enum(STORE_STATUSES).default("PENDING"),
});

export const productSchema = z.object({
  name: text(120),
  brand: optText(60),
  size: optText(40),
  category: z.enum(PRODUCT_CATEGORIES),
  description: optText(400),
  priceMinor: z.number().int().min(1, "Enter a price").max(10_000_00),
  stockQty: z.number().int().min(0).max(1_000_000).nullable().default(null),
  active: z.boolean().default(true),
});

export const STORE_REQUEST_STATUSES = ["SUBMITTED", "UNDER_REVIEW", "VERIFIED", "INVITED", "REGISTERED", "REJECTED"] as const;
export type StoreRequestStatus = (typeof STORE_REQUEST_STATUSES)[number];
export const STORE_REQUEST_LABELS: Record<StoreRequestStatus, string> = {
  SUBMITTED: "Received",
  UNDER_REVIEW: "We're looking into it",
  VERIFIED: "Store checked",
  INVITED: "Store invited to join",
  REGISTERED: "Now on Groceryy",
  REJECTED: "Not possible right now",
};

export const storeRequestSchema = z.object({
  name: text(120),
  area: text(200),
  contact: optText(120),
  note: optText(400),
});

export const storeRequestUpdateSchema = z.object({
  status: z.enum(STORE_REQUEST_STATUSES),
  adminNote: optText(300),
  storeId: z.string().uuid().optional(),
});

/** Same store? Compare names loosely (case, punctuation, "the", "supermarket"). */
export function normaliseStoreName(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\b(the|supermarket|store|shop|ltd|pvt)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Split goods between the store and the platform. Commission is rounded to the nearest cent. */
export function splitCommission(goodsMinor: number, commissionBp: number) {
  const commissionMinor = Math.round((goodsMinor * commissionBp) / 10_000);
  return { commissionMinor, storeMinor: goodsMinor - commissionMinor };
}

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
