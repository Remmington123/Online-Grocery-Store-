import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { INestApplication } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { AppModule } from "./app.module";
import { env } from "./env";

/** Builds the configured Nest app (shared by main.ts and the e2e tests). */
export async function createApp(): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule, { logger: ["error", "warn", "log"] });
  const { WEB_ORIGIN } = env();
  const allowed = new Set([WEB_ORIGIN]);

  app.use(helmet());
  app.use(cookieParser());

  // CSRF defence: state-changing requests must be JSON and, if the browser sends an
  // Origin header, it must be our web app. Cross-site HTML forms can't send JSON.
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
      const origin = req.headers.origin;
      if (origin && !allowed.has(origin)) {
        res.status(403).json({ message: "Cross-site request blocked" });
        return;
      }
      const type = req.headers["content-type"] ?? "";
      const hasBody = Number(req.headers["content-length"] ?? 0) > 0;
      const isPhotoUpload = req.method === "POST" && /^\/orders\/[0-9a-f-]{36}\/photos/.test(req.path) && type.startsWith("multipart/form-data");
      if (hasBody && !type.startsWith("application/json") && !isPhotoUpload) {
        res.status(415).json({ message: "Requests must be JSON" });
        return;
      }
    }
    next();
  });

  app.enableShutdownHooks();
  return app;
}
