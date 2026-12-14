import { createParamDecorator, ExecutionContext } from "@nestjs/common";
import type { Request } from "express";
import type { Role } from "@groceryy/shared";

export type AuthUser = { id: string; name: string; phone: string; email: string | null; roles: Role[] };

export type AppRequest = Request & { user?: AuthUser; sessionId?: string };

/** Inject the logged-in user (guaranteed by the session guard on non-public routes). */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest<AppRequest>();
  return req.user as AuthUser;
});

export function clientIp(req: Request): string | undefined {
  const fwd = req.headers["x-forwarded-for"];
  const first = Array.isArray(fwd) ? fwd[0] : fwd?.split(",")[0];
  return first?.trim() || req.socket.remoteAddress || undefined;
}
