import { createApp } from "./bootstrap";
import { env } from "./env";

async function main() {
  const app = await createApp();
  await app.listen(env().PORT, "127.0.0.1");
  console.log(`Groceryy API listening on http://127.0.0.1:${env().PORT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
