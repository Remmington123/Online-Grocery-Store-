import { existsSync } from "node:fs";
import { defineConfig, env } from "prisma/config";

// Load apps/api/.env with Node's built-in loader (CI sets real env vars instead).
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "node --env-file-if-exists=.env --import tsx prisma/seed.ts",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});
