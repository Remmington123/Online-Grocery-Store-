import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { hasAnyRole, type Role } from "@groceryy/shared";
import type { AppRequest } from "../common/request";
import { AuthService, SESSION_COOKIE } from "./auth.service";
import { IS_PUBLIC, ROLES_KEY } from "./decorators";

/**
 * Global guard. Every route requires a valid session unless marked @Public(),
 * and @Roles(...) restricts it further. Deny by default.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    const token: string | undefined = req.cookies?.[SESSION_COOKIE];
    if (token) {
      const found = await this.auth.userForToken(token);
      if (found) {
        req.user = found.user;
        req.sessionId = found.sessionId;
      }
    }

    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;
    if (!req.user) throw new UnauthorizedException("Please log in.");

    const required = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, targets);
    if (required?.length && !hasAnyRole(req.user.roles, required)) {
      throw new ForbiddenException("You don't have access to this.");
    }
    return true;
  }
}
