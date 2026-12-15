import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
import { Client } from "pg";
import { assertTestDatabase, databaseName, testDatabaseUrl } from "./test-db";

/**
 * Before the e2e tests: create the test database if needed, wipe it, apply every migration and
 * seed it. Each run starts from the same clean state, so tests never pile up data or depend on
 * what an earlier run left behind.
 */
export default async function setup() {
  const url = testDatabaseUrl();
  assertTestDatabase(url);
  const name = databaseName(url);

  // Connect to the server's maintenance database to create ours.
  const admin = new URL(url);
  admin.pathname = "/postgres";
  admin.search = "";
  const pg = new Client({ connectionString: admin.toString() });
  await pg.connect();
  try {
    const exists = await pg.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
    if (exists.rowCount === 0) await pg.query(`CREATE DATABASE "${name.replace(/"/g, '""')}"`);
  } finally {
    await pg.end();
  }

  const env = { ...process.env, DATABASE_URL: url, NODE_ENV: "test" };
  const prisma = createRequire(join(process.cwd(), "package.json")).resolve("prisma/build/index.js");
  const run = (args: string[]) => execFileSync(process.execPath, args, { env, stdio: ["ignore", "ignore", "inherit"] });
  run([prisma, "migrate", "reset", "--force"]);
  run(["--import", "tsx", "prisma/seed.ts"]);
}
