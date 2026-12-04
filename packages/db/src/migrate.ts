import path from "node:path";
import { fileURLToPath } from "node:url";

/** Plain SQL migrations, applied in production by `wrangler d1 migrations apply` (see apps/app/wrangler.jsonc). */
export const migrationsFolder = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "migrations");
