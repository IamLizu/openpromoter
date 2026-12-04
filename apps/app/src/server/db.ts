import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createDb, kvStore, type schema } from "@openpromoter/db";
import { and, eq, getTableColumns, getTableName, type SQL, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";

type D1Drizzle = DrizzleD1Database<typeof schema>;

/** The app's database: Drizzle over D1, with `transaction` running its callback against the database itself. */
export type AppDb = Omit<D1Drizzle, "transaction"> & {
  transaction<T>(fn: (tx: AppDb) => Promise<T>): Promise<T>;
};

/**
 * D1 has no interactive transactions (BEGIN is rejected; only `batch` is atomic). `db().transaction(fn)` therefore
 * runs `fn` against the database directly, statement by statement. Every multi-step write in the app is written
 * to be safe under that: each statement is atomic on its own (SQLite has one writer), claims are conditional
 * updates (`... where status = 'x' returning`), money rows are idempotent on unique keys, and the few flows
 * that must undo earlier steps on failure (webhook ingest, payout approval) compensate explicitly.
 */
export type Tx = AppDb;

const g = globalThis as unknown as { __opDb?: AppDb };
const byBinding = new WeakMap<object, AppDb>();

function wrap(d1: Parameters<typeof createDb>[0]): AppDb {
  const d = createDb(d1) as unknown as AppDb;
  // see the note on Tx: run the callback without BEGIN/COMMIT, which D1 refuses
  (d as unknown as { transaction: unknown }).transaction = <T>(fn: (tx: Tx) => Promise<T>) => fn(d);
  return d;
}

/** The request's D1 database (binding `DB`); tests call setDb() with an in-process SQLite database. */
export function db(): AppDb {
  if (g.__opDb) return g.__opDb;
  const binding = (getCloudflareContext().env as { DB?: Parameters<typeof createDb>[0] }).DB;
  if (!binding) throw new Error("The D1 binding DB is not configured (see wrangler.jsonc)");
  let d = byBinding.get(binding as object);
  if (!d) {
    d = wrap(binding);
    byBinding.set(binding as object, d);
  }
  return d;
}

/** Tests and scripts: use this D1-compatible database instead of the request's binding. */
export function setDb(instance: AppDb | Parameters<typeof createDb>[0]) {
  g.__opDb = "select" in instance ? (instance as AppDb) : wrap(instance);
}

/** Raw SQL rows as objects keyed by column name. */
export async function query<T>(q: SQL): Promise<T[]> {
  return (await db().all<T>(q)) as T[];
}

/** Runs a raw statement and returns how many rows it changed. */
export async function exec(q: SQL): Promise<number> {
  const res = (await db().run(q)) as unknown as { meta?: { changes?: number } };
  return res.meta?.changes ?? 0;
}

/** Epoch milliseconds now, computed by SQLite (timestamps are stored as epoch ms). */
export const nowMs = sql`(cast(unixepoch('subsec') * 1000 as integer))`;

/** A Date (or epoch ms) as the integer the timestamp columns store, for raw SQL comparisons. */
export const ms = (d: Date | number) => (typeof d === "number" ? d : d.getTime());

/** SQLite expression for the UTC day ('YYYY-MM-DD') of an epoch-ms column or expression. */
export const utcDay = (col: SQL | unknown) => sql`strftime('%Y-%m-%d', ${col} / 1000, 'unixepoch')`;

/** The Monday ('YYYY-MM-DD', UTC) of the ISO week holding an epoch-ms value (Postgres date_trunc('week')). */
export const utcWeek = (col: SQL | unknown) =>
  sql`date(${col} / 1000, 'unixepoch', '-' || ((cast(strftime('%w', ${col} / 1000, 'unixepoch') as integer) + 6) % 7) || ' days')`;

/** The first day of the UTC month ('YYYY-MM-01') of an epoch-ms value (Postgres date_trunc('month')). */
export const utcMonth = (col: SQL | unknown) => sql`strftime('%Y-%m-01', ${col} / 1000, 'unixepoch')`;

/** Epoch ms of the start of a 'YYYY-MM-DD' day expression (UTC). */
export const dayStartMs = (day: SQL | unknown) => sql`(cast(unixepoch(${day}) as integer) * 1000)`;

/**
 * A short mutual-exclusion lock in the kv table (D1 has no advisory locks). Returns null when someone else holds
 * it. The lock expires after `ttlMs` so a crashed holder can't block forever.
 */
export async function withLock<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T | null> {
  const now = Date.now();
  const lockKey = `lock:${key}`;
  const token = crypto.randomUUID();
  const got = await db()
    .insert(kvStore)
    .values({ key: lockKey, value: { until: now + ttlMs, token } })
    .onConflictDoUpdate({
      target: kvStore.key,
      set: { value: { until: now + ttlMs, token }, updatedAt: new Date(now) },
      setWhere: sql`cast(json_extract(${kvStore.value}, '$.until') as integer) < ${now}`,
    })
    .returning({ key: kvStore.key });
  if (got.length === 0) return null;
  try {
    return await fn();
  } finally {
    await db()
      .delete(kvStore)
      .where(and(eq(kvStore.key, lockKey), sql`json_extract(${kvStore.value}, '$.token') = ${token}`));
  }
}

/**
 * `col IN (...)` for any number of values with one bound parameter (D1 allows at most 100 per statement):
 * the list travels as a JSON array and is expanded by json_each.
 */
export function inList(col: SQL | SQLiteColumn, values: readonly (string | number)[]): SQL {
  if (values.length === 0) return sql`0`;
  return sql`${col} in (select value from json_each(${JSON.stringify(values)}))`;
}

/**
 * Inserts many rows with one bound parameter per chunk (`INSERT ... SELECT ... FROM json_each(?)`), so bulk
 * writes (imports, the demo seed) stay within D1's 100-parameter and per-invocation query limits.
 */
export async function bulkInsert<T extends SQLiteTable>(
  table: T,
  rows: T["$inferInsert"][],
  opts: { onConflictDoNothing?: boolean; chunk?: number } = {},
): Promise<void> {
  if (rows.length === 0) return;
  const cols = Object.entries(getTableColumns(table)) as [string, SQLiteColumn][];
  const name = getTableName(table);
  const size = opts.chunk ?? 500;
  // rows that leave different columns out go in separate statements, so an omitted column always gets its
  // default (a NULL there would break NOT NULL columns with defaults)
  const groups = new Map<string, T["$inferInsert"][]>();
  for (const r of rows) {
    const sig = cols.map(([key]) => ((r as Record<string, unknown>)[key] === undefined ? "0" : "1")).join("");
    const g = groups.get(sig);
    if (g) g.push(r);
    else groups.set(sig, [r]);
  }
  for (const [sig, group] of groups) {
    const used = cols.filter((_, j) => sig[j] === "1");
    for (let i = 0; i < group.length; i += size)
      await insertChunk(name, used, group.slice(i, i + size) as Record<string, unknown>[], opts);
  }
}

async function insertChunk(
  name: string,
  used: [string, SQLiteColumn][],
  rows: Record<string, unknown>[],
  opts: { onConflictDoNothing?: boolean },
) {
  const data = rows.map((r) =>
    used.map(([key, col]) => {
      const v = (r as Record<string, unknown>)[key];
      if (v === undefined || v === null) return null;
      const driver = col.mapToDriverValue(v);
      return typeof driver === "boolean" ? (driver ? 1 : 0) : driver;
    }),
  );
  const names = sql.join(
    used.map(([, c]) => sql.identifier(c.name)),
    sql`, `,
  );
  const values = sql.join(
    used.map((_, j) => sql.raw(`json_extract(value, '$[${j}]')`)),
    sql`, `,
  );
  await db().run(
    sql`insert ${opts.onConflictDoNothing ? sql`or ignore ` : sql``}into ${sql.identifier(name)} (${names}) select ${values} from json_each(${JSON.stringify(data)})`,
  );
}
