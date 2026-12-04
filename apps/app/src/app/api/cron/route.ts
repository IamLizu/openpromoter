import { hmacHex, safeEqual } from "@/lib/crypto";
import { runTick } from "@/server/worker";

/**
 * The background worker: called once a minute by the Cron Trigger (worker.ts `scheduled` handler). The bearer
 * token is HMAC-SHA256(ENCRYPTION_KEY, "openpromoter:cron"), which the scheduled handler derives from the same
 * secret, so nobody without the key can make the worker run.
 */
export async function POST(req: Request) {
  const key = process.env.ENCRYPTION_KEY;
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!key || !token || !safeEqual(token, hmacHex(key, "openpromoter:cron")))
    return new Response("Not found", { status: 404 });
  const result = await runTick(45_000);
  return Response.json(result);
}
