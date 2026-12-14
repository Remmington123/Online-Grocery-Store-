import { Controller, Get, Query } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { Roles } from "../auth/decorators";

@Controller("admin")
@Roles("admin")
export class AdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Headline numbers for the dashboard. Order and money metrics arrive with Phase 1. */
  @Get("overview")
  async overview() {
    const countRole = (code: "customer" | "merchant" | "shopper" | "driver" | "support" | "admin") =>
      this.prisma.userRole.count({ where: { active: true, role: { code }, user: { status: "ACTIVE" } } });
    const [customers, merchants, shoppers, drivers, support, admins, zones, feeRules, suspended] = await Promise.all([
      countRole("customer"),
      countRole("merchant"),
      countRole("shopper"),
      countRole("driver"),
      countRole("support"),
      countRole("admin"),
      this.prisma.zone.count({ where: { active: true } }),
      this.prisma.feeRule.count({ where: { active: true } }),
      this.prisma.user.count({ where: { status: "SUSPENDED" } }),
    ]);
    return { customers, merchants, shoppers, drivers, support, admins, zones, feeRules, suspended };
  }

  @Get("audit")
  auditLog(@Query("entityType") entityType?: string) {
    return this.audit.list({ entityType, take: 200 });
  }
}

/** Support can look people up (read-only) to help with issues. */
@Controller("support")
@Roles("support", "admin")
export class SupportController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("customers")
  find(@Query("q") q = "") {
    if (q.trim().length < 3) return [];
    return this.prisma.user.findMany({
      where: { OR: [{ name: { contains: q, mode: "insensitive" } }, { phone: { contains: q.replace(/\s/g, "") } }] },
      select: { id: true, name: true, phone: true, email: true, status: true, createdAt: true },
      take: 20,
    });
  }
}
