import { existsSync } from "node:fs";
import { defineConfig } from "vitest/config";
import { assertTestDatabase, testDatabaseUrl } from "./test/test-db";

if (existsSync(".env")) process.loadEnvFile(".env");

// Tests get their own database (see test/test-db.ts), wiped and re-seeded by test/global-setup.ts.
const DATABASE_URL = testDatabaseUrl();
assertTestDatabase(DATABASE_URL);

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    globalSetup: ["test/global-setup.ts"],
    env: { DATABASE_URL, NODE_ENV: "test", OUTBOX_WORKER: "off", PHOTO_DIR: "storage-test" },
    testTimeout: 20_000,
    hookTimeout: 30_000,
    fileParallelism: false,
  },
});
