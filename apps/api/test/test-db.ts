/**
 * The e2e tests run against their own database, never the one you develop with.
 * By default it's the DATABASE_URL database with "_test" added to its name
 * (groceryy -> groceryy_test); set TEST_DATABASE_URL to choose another.
 */
export function testDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  if (env.TEST_DATABASE_URL) return env.TEST_DATABASE_URL;
  if (!env.DATABASE_URL) throw new Error("DATABASE_URL is not set (copy apps/api/.env.example to apps/api/.env)");
  const url = new URL(env.DATABASE_URL);
  const name = url.pathname.replace(/^\//, "");
  url.pathname = "/" + (name.endsWith("_test") ? name : `${name}_test`);
  return url.toString();
}

export function databaseName(url: string): string {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
}

/** Guard: the setup wipes this database, so it must be clearly a test one. */
export function assertTestDatabase(url: string): void {
  const name = databaseName(url);
  if (!/_test$/.test(name)) throw new Error(`Refusing to reset "${name}": the test database's name must end in _test.`);
}
