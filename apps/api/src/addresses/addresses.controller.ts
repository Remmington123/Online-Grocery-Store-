import { Body, Controller, Delete, Get, NotFoundException, Param, ParseUUIDPipe, Post, Put } from "@nestjs/common";
import { addressSchema } from "@groceryy/shared";
import { PrismaService } from "../prisma/prisma.service";
import { PricingService } from "../pricing/pricing.service";
import { CurrentUser, type AuthUser } from "../common/request";
import { parse } from "../common/zod";

/** A customer's saved delivery addresses. Always scoped to the logged-in user. */
@Controller("me/addresses")
export class AddressesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
  ) {}

  @Get()
  list(@CurrentUser() me: AuthUser) {
    return this.prisma.address.findMany({
      where: { userId: me.id },
      orderBy: { createdAt: "asc" },
      include: { zone: { select: { id: true, name: true, city: true } } },
    });
  }

  @Post()
  async create(@Body() body: unknown, @CurrentUser() me: AuthUser) {
    const data = await this.normalise(parse(addressSchema, body));
    const zone = await this.pricing.zoneForSuburb(data.suburb, data.city);
    const address = await this.prisma.address.create({ data: { ...data, userId: me.id, zoneId: zone?.id ?? null } });
    const count = await this.prisma.address.count({ where: { userId: me.id } });
    if (count === 1) {
      await this.prisma.customerProfile.upsert({
        where: { userId: me.id },
        create: { userId: me.id, defaultAddressId: address.id },
        update: { defaultAddressId: address.id },
      });
    }
    return address;
  }

  @Put(":id")
  async update(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser) {
    await this.own(id, me.id);
    const data = await this.normalise(parse(addressSchema, body));
    const zone = await this.pricing.zoneForSuburb(data.suburb, data.city);
    return this.prisma.address.update({ where: { id }, data: { ...data, zoneId: zone?.id ?? null } });
  }

  @Delete(":id")
  async remove(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() me: AuthUser) {
    await this.own(id, me.id);
    await this.prisma.address.delete({ where: { id } });
    return { ok: true };
  }

  /** Known cities get their official spelling ("bulawayo" -> "Bulawayo"); others are kept as typed. */
  private async normalise<T extends { city: string }>(data: T): Promise<T> {
    return { ...data, city: (await this.pricing.cityName(data.city)) ?? data.city };
  }

  private async own(id: string, userId: string) {
    const a = await this.prisma.address.findFirst({ where: { id, userId }, select: { id: true } });
    if (!a) throw new NotFoundException(); // same response whether it doesn't exist or isn't yours
  }
}
