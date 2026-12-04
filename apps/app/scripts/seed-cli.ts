// pnpm seed [--reset] [--reviewer <email> <slug>], with the reviewer password in REVIEWER_PASSWORD (never on the
// command line). Seeds the local D1 database from wrangler.jsonc. Kept apart from seed.ts, which the Worker bundle
// imports for the public demo, so wrangler never ends up in that bundle.
import { getPlatformProxy } from "wrangler";
import { setDb } from "../src/server/db";
import { seed } from "./seed";

const at = process.argv.indexOf("--reviewer");
const reviewer =
  at > 0
    ? {
        email: process.argv[at + 1]!,
        slug: process.argv[at + 2]!,
        password: process.env.REVIEWER_PASSWORD ?? "",
      }
    : undefined;
if (reviewer && (!reviewer.email || !reviewer.slug || reviewer.password.length < 12))
  throw new Error("--reviewer <email> <slug> needs REVIEWER_PASSWORD (12+ characters)");

const proxy = await getPlatformProxy<{ DB: Parameters<typeof setDb>[0] }>({ configPath: "wrangler.jsonc" });
setDb(proxy.env.DB);
seed({
  reset: process.argv.includes("--reset"),
  reviewer,
  ...(reviewer ? { clicks: 4000, conversions: 300 } : {}),
})
  .finally(() => proxy.dispose())
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
