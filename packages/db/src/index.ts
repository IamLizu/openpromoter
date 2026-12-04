import type { D1Database } from "@cloudflare/workers-types";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

export * from "./schema";
export { schema };

export type Db = ReturnType<typeof createDb>;

/** Drizzle over a Cloudflare D1 binding (or anything that implements the D1Database API, as tests do). */
export function createDb(d1: D1Database) {
  return drizzle(d1, { schema });
}
