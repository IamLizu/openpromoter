import { rateLimit as rateLimitTable } from "@openpromoter/db";
import { lt, sql } from "drizzle-orm";
import { sha256 } from "@/lib/crypto";
import { db, query } from "./db";

export interface RateResult {
  ok: boolean;
  remaining: number;
  /** epoch ms when the window resets */
  reset: number;
}

/** Fixed-window limiter. `hit` counts one request against `key` and says whether it is within `limit`. */
export interface RateLimiter {
  hit(key: string, limit: number, windowMs: number): Promise<RateResult>;
}

const buckets = new Map<string, { count: number; reset: number }>();

function memoryHit(key: string, limit: number, windowMs: number): RateResult {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || b.reset <= now) {
    b = { count: 0, reset: now + windowMs };
    buckets.set(key, b);
    if (buckets.size > 50_000) for (const [k, v] of buckets) if (v.reset <= now) buckets.delete(k);
  }
  b.count++;
  return { ok: b.count <= limit, remaining: Math.max(0, limit - b.count), reset: b.reset };
}

/** Per isolate. Only the fallback when D1 is unreachable. */
export const memoryLimiter: RateLimiter = {
  hit: async (key, limit, windowMs) => memoryHit(key, limit, windowMs),
};

/**
 * Shared by every isolate: one atomic upsert in D1. Keys are hashed (they contain IPs). Falls back to the
 * in-memory limiter if the database call fails, so a limiter outage never blocks traffic.
 */
export const d1Limiter: RateLimiter = {
  async hit(key, limit, windowMs) {
    try {
      const now = Date.now();
      const [row] = await query<{ count: number; reset_at: number }>(sql`
        insert into ${rateLimitTable} (key, count, reset_at)
        values (${sha256(`${process.env.ENCRYPTION_KEY ?? "op"}:rl:${key}`)}, 1, ${now + windowMs})
        on conflict (key) do update set
          count = case when rate_limit.reset_at <= ${now} then 1 else rate_limit.count + 1 end,
          reset_at = case when rate_limit.reset_at <= ${now} then excluded.reset_at else rate_limit.reset_at end
        returning count, reset_at`);
      const count = Number(row?.count ?? 1);
      return {
        ok: count <= limit,
        remaining: Math.max(0, limit - count),
        reset: Number(row?.reset_at ?? now + windowMs),
      };
    } catch (err) {
      console.error(`[ratelimit] falling back to memory: ${(err as Error).message}`);
      return memoryHit(key, limit, windowMs);
    }
  },
};

/** The shared D1 limiter (the in-memory one is only its fallback). */
export const limiter = (): RateLimiter => d1Limiter;

/** Shared limit (see `limiter`). */
export const limit = (key: string, max: number, windowMs: number) => limiter().hit(key, max, windowMs);

/**
 * @deprecated synchronous and per process; use `await limit(...)`. Kept for callers that can't await yet.
 */
export function rateLimit(key: string, max: number, windowMs: number): RateResult {
  return memoryHit(key, max, windowMs);
}

/** Drops expired counters (scheduled). */
export async function pruneRateLimits() {
  await db()
    .delete(rateLimitTable)
    .where(lt(rateLimitTable.resetAt, new Date(Date.now() - 60_000)));
}

export { clientIp } from "@/lib/client-ip";
