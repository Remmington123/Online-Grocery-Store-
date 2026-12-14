import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { randomInt } from "node:crypto";
import { formatMoney, hasAnyRole, TICKET_CATEGORY_LABELS, type TicketCategory } from "@groceryy/shared";
import type { z } from "zod";
import type { cashoutSchema, createTicketSchema, creditRequestSchema, TicketStatus } from "@groceryy/shared";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { LedgerService, acct } from "../ledger/ledger.service";
import { NotificationsService } from "../notifications/notifications.service";
import type { AuthUser } from "../common/request";

const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => "T-" + Array.from({ length: 5 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");

const isStaff = (u: AuthUser) => hasAnyRole(u.roles, ["support", "admin"]);

@Injectable()
export class SupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly notes: NotificationsService,
  ) {}

  // ------------------------------------------------------------------ tickets

  async createTicket(user: AuthUser, input: z.output<typeof createTicketSchema>) {
    if (input.orderId) {
      const order = await this.prisma.order.findFirst({ where: { id: input.orderId, customerId: user.id }, select: { id: true } });
      if (!order) throw new NotFoundException("Order not found");
    }
    const open = await this.prisma.ticket.count({ where: { customerId: user.id, status: { not: "RESOLVED" } } });
    if (open >= 10) throw new BadRequestException("You already have 10 open requests. We'll get back to you soon.");
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          const t = await tx.ticket.create({
            data: { code: newCode(), customerId: user.id, orderId: input.orderId, category: input.category, subject: input.subject },
          });
          await tx.ticketMessage.create({ data: { ticketId: t.id, authorId: user.id, body: input.body } });
          await this.notes.notifyRole(tx, "support", {
            title: `New request ${t.code}`,
            body: `${TICKET_CATEGORY_LABELS[input.category as TicketCategory]}: ${input.subject}`,
            link: `/support/tickets/${t.id}`,
          });
          return t;
        });
      } catch (e) {
        if (attempt < 3 && (e as { code?: string }).code === "P2002") continue;
        throw e;
      }
    }
  }

  listMine(user: AuthUser) {
    return this.prisma.ticket.findMany({
      where: { customerId: user.id },
      orderBy: { updatedAt: "desc" },
      include: { order: { select: { code: true } } },
      take: 50,
    });
  }

  listAll(status?: TicketStatus, mine?: string) {
    return this.prisma.ticket.findMany({
      where: { ...(status ? { status } : {}), ...(mine ? { assigneeId: mine } : {}) },
      orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
      include: { order: { select: { code: true } }, customer: { select: { name: true, phone: true } }, assignee: { select: { name: true } } },
      take: 200,
    });
  }

  async get(user: AuthUser, id: string) {
    const staff = isStaff(user);
    const t = await this.prisma.ticket.findUnique({
      where: { id },
      include: {
        order: { select: { id: true, code: true, status: true, service: true, totalMinor: true, currency: true, creditedMinor: true } },
        customer: { select: { id: true, name: true, phone: true } },
        assignee: { select: { id: true, name: true } },
        messages: {
          where: staff ? {} : { internal: false },
          orderBy: { createdAt: "asc" },
          include: { author: { select: { id: true, name: true } } },
        },
        credits: { orderBy: { createdAt: "desc" } },
      },
    });
    if (!t || (!staff && t.customerId !== user.id)) throw new NotFoundException("Request not found");
    if (staff) return t;
    // Customers see who replied by first name only, and nothing about internal approvals.
    return {
      ...t,
      assignee: undefined,
      credits: t.credits.filter((c) => c.status === "APPROVED").map((c) => ({ id: c.id, amountMinor: c.amountMinor, currency: c.currency, status: c.status, decidedAt: c.decidedAt })),
      messages: t.messages.map((m) => ({ ...m, author: { id: m.author.id, name: m.authorId === t.customerId ? m.author.name : `${m.author.name.split(" ")[0]} (Groceryy support)` } })),
    };
  }

  async reply(user: AuthUser, id: string, body: string, internal: boolean) {
    const staff = isStaff(user);
    const t = await this.prisma.ticket.findUnique({ where: { id } });
    if (!t || (!staff && t.customerId !== user.id)) throw new NotFoundException("Request not found");
    if (internal && !staff) throw new ForbiddenException();
    await this.prisma.$transaction(async (tx) => {
      await tx.ticketMessage.create({ data: { ticketId: id, authorId: user.id, body, internal } });
      if (internal) return;
      if (staff && t.customerId !== user.id) {
        await tx.ticket.update({ where: { id }, data: { status: "WAITING_CUSTOMER", assigneeId: t.assigneeId ?? user.id } });
        await this.notes.notify(tx, t.customerId, { title: `Reply from Groceryy support · ${t.code}`, body: body.slice(0, 200), link: `/account/support/${id}`, sms: true });
      } else {
        await tx.ticket.update({ where: { id }, data: { status: "OPEN", resolvedAt: null } });
        const note = { title: `Customer replied · ${t.code}`, body: body.slice(0, 200), link: `/support/tickets/${id}` };
        if (t.assigneeId) await this.notes.notify(tx, t.assigneeId, note);
        else await this.notes.notifyRole(tx, "support", note);
      }
    });
    return this.get(user, id);
  }

  async setStatus(user: AuthUser, id: string, status: TicketStatus) {
    const t = await this.prisma.ticket.findUnique({ where: { id } });
    if (!t) throw new NotFoundException();
    await this.prisma.$transaction(async (tx) => {
      await tx.ticket.update({ where: { id }, data: { status, resolvedAt: status === "RESOLVED" ? new Date() : null, assigneeId: t.assigneeId ?? user.id } });
      await tx.ticketMessage.create({ data: { ticketId: id, authorId: user.id, internal: true, body: `Status changed to ${status.toLowerCase().replace("_", " ")}.` } });
      if (status === "RESOLVED") {
        await this.notes.notify(tx, t.customerId, { title: `Request resolved · ${t.code}`, body: "We've marked your request as resolved. Reply if you still need help.", link: `/account/support/${id}` });
      }
    });
    return this.get(user, id);
  }

  async assignToMe(user: AuthUser, id: string) {
    const r = await this.prisma.ticket.updateMany({ where: { id }, data: { assigneeId: user.id } });
    if (r.count !== 1) throw new NotFoundException();
    return this.get(user, id);
  }

  // ------------------------------------------------------------------ credits (support asks, admin approves)

  async requestCredit(user: AuthUser, input: z.output<typeof creditRequestSchema>) {
    const customer = await this.prisma.user.findUnique({ where: { id: input.customerId }, select: { id: true } });
    if (!customer) throw new NotFoundException("Customer not found");
    if (input.ticketId) {
      const t = await this.prisma.ticket.findUnique({ where: { id: input.ticketId } });
      if (!t || t.customerId !== input.customerId) throw new BadRequestException("That request belongs to someone else");
    }
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.creditRequest.create({
        data: { customerId: input.customerId, ticketId: input.ticketId, orderId: input.orderId, amountMinor: input.amountMinor, reason: input.reason, requestedBy: user.id },
      });
      if (input.ticketId) {
        await tx.ticketMessage.create({ data: { ticketId: input.ticketId, authorId: user.id, internal: true, body: `Asked an admin to approve ${formatMoney(input.amountMinor, "USD")} credit: ${input.reason}` } });
      }
      await this.notes.notifyRole(tx, "admin", { title: "Credit to approve", body: `${formatMoney(input.amountMinor, "USD")}: ${input.reason}`, link: "/admin/approvals" });
      await this.audit.log({ actorId: user.id, action: "credit.request", entityType: "credit_request", entityId: c.id, after: { amountMinor: c.amountMinor, customerId: c.customerId, reason: c.reason } }, tx);
      return c;
    });
  }

  listCredits(status?: string) {
    return this.prisma.creditRequest.findMany({
      where: status ? { status: status as "REQUESTED" } : {},
      orderBy: { createdAt: "desc" },
      include: { customer: { select: { name: true, phone: true } }, ticket: { select: { id: true, code: true } } },
      take: 100,
    });
  }

  async decideCredit(admin: AuthUser, id: string, approve: boolean, note: string | undefined, ip?: string) {
    const c = await this.prisma.creditRequest.findUnique({ where: { id } });
    if (!c) throw new NotFoundException();
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.creditRequest.updateMany({
        where: { id, status: "REQUESTED" },
        data: { status: approve ? "APPROVED" : "REJECTED", decidedBy: admin.id, decidedAt: new Date(), decisionNote: note },
      });
      if (r.count !== 1) throw new ConflictException("This request was already decided.");
      if (approve) {
        await this.ledger.post(tx, {
          type: "GOODWILL_CREDIT", orderId: c.orderId ?? undefined, memo: `Credit: ${c.reason}`, createdBy: admin.id, idemKey: `credit:${id}`, currency: c.currency,
          lines: [
            { account: acct.goodwill(c.currency), amountMinor: c.amountMinor },
            { account: acct.wallet(c.customerId, c.currency), amountMinor: -c.amountMinor },
          ],
        });
        await this.notes.notify(tx, c.customerId, {
          title: "Groceryy credit added",
          body: `${formatMoney(c.amountMinor, c.currency)} has been added to your Groceryy credit. ${c.reason}`,
          link: c.ticketId ? `/account/support/${c.ticketId}` : "/account",
          sms: true,
        });
      }
      if (c.ticketId) {
        await tx.ticketMessage.create({
          data: { ticketId: c.ticketId, authorId: admin.id, internal: true, body: `${approve ? "Approved" : "Rejected"} ${formatMoney(c.amountMinor, c.currency)} credit${note ? `: ${note}` : "."}` },
        });
      }
      if (c.requestedBy !== admin.id) {
        await this.notes.notify(tx, c.requestedBy, { title: `Credit ${approve ? "approved" : "rejected"}`, body: `${formatMoney(c.amountMinor, c.currency)}: ${c.reason}`, link: c.ticketId ? `/support/tickets/${c.ticketId}` : "/support" });
      }
      await this.audit.log({ actorId: admin.id, action: approve ? "credit.approve" : "credit.reject", entityType: "credit_request", entityId: id, after: { amountMinor: c.amountMinor, note }, ip }, tx);
    });
    return this.prisma.creditRequest.findUnique({ where: { id } });
  }

  // ------------------------------------------------------------------ cash-outs (withdraw credit)

  async requestCashout(user: AuthUser, input: z.output<typeof cashoutSchema>) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"wallet:" + user.id}))`;
      const balance = -(await this.ledger.balance(acct.wallet(user.id, "USD"), tx));
      if (input.amountMinor > balance) throw new BadRequestException(`You only have ${formatMoney(balance, "USD")} credit.`);
      const c = await tx.cashout.create({ data: { customerId: user.id, amountMinor: input.amountMinor, method: input.method, toPhone: input.toPhone } });
      // Reserve the money now so it can't be spent on an order while we pay it out.
      await this.ledger.post(tx, {
        type: "CASHOUT_REQUESTED", memo: `Cash-out request to ${input.toPhone}`, createdBy: user.id, idemKey: `cashout:${c.id}`, currency: "USD",
        lines: [
          { account: acct.wallet(user.id, "USD"), amountMinor: input.amountMinor },
          { account: acct.cashoutsPending("USD"), amountMinor: -input.amountMinor },
        ],
      });
      await this.notes.notifyRole(tx, "admin", { title: "Cash-out to pay", body: `${formatMoney(input.amountMinor, "USD")} to ${input.toPhone} (${input.method})`, link: "/admin/approvals" });
      return c;
    });
  }

  myCashouts(user: AuthUser) {
    return this.prisma.cashout.findMany({ where: { customerId: user.id }, orderBy: { createdAt: "desc" }, take: 20 });
  }

  listCashouts(status?: string) {
    return this.prisma.cashout.findMany({
      where: status ? { status: status as "REQUESTED" } : {},
      orderBy: { createdAt: "desc" },
      include: { customer: { select: { name: true, phone: true } } },
      take: 100,
    });
  }

  /** Customer cancels, or admin rejects: the reserved amount goes back to the wallet. */
  async releaseCashout(actor: AuthUser, id: string, note: string | undefined, ip?: string) {
    const c = await this.prisma.cashout.findUnique({ where: { id } });
    const admin = hasAnyRole(actor.roles, ["admin"]);
    if (!c || (!admin && c.customerId !== actor.id)) throw new NotFoundException();
    const status = c.customerId === actor.id && !note ? "CANCELLED" : "REJECTED";
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.cashout.updateMany({ where: { id, status: "REQUESTED" }, data: { status, decidedBy: actor.id, decidedAt: new Date(), decisionNote: note } });
      if (r.count !== 1) throw new ConflictException("This cash-out was already handled.");
      await this.ledger.post(tx, {
        type: "CASHOUT_RELEASED", memo: `Cash-out ${status.toLowerCase()}`, createdBy: actor.id, idemKey: `cashout-release:${id}`, currency: c.currency,
        lines: [
          { account: acct.cashoutsPending(c.currency), amountMinor: c.amountMinor },
          { account: acct.wallet(c.customerId, c.currency), amountMinor: -c.amountMinor },
        ],
      });
      if (status === "REJECTED") {
        await this.notes.notify(tx, c.customerId, { title: "Cash-out not paid", body: `We couldn't pay out ${formatMoney(c.amountMinor, c.currency)}: ${note}. It's back in your Groceryy credit.`, link: "/account", sms: true });
        await this.audit.log({ actorId: actor.id, action: "cashout.reject", entityType: "cashout", entityId: id, after: { note }, ip }, tx);
      }
    });
    return this.prisma.cashout.findUnique({ where: { id } });
  }

  /** Admin has sent the money (outside the system, e.g. EcoCash) and records the reference. */
  async markCashoutPaid(admin: AuthUser, id: string, ref: string, ip?: string) {
    const c = await this.prisma.cashout.findUnique({ where: { id } });
    if (!c) throw new NotFoundException();
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.cashout.updateMany({ where: { id, status: "REQUESTED" }, data: { status: "APPROVED", ref, decidedBy: admin.id, decidedAt: new Date() } });
      if (r.count !== 1) throw new ConflictException("This cash-out was already handled.");
      await this.ledger.post(tx, {
        type: "CASHOUT_PAID", memo: `Cash-out paid to ${c.toPhone} (ref ${ref})`, createdBy: admin.id, idemKey: `cashout-paid:${id}`, currency: c.currency,
        lines: [
          { account: acct.cashoutsPending(c.currency), amountMinor: c.amountMinor },
          { account: acct.cash(c.currency), amountMinor: -c.amountMinor },
        ],
      });
      await this.notes.notify(tx, c.customerId, { title: "Cash-out sent", body: `We've sent ${formatMoney(c.amountMinor, c.currency)} to ${c.toPhone} (ref ${ref}).`, link: "/account", sms: true });
      await this.audit.log({ actorId: admin.id, action: "cashout.paid", entityType: "cashout", entityId: id, after: { ref, amountMinor: c.amountMinor, toPhone: c.toPhone }, ip }, tx);
    });
    return this.prisma.cashout.findUnique({ where: { id } });
  }
}
