import { isIP, isPrivateAddress } from "@/lib/ip";
import { lookupAll } from "./dns";

export { isPrivateAddress };

const devLoopback = (host: string) =>
  process.env.NODE_ENV !== "production" && ["localhost", "127.0.0.1", "[::1]", "::1"].includes(host);

export class SsrfError extends Error {}

export interface SafeResponse {
  status: number;
  url: string;
  headers: Headers;
  text: string;
}

/** Refuses a host that is, or resolves to, a private address. */
async function assertPublicHost(host: string) {
  if (devLoopback(host)) return;
  const bare = host.replace(/^\[|\]$/g, "");
  if (isIP(bare)) {
    if (isPrivateAddress(bare)) throw new SsrfError("That address is on a private network");
    return;
  }
  if (
    bare === "localhost" ||
    bare.endsWith(".localhost") ||
    bare.endsWith(".internal") ||
    !bare.includes(".")
  )
    throw new SsrfError("That address is on a private network");
  const ips = await lookupAll(bare).catch(() => [] as string[]);
  if (ips.length === 0) throw new SsrfError(`${host} does not resolve`);
  if (ips.some(isPrivateAddress)) throw new SsrfError(`${host} resolves to a private network address`);
}

/**
 * fetch() for user-supplied URLs: http(s) only, no credentials in the URL, every hop's host checked against
 * private networks, redirects followed by hand (each re-checked), body capped at `maxBytes`, whole request
 * bounded by `timeoutMs`. On Cloudflare Workers outbound requests leave from Cloudflare's edge, which has no
 * route into a private network, so this is defence in depth on top of the platform.
 */
export async function safeFetch(
  raw: string,
  init: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
    maxBytes?: number;
    maxRedirects?: number;
  } = {},
): Promise<SafeResponse> {
  const { maxRedirects = 3, maxBytes = 1_000_000, timeoutMs = 8000 } = init;
  const signal = AbortSignal.timeout(timeoutMs);
  let url = new URL(raw);
  let method = init.method ?? "GET";
  let body = init.body;
  for (let hop = 0; ; hop++) {
    if (url.protocol !== "http:" && url.protocol !== "https:")
      throw new SsrfError("Only http(s) URLs are allowed");
    if (url.username || url.password) throw new SsrfError("URLs with credentials are not allowed");
    await assertPublicHost(url.hostname);
    const res = await fetch(url, { method, headers: init.headers, body, redirect: "manual", signal });
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location && hop < maxRedirects) {
      await res.body?.cancel();
      url = new URL(location, url);
      if (res.status !== 307 && res.status !== 308) {
        method = "GET";
        body = undefined;
      }
      continue;
    }
    return {
      status: res.status,
      url: url.toString(),
      headers: res.headers,
      text: await readCapped(res, maxBytes),
    };
  }
}

async function readCapped(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    const take = value.subarray(0, Math.max(0, maxBytes - size));
    chunks.push(take);
    size += take.byteLength;
  }
  await reader.cancel().catch(() => {});
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
}
