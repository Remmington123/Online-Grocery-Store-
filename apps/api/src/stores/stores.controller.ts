import { Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, Req } from "@nestjs/common";
import { z } from "zod";
import { ORDER_STATUSES, phoneSchema, productSchema, storeRequestSchema, storeRequestUpdateSchema, storeSchema, type OrderStatus } from "@groceryy/shared";
import { Public, Roles } from "../auth/decorators";
import { clientIp, CurrentUser, type AppRequest, type AuthUser } from "../common/request";
import { parse } from "../common/zod";
import { OrdersService } from "../orders/orders.service";
import { StoresService } from "./stores.service";

const reasonSchema = z.object({ reason: z.string().trim().min(1, "Give a short reason").max(200) });
const availableSchema = z.object({ available: z.boolean() });
const memberSchema = z.object({ phone: phoneSchema });
const payoutSchema = z.object({ amountMinor: z.number().int().min(1), ref: z.string().trim().min(1, "Enter the payment reference").max(80) });

/** Anyone can browse stores and products, signed in or not. */
@Controller("stores")
export class PublicStoresController {
  constructor(private readonly stores: StoresService) {}

  @Public()
  @Get()
  list(@Query("q") q?: string, @Query("city") city?: string) {
    return this.stores.listActive(q?.trim().slice(0, 60) || undefined, city?.trim().slice(0, 80) || undefined);
  }

  @Public()
  @Get(":slug")
  catalogue(@Param("slug") slug: string, @Query("q") q?: string, @Query("category") category?: string) {
    return this.stores.catalogue(slug, q?.trim().slice(0, 60) || undefined, category || undefined);
  }
}

@Controller("me/store-requests")
@Roles("customer")
export class StoreRequestsController {
  constructor(private readonly stores: StoresService) {}

  @Post()
  create(@Body() body: unknown, @CurrentUser() me: AuthUser) {
    return this.stores.requestStore(me, parse(storeRequestSchema, body));
  }

  @Get()
  mine(@CurrentUser() me: AuthUser) {
    return this.stores.myRequests(me);
  }
}

/** Merchant portal. Every route is scoped to a store the user belongs to. */
@Controller("merchant")
@Roles("merchant", "admin")
export class MerchantController {
  constructor(
    private readonly stores: StoresService,
    private readonly orders: OrdersService,
  ) {}

  @Get("stores")
  mine(@CurrentUser() me: AuthUser) {
    return this.stores.myStores(me);
  }

  @Get("stores/:storeId/products")
  async products(@Param("storeId", ParseUUIDPipe) storeId: string, @CurrentUser() me: AuthUser) {
    await this.stores.assertMember(me, storeId);
    return this.stores.products(storeId);
  }

  @Post("stores/:storeId/products")
  async createProduct(@Param("storeId", ParseUUIDPipe) storeId: string, @Body() body: unknown, @CurrentUser() me: AuthUser) {
    await this.stores.assertMember(me, storeId);
    return this.stores.createProduct(storeId, parse(productSchema, body));
  }

  @Put("stores/:storeId/products/:productId")
  async updateProduct(
    @Param("storeId", ParseUUIDPipe) storeId: string,
    @Param("productId", ParseUUIDPipe) productId: string,
    @Body() body: unknown,
    @CurrentUser() me: AuthUser,
  ) {
    await this.stores.assertMember(me, storeId);
    return this.stores.updateProduct(storeId, productId, parse(productSchema, body));
  }

  @Get("stores/:storeId/orders")
  async storeOrders(@Param("storeId", ParseUUIDPipe) storeId: string, @Query("status") status: string | undefined, @CurrentUser() me: AuthUser) {
    await this.stores.assertMember(me, storeId);
    const s = ORDER_STATUSES.includes(status as OrderStatus) ? (status as OrderStatus) : undefined;
    return (await this.orders.listForStore(storeId, s)).map(storeView);
  }

  @Get("stores/:storeId/orders/:orderId")
  async order(@Param("storeId", ParseUUIDPipe) storeId: string, @Param("orderId", ParseUUIDPipe) orderId: string, @CurrentUser() me: AuthUser) {
    await this.stores.assertMember(me, storeId);
    const o = await this.orders.load(orderId);
    if (o.storeId !== storeId || o.status === "AWAITING_PAYMENT") throw new NotFoundException("Order not found");
    return storeView(o);
  }

  @Post("stores/:storeId/orders/:orderId/accept")
  @HttpCode(200)
  async accept(@Param("storeId", ParseUUIDPipe) storeId: string, @Param("orderId", ParseUUIDPipe) orderId: string, @CurrentUser() me: AuthUser) {
    await this.stores.assertMember(me, storeId);
    return storeView(await this.orders.storeAccept(me, storeId, orderId));
  }

