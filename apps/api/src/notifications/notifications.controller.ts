import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from "@nestjs/common";
import { Roles } from "../auth/decorators";
import { CurrentUser, type AuthUser } from "../common/request";
import { NotificationsService } from "./notifications.service";

@Controller("me/notifications")
export class NotificationsController {
  constructor(private readonly notes: NotificationsService) {}

  @Get()
  inbox(@CurrentUser() me: AuthUser) {
    return this.notes.inbox(me.id);
  }

  @Post("read-all")
  @HttpCode(200)
  async readAll(@CurrentUser() me: AuthUser) {
    await this.notes.markRead(me.id);
    return { ok: true };
  }

  @Post(":id/read")
  @HttpCode(200)
  async read(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() me: AuthUser) {
    await this.notes.markRead(me.id, id);
    return { ok: true };
  }
}

@Controller("admin/outbox")
@Roles("admin")
export class OutboxController {
  constructor(private readonly notes: NotificationsService) {}

  @Get()
  list() {
    return this.notes.outbox();
  }
}
