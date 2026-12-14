import { ConflictException, Injectable, UnauthorizedException, HttpException, HttpStatus } from "@nestjs/common";
import { ROLES, type Role } from "@groceryy/shared";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { env } from "../env";
import type { AuthUser } from "../common/request";
import { DUMMY_HASH, hashPassword, newSessionToken, sha256, verifyPassword } from "./passwords";

export const SESSION_COOKIE = "gy_session";

const MAX_ATTEMPTS = 8;
const WINDOW_MS = 15 * 60 * 1000;

@Injectable()
export class AuthService {
  /** In-memory login throttle (per phone). Moves to Redis when we run more than one API instance. */
  private attempts = new Map<string, { count: number; first: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async register(input: { name: string; phone: string; email?: string; password: string }, meta: SessionMeta) {
    const exists = await this.prisma.user.findFirst({
      where: { OR: [{ phone: input.phone }, ...(input.email ? [{ email: input.email }] : [])] },
      select: { phone: true },
    });
    if (exists) {
      throw new ConflictException(
        exists.phone === input.phone ? "That number already has an account. Try logging in." : "That email is already in use.",
      );
    }
    const customerRole = await this.prisma.role.findUniqueOrThrow({ where: { code: "customer" } });
    const user = await this.prisma.user.create({
      data: {
        name: input.name,
        phone: input.phone,
        email: input.email ?? null,
        passwordHash: await hashPassword(input.password),
        roles: { create: { roleId: customerRole.id } },
        customerProfile: { create: {} },
      },
    });
    await this.audit.log({ actorId: user.id, action: "user.register", entityType: "user", entityId: user.id, ip: meta.ip });
    return this.createSession(user.id, meta);
  }

  async login(input: { phone: string; password: string }, meta: SessionMeta) {
    this.checkThrottle(input.phone);
    const user = await this.prisma.user.findUnique({ where: { phone: input.phone } });
    const ok = await verifyPassword(input.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) {
      this.recordFailure(input.phone);
      throw new UnauthorizedException("Wrong phone number or password.");
    }
    if (user.status !== "ACTIVE") throw new UnauthorizedException("This account is suspended. Contact support.");
    this.attempts.delete(input.phone);
    return this.createSession(user.id, meta);
  }

  async createSession(userId: string, meta: SessionMeta) {
    const token = newSessionToken();
    const expiresAt = new Date(Date.now() + env().SESSION_DAYS * 86_400_000);
    await this.prisma.session.create({
      data: { userId, tokenHash: sha256(token), expiresAt, ip: meta.ip, userAgent: meta.userAgent?.slice(0, 300) },
    });
    return { token, expiresAt };
  }

  async revoke(token: string) {
    await this.prisma.session.updateMany({
      where: { tokenHash: sha256(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Resolve a session cookie to a user with their active roles, or null. */
  async userForToken(token: string): Promise<{ user: AuthUser; sessionId: string } | null> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: sha256(token) },
      include: {
        user: {
          include: { roles: { where: { active: true }, include: { role: true } } },
        },
      },
    });
    if (!session || session.revokedAt || session.expiresAt < new Date() || session.user.status !== "ACTIVE") {
      return null;
    }
    const u = session.user;
    const roles = u.roles.map((r) => r.role.code as Role).filter((r) => (ROLES as readonly string[]).includes(r));
    return { user: { id: u.id, name: u.name, phone: u.phone, email: u.email, roles }, sessionId: session.id };
  }

  private checkThrottle(phone: string) {
    const a = this.attempts.get(phone);
    if (a && Date.now() - a.first < WINDOW_MS && a.count >= MAX_ATTEMPTS) {
      throw new HttpException("Too many attempts. Try again in 15 minutes.", HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private recordFailure(phone: string) {
    const a = this.attempts.get(phone);
    if (!a || Date.now() - a.first >= WINDOW_MS) this.attempts.set(phone, { count: 1, first: Date.now() });
    else a.count++;
  }
}

export type SessionMeta = { ip?: string; userAgent?: string };
