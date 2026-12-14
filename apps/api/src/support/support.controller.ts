import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req } from "@nestjs/common";
import { z } from "zod";
import { cashoutSchema, createTicketSchema, creditRequestSchema, ticketMessageSchema, ticketStatusSchema, TICKET_STATUSES, type TicketStatus } from "@groceryy/shared";
import { Roles } from "../auth/decorators";
import { clientIp, CurrentUser, type AppRequest, type AuthUser } from "../common/request";
import { parse } from "../common/zod";
import { SupportService } from "./support.service";

const decisionSchema = z.object({ approve: z.boolean(), note: z.string().trim().max(300).optional() });
const refSchema = z.object({ ref: z.string().trim().min(1, "Enter the payment reference").max(80) });
const reasonSchema = z.object({ reason: z.string().trim().min(1, "Give a short reason").max(300) });
const statusFilter = (s?: string) => (TICKET_STATUSES.includes(s as TicketStatus) ? (s as TicketStatus) : undefined);

/** Customer side: help requests and cashing out credit. */
@Controller("me")
@Roles("customer")
export class CustomerSupportController {
  constructor(private readonly support: SupportService) {}

  @Post("tickets")
  create(@Body() body: unknown, @CurrentUser() me: AuthUser) {
    return this.support.createTicket(me, parse(createTicketSchema, body));
  }

  @Get("tickets")
  list(@CurrentUser() me: AuthUser) {
    return this.support.listMine(me);
  }

  @Get("tickets/:id")
  get(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() me: AuthUser) {
    return this.support.get(me, id);
  }

  @Post("tickets/:id/messages")
  reply(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser) {
    return this.support.reply(me, id, parse(ticketMessageSchema, body).body, false);
  }

  @Post("cashouts")
  cashout(@Body() body: unknown, @CurrentUser() me: AuthUser) {
    return this.support.requestCashout(me, parse(cashoutSchema, body));
  }

  @Get("cashouts")
  cashouts(@CurrentUser() me: AuthUser) {
    return this.support.myCashouts(me);
  }

  @Post("cashouts/:id/cancel")
  @HttpCode(200)
  cancelCashout(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() me: AuthUser) {
    return this.support.releaseCashout(me, id, undefined);
  }
}

/** Support desk: tickets and credit requests. */
@Controller("desk")
@Roles("support", "admin")
export class DeskController {
  constructor(private readonly support: SupportService) {}

  @Get("tickets")
  list(@Query("status") status: string | undefined, @Query("mine") mine: string | undefined, @CurrentUser() me: AuthUser) {
    return this.support.listAll(statusFilter(status), mine ? me.id : undefined);
  }

  @Get("tickets/:id")
  get(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() me: AuthUser) {
    return this.support.get(me, id);
  }

  @Post("tickets/:id/messages")
  reply(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser) {
    const m = parse(ticketMessageSchema, body);
    return this.support.reply(me, id, m.body, m.internal);
  }

  @Post("tickets/:id/status")
  @HttpCode(200)
  status(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser) {
    return this.support.setStatus(me, id, parse(ticketStatusSchema, body).status);
  }

  @Post("tickets/:id/assign-me")
  @HttpCode(200)
  assignMe(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() me: AuthUser) {
    return this.support.assignToMe(me, id);
  }

  @Post("credits")
  requestCredit(@Body() body: unknown, @CurrentUser() me: AuthUser) {
    return this.support.requestCredit(me, parse(creditRequestSchema, body));
  }

  @Get("credits")
  credits(@Query("status") status?: string) {
    return this.support.listCredits(status);
  }
}

/** Admin approvals: credits and cash-outs move real money, so only admins decide them. */
@Controller("admin")
@Roles("admin")
export class ApprovalsController {
  constructor(private readonly support: SupportService) {}

  @Post("credits/:id/decide")
  @HttpCode(200)
  decide(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser, @Req() req: AppRequest) {
    const d = parse(decisionSchema, body);
    return this.support.decideCredit(me, id, d.approve, d.note, clientIp(req));
  }

  @Get("cashouts")
  cashouts(@Query("status") status?: string) {
    return this.support.listCashouts(status);
  }

  @Post("cashouts/:id/paid")
  @HttpCode(200)
  paid(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser, @Req() req: AppRequest) {
    return this.support.markCashoutPaid(me, id, parse(refSchema, body).ref, clientIp(req));
  }

  @Post("cashouts/:id/reject")
  @HttpCode(200)
  reject(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser, @Req() req: AppRequest) {
    return this.support.releaseCashout(me, id, parse(reasonSchema, body).reason, clientIp(req));
  }
}
