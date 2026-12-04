// Read-only SELECT helper for the e2e specs: node e2e/sql.mjs "select ..." prints the rows as JSON.
// Runs against the local D1 database that `next dev` uses (wrangler's platform proxy, state in .wrangler/).
import { getPlatformProxy } from "wrangler";

const q = process.argv[2] ?? "";
if (!/^\s*select/i.test(q)) throw new Error("read-only: SELECT statements only");
const { env, dispose } = await getPlatformProxy({
  configPath: new URL("../wrangler.jsonc", import.meta.url).pathname,
  remoteBindings: process.env.E2E_D1_REMOTE === "true",
});
const { results } = await env.DB.prepare(q).all();
console.log(JSON.stringify(results, null, 1));
await dispose();
