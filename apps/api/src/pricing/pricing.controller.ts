import { Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Put, Req } from "@nestjs/common";
import { CURRENCIES, feeRuleSchema, fxRateSchema, zoneSchema } from "@groceryy/shared";
import { z } from "zod";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { Public, Roles } from "../auth/decorators";
import { clientIp, CurrentUser, type AppRequest, type AuthUser } from "../common/request";
import { parse } from "../common/zod";
import { PricingService } from "./pricing.service";

const quoteSchema = z.object({
  service: z.enum(["ONLINE", "ANYWHERE", "DELIVER"]),
  suburb: z.string().trim().min(1).optional(),
  zoneId: z.string().uuid().nullable().optional(),
  currency: z.enum(CURRENCIES).default("USD"),
  goodsMinor: z.number().int().min(0).max(100_000_00),
  priority: z.boolean().default(false),
});

/** Public read endpoints used by customer checkout screens. */
@Controller("pricing")
export class PricingPublicController {
  constructor(
    private readonly pricing: PricingService,
    private readonly prisma: PrismaService,
  ) {}

  @Public()
  @Get("zones")
  zones() {
    return this.prisma.zone.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, city: true, suburbs: true } });
  }

  @Public()
  @Get("fx")
  async fx() {
    const r = await this.pricing.currentFxRate();
    return r ? { base: r.base, quote: r.quote, rate: r.rate.toString(), effectiveFrom: r.effectiveFrom } : null;
  }

  /** Customer-facing estimate: goods, buffer and each fee on its own line. */
  @Public()
  @Post("quote")
  @HttpCode(200)
  async quote(@Body() body: unknown) {
    const input = parse(quoteSchema, body);
    let zoneId = input.zoneId ?? null;
    let zone = null;
    if (!zoneId && input.suburb) {
      zone = await this.pricing.zoneForSuburb(input.suburb);
      zoneId = zone?.id ?? null;
    }
    const q = await this.pricing.quote({ ...input, zoneId });
    return { ...q, zoneId, zoneName: zone?.name ?? null, delivers: input.suburb ? zoneId !== null : true };
  }
}

/** Admin configuration: zones, fee rules and the exchange rate. Every change is audit-logged. */
@Controller("admin/pricing")
@Roles("admin")
export class PricingAdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ---- zones
  @Get("zones")
  zones() {
    return this.prisma.zone.findMany({ orderBy: [{ city: "asc" }, { name: "asc" }] });
  }

  @Post("zones")
  async createZone(@Body() body: unknown, @CurrentUser() me: AuthUser, @Req() req: AppRequest) {
    const data = parse(zoneSchema, body);
    const zone = await this.prisma.zone.create({ data });
    await this.audit.log({ actorId: me.id, action: "zone.create", entityType: "zone", entityId: zone.id, after: zone, ip: clientIp(req) });
    return zone;
  }

  @Put("zones/:id")
  async updateZone(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser, @Req() req: AppRequest) {
    const data = parse(zoneSchema, body);
    const before = await this.prisma.zone.findUnique({ where: { id } });
    if (!before) throw new NotFoundException();
    const zone = await this.prisma.zone.update({ where: { id }, data });
    await this.audit.log({ actorId: me.id, action: "zone.update", entityType: "zone", entityId: id, before, after: zone, ip: clientIp(req) });
    return zone;
  }

  // ---- fee rules
  @Get("fee-rules")
  feeRules() {
    return this.prisma.feeRule.findMany({
      orderBy: [{ feeType: "asc" }, { service: "asc" }, { createdAt: "asc" }],
      include: { zone: { select: { name: true } }, setBy: { select: { name: true } } },
    });
  }

  @Post("fee-rules")
  async createRule(@Body() body: unknown, @CurrentUser() me: AuthUser, @Req() req: AppRequest) {
    const data = parse(feeRuleSchema, body);
    const rule = await this.prisma.feeRule.create({ data: { ...data, setById: me.id } });
    await this.audit.log({ actorId: me.id, action: "fee.create", entityType: "fee_rule", entityId: rule.id, after: rule, ip: clientIp(req) });
    return rule;
  }

  @Put("fee-rules/:id")
  async updateRule(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser, @Req() req: AppRequest) {
    const data = parse(feeRuleSchema, body);
    const before = await this.prisma.feeRule.findUnique({ where: { id } });
    if (!before) throw new NotFoundException();
    const rule = await this.prisma.feeRule.update({ where: { id }, data: { ...data, setById: me.id } });
    await this.audit.log({ actorId: me.id, action: "fee.update", entityType: "fee_rule", entityId: id, before, after: rule, ip: clientIp(req) });
    return rule;
  }

  @Delete("fee-rules/:id")
  async deleteRule(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() me: AuthUser, @Req() req: AppRequest) {
    const before = await this.prisma.feeRule.findUnique({ where: { id } });
    if (!before) throw new NotFoundException();
    await this.prisma.feeRule.delete({ where: { id } });
    await this.audit.log({ actorId: me.id, action: "fee.delete", entityType: "fee_rule", entityId: id, before, ip: clientIp(req) });
    return { ok: true };
  }

  // ---- exchange rate (append-only history)
  @Get("fx")
  fxHistory() {
    return this.prisma.fxRate.findMany({ orderBy: { effectiveFrom: "desc" }, take: 30, include: { setBy: { select: { name: true } } } });
  }

  @Post("fx")
  async setFx(@Body() body: unknown, @CurrentUser() me: AuthUser, @Req() req: AppRequest) {
    const { rate } = parse(fxRateSchema, body);
    const row = await this.prisma.fxRate.create({ data: { rate, setById: me.id } });
    await this.audit.log({ actorId: me.id, action: "fx.set", entityType: "fx_rate", entityId: row.id, after: { rate }, ip: clientIp(req) });
    return { ...row, rate: row.rate.toString() };
  }
}