  @Post("stores/:storeId/orders/:orderId/reject")
  @HttpCode(200)
  async reject(@Param("storeId", ParseUUIDPipe) storeId: string, @Param("orderId", ParseUUIDPipe) orderId: string, @Body() body: unknown, @CurrentUser() me: AuthUser) {
    await this.stores.assertMember(me, storeId);
    return storeView(await this.orders.storeReject(me, storeId, orderId, parse(reasonSchema, body).reason));
  }

  @Post("stores/:storeId/orders/:orderId/items/:itemId")
  @HttpCode(200)
  async item(
    @Param("storeId", ParseUUIDPipe) storeId: string,
    @Param("orderId", ParseUUIDPipe) orderId: string,
    @Param("itemId", ParseUUIDPipe) itemId: string,
    @Body() body: unknown,
    @CurrentUser() me: AuthUser,
  ) {
    await this.stores.assertMember(me, storeId);
    return storeView(await this.orders.storeItem(me, storeId, orderId, itemId, parse(availableSchema, body).available));
  }

  @Post("stores/:storeId/orders/:orderId/ready")
  @HttpCode(200)
  async ready(@Param("storeId", ParseUUIDPipe) storeId: string, @Param("orderId", ParseUUIDPipe) orderId: string, @CurrentUser() me: AuthUser) {
    await this.stores.assertMember(me, storeId);
    return storeView(await this.orders.storeReady(me, storeId, orderId));
  }

  @Get("stores/:storeId/statement")
  async statement(@Param("storeId", ParseUUIDPipe) storeId: string, @CurrentUser() me: AuthUser) {
    await this.stores.assertMember(me, storeId);
    return this.stores.statement(storeId);
  }
}

/** What a store sees of an order: what to pack and who collects it. Not the customer's phone, address or fees. */
function storeView(o: {
  id: string; code: string; status: string; createdAt: Date; notes: string | null; goodsMinor: number; actualGoodsMinor: number | null; currency: string;
  items: { id: string; name: string; qty: number | null; quantity: string; estPriceMinor: number | null; status: string }[];
  driver?: { name: string; phone?: string | null } | null;
  customer?: { name: string };
}) {
  return {
    id: o.id, code: o.code, status: o.status, createdAt: o.createdAt, notes: o.notes, goodsMinor: o.goodsMinor, actualGoodsMinor: o.actualGoodsMinor, currency: o.currency,
    customerFirstName: o.customer?.name.split(" ")[0] ?? null,
    items: o.items.map((i) => ({ id: i.id, name: i.name, qty: i.qty ?? i.quantity, lineMinor: i.estPriceMinor, status: i.status })),
    driver: o.driver ? { name: o.driver.name, phone: o.driver.phone ?? null } : null,
  };
}

@Controller("admin")
@Roles("admin")
export class AdminStoresController {
  constructor(private readonly stores: StoresService) {}

  @Get("stores")
  list() {
    return this.stores.listAll();
  }

  @Post("stores")
  create(@Body() body: unknown, @CurrentUser() me: AuthUser, @Req() req: AppRequest) {
    return this.stores.create(me, parse(storeSchema, body), clientIp(req));
  }

  @Put("stores/:id")
  update(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser, @Req() req: AppRequest) {
    return this.stores.update(me, id, parse(storeSchema, body), clientIp(req));
  }

  @Post("stores/:id/members")
  addMember(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser, @Req() req: AppRequest) {
    return this.stores.addMember(me, id, parse(memberSchema, body).phone, clientIp(req));
  }

  @Delete("stores/:id/members/:userId")
  removeMember(@Param("id", ParseUUIDPipe) id: string, @Param("userId", ParseUUIDPipe) userId: string, @CurrentUser() me: AuthUser, @Req() req: AppRequest) {
    return this.stores.removeMember(me, id, userId, clientIp(req));
  }

  @Get("stores/:id/statement")
  statement(@Param("id", ParseUUIDPipe) id: string) {
    return this.stores.statement(id);
  }

  @Post("stores/:id/payouts")
  payout(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser, @Req() req: AppRequest) {
    const p = parse(payoutSchema, body);
    return this.stores.payout(me, id, p.amountMinor, p.ref, clientIp(req));
  }

  @Get("store-requests")
  requests() {
    return this.stores.listRequests();
  }

  @Put("store-requests/:id")
  updateRequest(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser, @Req() req: AppRequest) {
    return this.stores.updateRequest(me, id, parse(storeRequestUpdateSchema, body), clientIp(req));
  }
}
