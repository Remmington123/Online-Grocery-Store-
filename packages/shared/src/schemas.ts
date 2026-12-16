import { z } from "zod";
import { CURRENCIES } from "./money";
import { FEE_CALCS, FEE_TYPES, SERVICES } from "./fees";
import { ROLES } from "./roles";

/** Normalise Zimbabwean mobile numbers to E.164 (+2637XXXXXXXX). Returns null when invalid. */
export function normaliseZwPhone(raw: string): string | null {
  const d = raw.replace(/[^\d+]/g, "");
  const m = d.match(/^(?:\+?263|0)?(7\d{8})$/);
  return m ? `+263${m[1]}` : null;
}

export const phoneSchema = z
  .string()
  .transform((v, ctx) => {
    const p = normaliseZwPhone(v);
    if (!p) {
      ctx.addIssue({ code: "custom", message: "Enter a valid Zimbabwean mobile number, e.g. 077 123 4567" });
      return z.NEVER;
    }
    return p;
  });

export const passwordSchema = z.string().min(8, "Password must be at least 8 characters").max(200);

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(120),
  phone: phoneSchema,
  email: z.string().trim().email("Enter a valid email").max(200).optional().or(z.literal("").transform(() => undefined)),
  password: passwordSchema,
});
export type RegisterInput = z.input<typeof registerSchema>;

export const loginSchema = z.object({
  phone: phoneSchema,
  password: z.string().min(1, "Enter your password"),
});
export type LoginInput = z.input<typeof loginSchema>;

export const grantRoleSchema = z.object({
  role: z.enum(ROLES),
});

export const feeRuleSchema = z
  .object({
    feeType: z.enum(FEE_TYPES),
    service: z.enum(SERVICES),
    zoneId: z.string().uuid().nullable(),
    calc: z.enum(FEE_CALCS),
    value: z.number().int().min(0).max(100_000_00),
    minMinor: z.number().int().min(0).nullable(),
    maxMinor: z.number().int().min(0).nullable(),
    currency: z.enum(CURRENCIES),
    active: z.boolean(),
  })
  .refine((r) => r.calc !== "PERCENT_MIN" || r.minMinor !== null, {
    message: "A 'percent with minimum' rule needs a minimum amount",
    path: ["minMinor"],
  })
  .refine((r) => r.calc === "FLAT" || r.value <= 10_000, {
    message: "Percentages are in basis points and cannot exceed 10000 (100%)",
    path: ["value"],
  });
export type FeeRuleInput = z.infer<typeof feeRuleSchema>;

export const zoneSchema = z.object({
  name: z.string().trim().min(2).max(80),
  city: z.string().trim().min(2).max(80),
  suburbs: z.array(z.string().trim().min(2).max(80)).max(200),
  active: z.boolean(),
});
export type ZoneInput = z.infer<typeof zoneSchema>;

/** A city Groceryy can serve. New cities start switched off until zones, fees and staff are ready. */
export const citySchema = z.object({
  name: z.string().trim().min(2).max(80).regex(/^[\p{L} .'-]+$/u, "Use letters only, e.g. Bulawayo"),
  active: z.boolean().default(false),
  sortOrder: z.number().int().min(0).max(1000).default(100),
});
export type CityInput = z.input<typeof citySchema>;

export const fxRateSchema = z.object({
  rate: z.string().regex(/^\d+(\.\d{1,6})?$/, "Use a number like 26.75"),
});

export const addressSchema = z.object({
  label: z.string().trim().min(1).max(40),
  recipientName: z.string().trim().min(2).max(120),
  recipientPhone: phoneSchema,
  line1: z.string().trim().min(3).max(200),
  suburb: z.string().trim().min(2).max(80),
  city: z.string().trim().min(2).max(80).default("Harare"),
  landmark: z.string().trim().max(200).optional(),
  instructions: z.string().trim().max(300).optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
});
export type AddressInput = z.input<typeof addressSchema>;
