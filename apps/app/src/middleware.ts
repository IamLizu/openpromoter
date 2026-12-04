// middleware.ts (edge runtime), not Next 16's proxy.ts: proxy always runs on Node, which OpenNext on Workers does not support yet

import { type NextRequest, NextResponse } from "next/server";
import { CLIENT_IP_HEADER, clientIp } from "./lib/client-ip";
import { subdomainRoot, subdomainSlug } from "./lib/subdomain";

/**
 * Custom domain → program slug, cached per Worker isolate. Triggers bump kv 'domains:version' whenever a
 * program's domain or slug changes (packages/db/migrations/0001_triggers.sql); each isolate polls that row at most
 * every 5s and drops its cache when it moves, so a domain change reaches every isolate within seconds. Entries
 * also expire after 5 minutes.
 */
const cache = new Map<string, { slug: string | null; home: string | null; at: number }>();
const MAX_ENTRIES = 10_000;
const TTL = 5 * 60_000;
const VERSION_EVERY = 5_000;
let version: { value: string | null; checkedAt: number } = { value: null, checkedAt: 0 };
const appHost = () => new URL(process.env.APP_URL ?? "http://localhost:3000").host;

async function db() {
  const [{ db }, schema, orm] = await Promise.all([
    import("./server/db"),
    import("@openpromoter/db"),
    import("drizzle-orm"),
  ]);
  return { db, schema, orm };
}

async function syncVersion() {
  if (Date.now() - version.checkedAt < VERSION_EVERY) return;
  version.checkedAt = Date.now();
  const { db: d, schema, orm } = await db();
  const [row] = await d()
    .select({ at: schema.kvStore.updatedAt })
    .from(schema.kvStore)
    .where(orm.eq(schema.kvStore.key, "domains:version"));
  const v = row?.at.toISOString() ?? "";
  if (version.value !== null && v !== version.value) cache.clear();
  version = { value: v, checkedAt: version.checkedAt };
}

/**
 * The program a host serves: a verified custom domain, or a free subdomain (acme.openpromoter.com). `home` is set
 * when a subdomain's program also has a verified custom domain: that domain is its one address, so we redirect.
 */
async function programFor(host: string): Promise<{ slug: string | null; home: string | null }> {
  await syncVersion().catch(() => {});
  const hit = cache.get(host);
  if (hit && Date.now() - hit.at < TTL) return hit;
  const { db: d, schema, orm } = await db();
  const sub = subdomainSlug(host);
  const [p] = await d()
    .select({
      slug: schema.program.slug,
      domain: schema.program.customDomain,
      verified: schema.program.customDomainVerifiedAt,
    })
    .from(schema.program)
    .where(
      sub
        ? orm.eq(schema.program.slug, sub)
        : orm.and(
            orm.eq(schema.program.customDomain, host),
            orm.isNotNull(schema.program.customDomainVerifiedAt),
          ),
    );
  const r = { slug: p?.slug ?? null, home: sub && p?.domain && p.verified ? p.domain : null };
  // bounded: random Host headers can't grow the map without limit
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
  cache.set(host, { ...r, at: Date.now() });
  return r;
}

/**
 * Every request carries the resolved client IP in CLIENT_IP_HEADER (client-ip.ts decides which headers to
 * believe). A value the client sent itself is overwritten, so Better Auth's limiter can't be keyed on a lie.
 */
function forwarded(req: NextRequest): Headers {
  const headers = new Headers(req.headers);
  const ip = clientIp(req);
  if (ip) headers.set(CLIENT_IP_HEADER, ip);
  else headers.delete(CLIENT_IP_HEADER);
  return headers;
}

/** Custom domains (partners.yourapp.com) and free subdomains (acme.openpromoter.com) → program page, portal and short links. */
export async function middleware(req: NextRequest) {
  const request = { headers: forwarded(req) };
  const pass = () => NextResponse.next({ request });
  const host = req.headers.get("host") ?? "";
  if (!host || host === appHost() || host.startsWith("localhost") || host.startsWith("127.0.0.1"))
    return pass();
  const name = host.split(":")[0]!.toLowerCase();
  if (!/^[a-z0-9.-]{1,253}$/.test(name)) return pass();
  const { slug, home } = await programFor(name);
  // under the subdomain root, only programs answer: a typo or a reserved name is not the app
  const root = subdomainRoot();
  if (!slug && root && name.endsWith(`.${root}`)) return new NextResponse("Not found", { status: 404 });
  if (!slug) return pass();
  const path = req.nextUrl.pathname;
  if (home) return NextResponse.redirect(new URL(path + req.nextUrl.search, `https://${home}`), 308);
  // the program lives at this domain's root: old /p/<slug>/... links land on the clean path. Built from the
  // Host header, since behind the tunnel the request URL carries the internal host.
  const own =
    path === `/p/${slug}` || path.startsWith(`/p/${slug}/`) ? path.slice(slug.length + 3) || "/" : null;
  if (own) {
    const proto =
      req.headers.get("x-forwarded-proto")?.split(",")[0] ?? req.nextUrl.protocol.replace(":", "");
    return NextResponse.redirect(new URL(own + req.nextUrl.search, `${proto}://${host}`), 307);
  }
  if (/^\/(api|_next|op\.js|favicon|login|signup|forgot|reset)/.test(path)) return pass();
  const url = req.nextUrl.clone();
  if (path === "/" || /^\/(apply|portal)(\/|$)/.test(path))
    url.pathname = `/p/${slug}${path === "/" ? "" : path}`;
  else if (/^\/[\w-]{1,64}$/.test(path)) url.pathname = `/r/${slug}/l${path}`;
  else return pass();
  return NextResponse.rewrite(url, { request });
}

export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
