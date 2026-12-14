import { Module } from "@nestjs/common";
import { PrismaModule } from "./prisma/prisma.module";
import { AuditModule } from "./audit/audit.module";
import { AuthModule } from "./auth/auth.module";
import { UsersController } from "./users/users.controller";
import { PricingAdminController, PricingPublicController } from "./pricing/pricing.controller";
import { PricingService } from "./pricing/pricing.service";
import { AddressesController } from "./addresses/addresses.controller";
import { AdminController, SupportController } from "./admin/admin.controller";
import { HealthController } from "./health.controller";

@Module({
  imports: [PrismaModule, AuditModule, AuthModule],
  controllers: [
    HealthController,
    UsersController,
    PricingPublicController,
    PricingAdminController,
    AddressesController,
    AdminController,
    SupportController,
  ],
  providers: [PricingService],
})
export class AppModule {}
