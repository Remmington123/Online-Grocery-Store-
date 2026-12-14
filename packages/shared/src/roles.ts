/** Platform roles. A user can hold several (e.g. shopper + driver when an admin allows it). */
export const ROLES = ["customer", "merchant", "shopper", "driver", "support", "admin"] as const;
export type Role = (typeof ROLES)[number];

/** Roles a person can never give themselves; only an admin grants them after vetting. */
export const STAFF_ROLES: Role[] = ["merchant", "shopper", "driver", "support", "admin"];

export const ROLE_LABELS: Record<Role, string> = {
  customer: "Customer",
  merchant: "Merchant",
  shopper: "Personal shopper",
  driver: "Delivery partner",
  support: "Customer support",
  admin: "Administrator",
};

/** Where each role lands after login, in priority order (first match wins). */
export const ROLE_HOME: { role: Role; path: string }[] = [
  { role: "admin", path: "/admin" },
  { role: "support", path: "/support" },
  { role: "merchant", path: "/merchant" },
  { role: "shopper", path: "/work" },
  { role: "driver", path: "/work" },
  { role: "customer", path: "/account" },
];

export function homeFor(roles: readonly Role[]): string {
  return ROLE_HOME.find((r) => roles.includes(r.role))?.path ?? "/account";
}

export function hasAnyRole(roles: readonly Role[], required: readonly Role[]): boolean {
  return required.some((r) => roles.includes(r));
}
