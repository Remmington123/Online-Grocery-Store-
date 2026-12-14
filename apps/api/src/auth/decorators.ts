import { SetMetadata } from "@nestjs/common";
import type { Role } from "@groceryy/shared";

export const IS_PUBLIC = "isPublic";
export const ROLES_KEY = "roles";

/** Route works without login (a logged-in user is still attached if present). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Route requires at least one of these roles. Without @Roles, any logged-in user may call it. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
