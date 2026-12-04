/** IP parsing and range checks without node:net (Cloudflare Workers has no BlockList). */

const V4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

/** 4, 6 or 0 (not an IP), like node's net.isIP. */
export function isIP(s: string): 0 | 4 | 6 {
  if (V4.test(s)) return 4;
  return parseV6(s) ? 6 : 0;
}

function v4Bytes(s: string): number[] | null {
  return V4.test(s) ? s.split(".").map(Number) : null;
}

/** 16 bytes of an IPv6 address (with an embedded IPv4 tail allowed), or null. */
function parseV6(input: string): number[] | null {
  let s = input.replace(/^\[|\]$/g, "");
  if (!s.includes(":") || /[^0-9a-fA-F:.]/.test(s)) return null;
  let tail: number[] = [];
  const lastColon = s.lastIndexOf(":");
  if (s.slice(lastColon + 1).includes(".")) {
    const b = v4Bytes(s.slice(lastColon + 1));
    if (!b) return null;
    tail = b;
    s = `${s.slice(0, lastColon + 1)}0:0`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const groups = (h: string) => (h === "" ? [] : h.split(":"));
  const head = groups(halves[0]!);
  const rest = halves.length === 2 ? groups(halves[1]!) : [];
  const fill = 8 - head.length - rest.length;
  if (halves.length === 1 ? head.length !== 8 : fill < 1) return null;
  const all = [...head, ...Array(halves.length === 2 ? fill : 0).fill("0"), ...rest];
  const bytes: number[] = [];
  for (const g of all) {
    if (!/^[0-9a-fA-F]{1,4}$/.test(g)) return null;
    const n = Number.parseInt(g, 16);
    bytes.push(n >> 8, n & 255);
  }
  if (tail.length) bytes.splice(12, 4, ...tail);
  return bytes;
}

/** Address bytes; IPv4-mapped IPv6 (::ffff:a.b.c.d) is returned as its IPv4 bytes. */
export function ipBytes(ip: string): number[] | null {
  const addr = ip.replace(/^\[|\]$/g, "");
  const v4 = v4Bytes(addr);
  if (v4) return v4;
  const v6 = parseV6(addr);
  if (!v6) return null;
  if (v6.slice(0, 10).every((b) => b === 0) && v6[10] === 0xff && v6[11] === 0xff) return v6.slice(12);
  return v6;
}

function inCidr(bytes: number[], cidr: string): boolean {
  const [net, bitsRaw] = cidr.split("/");
  const netBytes = ipBytes(net ?? "");
  const bits = Number(bitsRaw);
  if (!netBytes || netBytes.length !== bytes.length || !Number.isInteger(bits)) return false;
  for (let i = 0; i < bits; i++) {
    const mask = 0x80 >> (i % 8);
    if ((bytes[i >> 3]! & mask) !== (netBytes[i >> 3]! & mask)) return false;
  }
  return true;
}

/** RFC 6890 special-purpose ranges a server-side fetch of a user-supplied URL must never reach. */
const PRIVATE = [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "224.0.0.0/4",
  "240.0.0.0/4",
  "::/96", // unspecified, loopback and IPv4-compatible (::a.b.c.d)
  "64:ff9b::/96",
  "100::/64",
  "2001::/32", // Teredo
  "2001:db8::/32",
  "2002::/16", // 6to4
  "fc00::/7",
  "fe80::/10",
  "ff00::/8",
];

/** True for private, loopback, link-local, multicast and reserved addresses, and for anything that isn't an IP. */
export function isPrivateAddress(ip: string): boolean {
  const bytes = ipBytes(ip);
  if (!bytes) return true;
  return PRIVATE.some((c) => inCidr(bytes, c));
}
