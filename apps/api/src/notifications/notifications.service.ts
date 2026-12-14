import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import nodemailer, { type Transporter } from "nodemailer";
import { PrismaService } from "../prisma/prisma.service";
import type { Prisma } from "../generated/prisma/client";

type Tx = Prisma.TransactionClient;
type Note = { title: string; body: string; link?: string; sms?: boolean };

/** Which order events matter to whom. Anything not listed only appears on the order timeline. */
const CUSTOMER_EVENTS: Record<string, { title: string; sms?: boolean }> = {
  PAID: { title: "Payment received", sms: true },
  PART_PAID: { title: "Part payment received" },
  PAYMENT_FAILED: { title: "We couldn't find your payment", sms: true },
  SHOPPER_ASSIGNED: { title: "Your shopper is on the way" },
  SHOPPING: { title: "Shopping has started" },
  SUB_PROPOSED: { title: "Your shopper needs an answer", sms: true },
  SUB_AUTO: { title: "An item was swapped" },
  RECEIPT: { title: "Shopping done" },
  TOP_UP_PAID: { title: "Top-up received" },
  DRIVER_ASSIGNED: { title: "Driver assigned" },
  PICKED_UP: { title: "On the way to you", sms: true },
  DELIVERED: { title: "Delivered", sms: true },
  CANCELLED: { title: "Order cancelled" },
  STORE_ACCEPTED: { title: "Store accepted your order" },
  STORE_REJECTED: { title: "Store couldn't take your order", sms: true },
  ITEM_UNAVAILABLE: { title: "An item is out of stock" },
  READY: { title: "Packed and ready" },
  CREDITED: { title: "Credit added" },
};

