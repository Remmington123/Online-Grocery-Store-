import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Req } from "@nestjs/common";
import { grantRoleSchema, ROLES, type Role } from "@groceryy/shared";
import { z } from "zod";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { Roles } from "../auth/decorators";
import { clientIp, CurrentUser, type AppRequest, type AuthUser } from "../common/request";
import { parse } from "../common/zod";

const statusSchema = z.object({ status: z.enum(["ACTIVE", "SUSPENDED"]) });
const staffSchema = z.object({
  canShop: z.boolean().optional(),
  canDrive: z.boolean().optional(),
  vehicleType: z.enum(["NONE", "MOTORBIKE", "CAR", "VAN", "LORRY"]).optional(),
  vehicleReg: z.string().trim().max(20).nullable().optional(),
  nationalIdVerified: z.boolean().optional(),
  maxFloatMinor: z.number().int().min(0).max(5_000_00).optional(),
  homeZoneId: z.string().uuid().nullable().optional(),
});

const userSelect = {
  id: true,
  name: true,
  phone: true,
  email: true,
  status: true,
  createdAt: true,
  roles: { where: { active: true }, select: { role: { select: { code: true } }, grantedAt: true } },
  staffProfile: true,
} as const;

/** User & role management. Admins only; every change is audit-logged. */
@Controller("admin/users")
@Roles("admin")
export class UsersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  async list(@Query("q") q?: string, @Query("role") role?: string) {
    const where = {
      ...(q
        ? { OR: [{ name: { contains: q, mode: "insensitive" as const } }, { phone: { contains: q.replace(/\s/g, "") } }, { email: { contains: q, mode: "insensitive" as const } }] }
        : {}),
      ...(role && (ROLES as readonly string[]).includes(role)
        ? { roles: { some: { active: true, role: { code: role as Role } } } }
        : {}),
    };
    const users = await this.prisma.user.findMany({ where, select: userSelect, orderBy: { createdAt: "desc" }, take: 200 });
    return users.map(shape);
  }

  @Get(":id")
  async get(@Param("id", ParseUUIDPipe) id: string) {
    const u = await this.prisma.user.findUnique({ where: { id }, select: userSelect });
    if (!u) throw new NotFoundException();
    return shape(u);
  }

  @Post(":id/roles")
  async grant(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser, @Req() req: AppRequest) {
    const { role } = parse(grantRoleSchema, body);
    const roleRow = await this.prisma.role.findUniqueOrThrow({ where: { code: role } });
    await this.prisma.$transaction(async (tx) => {
      await tx.userRole.upsert({
        where: { userId_roleId: { userId: id, roleId: roleRow.id } },
        create: { userId: id, roleId: roleRow.id, grantedBy: me.id },
        update: { active: true, grantedBy: me.id, grantedAt: new Date() },
      });
      if (role === "shopper" || role === "driver") {
        await tx.staffProfile.upsert({
          where: { userId: id },
          create: { userId: id, canShop: role === "shopper", canDrive: role === "driver" },
          update: role === "shopper" ? { canShop: true } : { canDrive: true },
        });
      }
      await this.audit.log({ actorId: me.id, action: "role.grant", entityType: "user", entityId: id, after: { role }, ip: clientIp(req) }, tx);
    });
    return this.get(id);
  }

  @Delete(":id/roles/:role")
  async revoke(@Param("id", ParseUUIDPipe) id: string, @Param("role") role: string, @CurrentUser() me: AuthUser, @Req() req: AppRequest) {
    if (!(ROLES as readonly string[]).includes(role)) throw new BadRequestException("Unknown role");
    if (id === me.id && role === "admin") throw new BadRequestException("You can't remove your own admin role.");
    const roleRow = await this.prisma.role.findUniqueOrThrow({ where: { code: role as Role } });
    await this.prisma.$transaction(async (tx) => {
      await tx.userRole.updateMany({ where: { userId: id, roleId: roleRow.id }, data: { active: false } });
      if (role === "shopper") await tx.staffProfile.updateMany({ where: { userId: id }, data: { canShop: false } });
      if (role === "driver") await tx.staffProfile.updateMany({ where: { userId: id }, data: { canDrive: false } });
      await this.audit.log({ actorId: me.id, action: "role.revoke", entityType: "user", entityId: id, before: { role }, ip: clientIp(req) }, tx);
    });
    return this.get(id);
  }

  @Patch(":id/status")
  async setStatus(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser, @Req() req: AppRequest) {
    const { status } = parse(statusSchema, body);
    if (id === me.id) throw new BadRequestException("You can't suspend yourself.");
    const before = await this.prisma.user.findUnique({ where: { id }, select: { status: true } });
    if (!before) throw new NotFoundException();
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { status } });
      if (status === "SUSPENDED") await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.log({ actorId: me.id, action: "user.status", entityType: "user", entityId: id, before, after: { status }, ip: clientIp(req) }, tx);
    });
    return this.get(id);
  }

  @Patch(":id/staff")
  async updateStaff(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser, @Req() req: AppRequest) {
    const data = parse(staffSchema, body);
    const before = await this.prisma.staffProfile.findUnique({ where: { userId: id } });
    const after = await this.prisma.staffProfile.upsert({ where: { userId: id }, create: { userId: id, ...data }, update: data });
    await this.audit.log({ actorId: me.id, action: "staff.update", entityType: "user", entityId: id, before, after, ip: clientIp(req) });
    return this.get(id);
  }
}

function shape(u: { roles: { role: { code: string } }[] } & Record<string, unknown>) {
  const { roles, ...rest } = u;
  return { ...rest, roles: roles.map((r) => r.role.code) };
}
