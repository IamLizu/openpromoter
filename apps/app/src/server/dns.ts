/**
 * DNS lookups over HTTPS (Cloudflare's resolver): Workers have no system resolver, and node:dns is not
 * something to rely on there.
 */
const TYPES = { A: 1, AAAA: 28, CNAME: 5 } as const;

export async function resolve(name: string, type: keyof typeof TYPES): Promise<string[]> {
  const res = await fetch(
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`,
    { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(5000) },
  );
  if (!res.ok) throw new Error(`DNS lookup failed for ${name}`);
  const body = (await res.json()) as { Status: number; Answer?: { type: number; data: string }[] };
  if (body.Status !== 0 && body.Status !== 3) throw new Error(`DNS lookup failed for ${name}`);
  return (body.Answer ?? []).filter((a) => a.type === TYPES[type]).map((a) => a.data);
}

/** Every A and AAAA address of a host (CNAMEs are followed by the resolver). */
export async function lookupAll(host: string): Promise<string[]> {
  const [a, aaaa] = await Promise.all([resolve(host, "A"), resolve(host, "AAAA").catch(() => [])]);
  return [...a, ...aaaa];
}

export const resolveCname = (name: string) => resolve(name, "CNAME");
