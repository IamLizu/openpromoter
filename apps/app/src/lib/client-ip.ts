import { isIP } from "./ip";

/**
 * Client IP for rate limits and fraud signals.
 *
 * On Cloudflare Workers every request arrives through Cloudflare's edge, which sets `cf-connecting-ip` to the
 * connecting address and overwrites any value a client sends, so it is the only header trusted in production.
 * X-Forwarded-For is read only outside production (next dev), where nothing sets cf-connecting-ip.
 */
export function clientIp(req: Request | { headers: Headers }): string | null {
  const h = req.headers;
  const cf = h.get("cf-connecting-ip")?.trim();
  if (cf && isIP(cf)) return cf;
  if (process.env.NODE_ENV === "production") return null;
  const xff = h
    .get("x-forwarded-for")
    ?.split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const last = xff?.at(-1) ?? h.get("x-real-ip");
  return last && isIP(last) ? last : null;
}

/** Request header the proxy sets to the resolved client IP, for Better Auth's rate limiter. */
export const CLIENT_IP_HEADER = "x-op-client-ip";
