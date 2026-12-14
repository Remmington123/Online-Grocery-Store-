import { Body, Controller, Get, HttpCode, Post, Req, Res } from "@nestjs/common";
import type { Response } from "express";
import { homeFor, loginSchema, registerSchema } from "@groceryy/shared";
import { parse } from "../common/zod";
import { clientIp, CurrentUser, type AppRequest, type AuthUser } from "../common/request";
import { env } from "../env";
import { AuthService, SESSION_COOKIE } from "./auth.service";
import { Public } from "./decorators";

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post("register")
  async register(@Body() body: unknown, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    const input = parse(registerSchema, body);
    const s = await this.auth.register(input, meta(req));
    setCookie(res, s.token, s.expiresAt);
    const found = await this.auth.userForToken(s.token);
    return { user: found?.user, home: homeFor(found?.user.roles ?? []) };
  }

  @Public()
  @Post("login")
  @HttpCode(200)
  async login(@Body() body: unknown, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    const input = parse(loginSchema, body);
    const s = await this.auth.login(input, meta(req));
    setCookie(res, s.token, s.expiresAt);
    const found = await this.auth.userForToken(s.token);
    return { user: found?.user, home: homeFor(found?.user.roles ?? []) };
  }

  @Public()
  @Post("logout")
  @HttpCode(200)
  async logout(@Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    const token = req.cookies?.[SESSION_COOKIE];
    if (token) await this.auth.revoke(token);
    res.clearCookie(SESSION_COOKIE, { path: "/" });
    return { ok: true };
  }

  @Get("me")
  me(@CurrentUser() user: AuthUser) {
    return { user, home: homeFor(user.roles) };
  }
}

function meta(req: AppRequest) {
  return { ip: clientIp(req), userAgent: req.headers["user-agent"] };
}

function setCookie(res: Response, token: string, expires: Date) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env().COOKIE_SECURE,
    expires,
    path: "/",
  });
}
