import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import { PrismaService } from "./prisma/prisma.service";
import { Public } from "./auth/decorators";

@Controller("health")
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  async health() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { ok: true, db: "up", time: new Date().toISOString() };
    } catch {
      throw new ServiceUnavailableException({ ok: false, db: "down" });
    }
  }
}
