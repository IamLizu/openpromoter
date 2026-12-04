/**
 * Production runs the worker from the Cron Trigger (see worker.ts at the app root). `next dev` has no cron,
 * so in development this pings /api/cron once a minute with the same token the scheduled handler sends.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "development") return;
  const key = process.env.ENCRYPTION_KEY;
  if (!key) return;
  const { hmacHex } = await import("./lib/crypto");
  const token = hmacHex(key, "openpromoter:cron");
  const base = process.env.APP_URL ?? "http://localhost:3000";
  const tick = () =>
    fetch(`${base}/api/cron`, { method: "POST", headers: { authorization: `Bearer ${token}` } }).catch(
      () => {},
    );
  setTimeout(tick, 10_000);
  setInterval(tick, 60_000).unref();
}
