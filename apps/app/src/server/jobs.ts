import { job } from "@openpromoter/db";
import { and, eq, isNull, lte, sql } from "drizzle-orm";
import { createId } from "@/lib/id";
import { type AppDb, db, exec, query, type Tx } from "./db";

type Handler = (payload: Record<string, unknown>) => Promise<void>;
const handlers = new Map<string, Handler>();

export function defineJob(name: string, handler: Handler) {
  handlers.set(name, handler);
}

export async function enqueue(
  name: string,
  payload: Record<string, unknown> = {},
  opts: { runAt?: Date; dedupeKey?: string; maxAttempts?: number } = {},
  tx: AppDb | Tx = db(),
) {
  await tx
    .insert(job)
    .values({
      id: createId("job"),
      name,
      payload,
      runAt: opts.runAt ?? new Date(),
      dedupeKey: opts.dedupeKey,
      maxAttempts: opts.maxAttempts ?? 8,
    })
    .onConflictDoNothing();
}

/**
 * Claim and run up to `limit` due jobs. The claim is one UPDATE ... RETURNING, atomic because D1 (SQLite) has a
 * single writer: a job is held by one runner at a time; a runner that dies leaves `locked_at`, and the job is
 * reclaimed after 10 minutes. Delivery is at least once, so handlers must be idempotent (they key writes on
 * ids / unique constraints). Failures retry with exponential backoff and jitter; the last failure moves the job
 * to the dead letter state (`failed_at`), where it stays for inspection.
 */
export async function runDueJobs(limit = 10): Promise<number> {
  const now = Date.now();
  const rows = (
    await query<{
      id: string;
      name: string;
      payload: string | null;
      attempts: number;
      max_attempts: number;
    }>(sql`
    UPDATE job SET locked_at = ${now}, attempts = attempts + 1
    WHERE id IN (
      SELECT id FROM job
      WHERE done_at IS NULL AND failed_at IS NULL AND run_at <= ${now} AND attempts < max_attempts
        AND (locked_at IS NULL OR locked_at < ${now - 10 * 60_000})
      ORDER BY run_at LIMIT ${limit}
    ) RETURNING id, name, payload, attempts, max_attempts`)
  ).map((r) => {
    let payload: Record<string, unknown> = {};
    try {
      payload = r.payload ? (JSON.parse(r.payload) as Record<string, unknown>) : {};
    } catch {
      // a payload that isn't JSON fails in its handler and goes to the dead letter
    }
    return { ...r, payload };
  });
  for (const r of rows as {
    id: string;
    name: string;
    payload: Record<string, unknown>;
    attempts: number;
    max_attempts: number;
  }[]) {
    const h = handlers.get(r.name);
    try {
      if (!h) throw new Error(`No handler for job ${r.name}`);
      await h(r.payload);
      await db()
        .update(job)
        .set({ doneAt: new Date(), lockedAt: null, lastError: null })
        .where(eq(job.id, r.id));
    } catch (err) {
      const lastError = String(err instanceof Error ? err.message : err).slice(0, 1000);
      const dead = r.attempts >= r.max_attempts;
      // exponential backoff: 30s, 1m, 2m, 4m ... capped at 6h, ±20% jitter so retries don't arrive together
      const delay = Math.min(30_000 * 2 ** (r.attempts - 1), 6 * 3_600_000) * (0.8 + Math.random() * 0.4);
      if (dead) console.error(`[jobs] ${r.name} ${r.id} failed ${r.attempts} times, moved to dead letter`);
      await db()
        .update(job)
        .set({
          lockedAt: null,
          lastError,
          ...(dead ? { failedAt: new Date() } : { runAt: new Date(Date.now() + delay) }),
        })
        .where(eq(job.id, r.id));
    }
  }
  return rows.length;
}

export async function pendingJobs(name?: string) {
  return db()
    .select()
    .from(job)
    .where(
      and(
        isNull(job.doneAt),
        isNull(job.failedAt),
        lte(job.runAt, new Date()),
        name ? eq(job.name, name) : undefined,
      ),
    );
}

/**
 * Housekeeping: delete finished jobs after 7 days (in batches), dead-letter jobs whose worker died on the
 * last attempt, and drop dead letters after 30 days.
 */
export async function pruneJobs(now = Date.now()) {
  const stale = now - 10 * 60_000;
  await exec(sql`
    UPDATE job SET failed_at = ${now}, last_error = coalesce(last_error, 'worker stopped during the last attempt')
    WHERE done_at IS NULL AND failed_at IS NULL AND attempts >= max_attempts
      AND (locked_at IS NULL OR locked_at < ${stale})`);
  for (let i = 0; i < 100; i++) {
    const n = await exec(sql`
      DELETE FROM job WHERE id IN (
        SELECT id FROM job WHERE (done_at < ${now - 7 * 86_400_000}) OR (failed_at < ${now - 30 * 86_400_000})
        LIMIT 5000)`);
    if (n < 5000) break;
  }
  // the email log keeps 30 days (support questions are about this month, not last year)
  await exec(sql`DELETE FROM email_log WHERE created_at < ${now - 30 * 86_400_000}`);
}
