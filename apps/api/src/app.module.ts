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
import { PhotoStorage, PhotosController } from "./photos/photos";
import { NotificationsService } from "./notifications/notifications.service";
import { NotificationsController, OutboxController } from "./notifications/notifications.controller";
import { SupportService } from "./support/support.service";
import { ApprovalsController, CustomerSupportController, DeskController } from "./support/support.controller";
import { StoresService } from "./stores/stores.service";
import { AdminStoresController, MerchantController, PublicStoresController, StoreRequestsController } from "./stores/stores.controller";
import { ReportsController } from "./reports/reports.controller";
import { LedgerService } from "./ledger/ledger.service";
import { OrdersService } from "./orders/orders.service";
import { AdminOrdersController, CustomerOrdersController, WalletController, WorkController } from "./orders/orders.controller";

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
    CustomerOrdersController,
    WalletController,
    WorkController,
    AdminOrdersController,
    PhotosController,
    NotificationsController,
    OutboxController,
    CustomerSupportController,
    DeskController,
    ApprovalsController,
    PublicStoresController,
    StoreRequestsController,
    MerchantController,
    AdminStoresController,
    ReportsController,
  ],
  providers: [PricingService, LedgerService, OrdersService, PhotoStorage, NotificationsService, SupportService, StoresService],
})
export class AppModule {}