@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger("Notifications");
  private timer?: NodeJS.Timeout;
  private mailer?: Transporter;
  private busy = false;

  constructor(private readonly prisma: PrismaService) {}

  // ------------------------------------------------------------------ writing

  /** Create an in-app notification and queue email/SMS copies, inside the caller's transaction. */
  async notify(tx: Tx, userId: string, note: Note) {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { email: true, phone: true, status: true } });
    if (!user || user.status !== "ACTIVE") return;
    await tx.notification.create({ data: { userId, title: note.title, body: note.body, link: note.link } });
    const url = note.link ? `${process.env.WEB_ORIGIN ?? "http://localhost:3000"}${note.link}` : "";
    if (user.email) {
      await tx.outboundMessage.create({
        data: { channel: "EMAIL", to: user.email, subject: `Groceryy: ${note.title}`, body: `${note.body}${url ? `\n\n${url}` : ""}\n\n— Groceryy` },
      });
    }
    if (note.sms) {
      await tx.outboundMessage.create({ data: { channel: "SMS", to: user.phone, body: `Groceryy: ${note.body}`.slice(0, 300) } });
    }
  }

  async notifyRole(tx: Tx, role: "admin" | "support", note: Note) {
    const users = await tx.user.findMany({ where: { status: "ACTIVE", roles: { some: { active: true, role: { code: role } } } }, select: { id: true } });
    for (const u of users) await this.notify(tx, u.id, note);
  }

  /** Called for every order timeline event; fans out to customer, shopper, driver and staff as appropriate. */
  async forOrderEvent(tx: Tx, orderId: string, type: string, message: string, actorId?: string | null) {
    const o = await tx.order.findUnique({ where: { id: orderId }, select: { code: true, customerId: true, shopperId: true, driverId: true, receiptFlagged: true, storeId: true } });
    if (!o) return;
    const c = CUSTOMER_EVENTS[type];
    if (c && o.customerId !== actorId) {
      await this.notify(tx, o.customerId, { title: `${c.title} · ${o.code}`, body: message, link: `/account/orders/${orderId}`, sms: c.sms });
    }
    const job = `/work/jobs/${orderId}`;
    if (type === "SHOPPER_ASSIGNED" && o.shopperId) await this.notify(tx, o.shopperId, { title: `New shopping job ${o.code}`, body: "You've been assigned a shopping job. Open it for the list and shop details.", link: job, sms: true });
    if (type === "DRIVER_ASSIGNED" && o.driverId) await this.notify(tx, o.driverId, { title: `New delivery ${o.code}`, body: "You've been assigned a delivery. Open it for pickup and drop-off details.", link: job, sms: true });
    if ((type === "SUB_APPROVED" || type === "SUB_REJECTED") && o.shopperId) await this.notify(tx, o.shopperId, { title: `Customer answered · ${o.code}`, body: message, link: job });
    if (type === "PAID" && o.storeId) {
      const members = await tx.storeMember.findMany({ where: { storeId: o.storeId }, select: { userId: true } });
      for (const m of members) await this.notify(tx, m.userId, { title: `New order ${o.code}`, body: "A paid order is waiting for you to accept.", link: `/merchant/orders/${orderId}`, sms: true });
    }
    if (type === "READY" && o.driverId) await this.notify(tx, o.driverId, { title: `Ready to collect · ${o.code}`, body: "The store has packed the order.", link: job, sms: true });
    if ((type === "RECEIPT" || type === "TOP_UP_PAID") && o.driverId) await this.notify(tx, o.driverId, { title: `Ready to collect · ${o.code}`, body: "The order is (or will soon be) ready for collection.", link: job });
    if (type === "PAID" && o.driverId) await this.notify(tx, o.driverId, { title: `Ready to collect · ${o.code}`, body: "Payment is confirmed.", link: job });
    if (type === "PAYMENT_SUBMITTED") await this.notifyRole(tx, "admin", { title: `Payment to check · ${o.code}`, body: message, link: `/admin/orders/${orderId}` });
    if (type === "RECEIPT" && o.receiptFlagged) await this.notifyRole(tx, "admin", { title: `Receipt to review · ${o.code}`, body: "The receipt total doesn't match the item prices.", link: `/admin/orders/${orderId}` });
  }

  // ------------------------------------------------------------------ reading

  async inbox(userId: string) {
    const [items, unread] = await Promise.all([
      this.prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 40 }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { unread, items };
  }

  markRead(userId: string, id?: string) {
    return this.prisma.notification.updateMany({ where: { userId, readAt: null, ...(id ? { id } : {}) }, data: { readAt: new Date() } });
  }

  // ------------------------------------------------------------------ sending (outbox worker)

  onModuleInit() {
    if (process.env.SMTP_URL) this.mailer = nodemailer.createTransport(process.env.SMTP_URL);
    if (process.env.OUTBOX_WORKER !== "off") this.timer = setInterval(() => void this.drain(), 5000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Send due messages. Safe to call concurrently: each message is claimed before sending. */
  async drain(limit = 20) {
    if (this.busy) return;
    this.busy = true;
    try {
      const due = await this.prisma.outboundMessage.findMany({ where: { status: "PENDING", sendAfter: { lte: new Date() } }, orderBy: { createdAt: "asc" }, take: limit });
      for (const m of due) {
        const claimed = await this.prisma.outboundMessage.updateMany({ where: { id: m.id, status: "PENDING", attempts: m.attempts }, data: { attempts: { increment: 1 } } });
        if (claimed.count !== 1) continue;
        try {
          const result = await this.send(m);
          await this.prisma.outboundMessage.update({
            where: { id: m.id },
            data: result === "sent" ? { status: "SENT", sentAt: new Date(), lastError: null } : { status: "SKIPPED", lastError: result },
          });
        } catch (e) {
          const attempts = m.attempts + 1;
          await this.prisma.outboundMessage.update({
            where: { id: m.id },
            data: attempts >= 5
              ? { status: "FAILED", lastError: String((e as Error).message).slice(0, 500) }
              : { lastError: String((e as Error).message).slice(0, 500), sendAfter: new Date(Date.now() + 2 ** attempts * 60_000) },
          });
        }
      }
    } catch (e) {
      this.log.warn(`Outbox drain failed: ${(e as Error).message}`);
    } finally {
      this.busy = false;
    }
  }

  /** Returns "sent", or a reason the channel isn't available (message is marked SKIPPED, not lost from the record). */
  private async send(m: { channel: string; to: string; subject: string | null; body: string }): Promise<"sent" | string> {
    if (m.channel === "EMAIL") {
      if (!this.mailer) return "Email not configured (set SMTP_URL)";
      await this.mailer.sendMail({ from: process.env.MAIL_FROM ?? "Groceryy <no-reply@groceryy.local>", to: m.to, subject: m.subject ?? "Groceryy", text: m.body });
      return "sent";
    }
    // SMS / WhatsApp providers haven't been chosen yet; we record what would have been sent.
    return `No ${m.channel} provider configured yet`;
  }

  outbox() {
    return this.prisma.outboundMessage.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
  }
}
