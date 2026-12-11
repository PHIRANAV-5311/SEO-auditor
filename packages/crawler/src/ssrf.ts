import dns from 'node:dns/promises';
import net from 'node:net';

export class SsrfBlockedError extends Error {
  public readonly reason: string;
  public readonly target: string;

  constructor(target: string, reason: string) {
    super(`SSRF protection blocked "${target}": ${reason}`);
    this.name = 'SsrfBlockedError';
    this.target = target;
    this.reason = reason;
  }
}

export interface SsrfValidationOptions {
  allowLoopbackForTesting?: boolean;
  allowedPorts?: number[];
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
  '169.254.169.254',
  'instance-data',
]);

function ipv4ToUint32(ip: string): number {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    throw new Error(`Invalid IPv4 address: ${ip}`);
  }
  return (((parts[0]! << 24) | (parts[1]! << 16) | (parts[2]! << 8) | parts[3]!) >>> 0);
}

function inCidr4(ipNum: number, network: string, prefixLen: number): boolean {
  const netNum = ipv4ToUint32(network);
  const mask = prefixLen === 0 ? 0 : (0xffffffff << (32 - prefixLen)) >>> 0;
  return (ipNum & mask) === (netNum & mask);
}

export function isPrivateOrReservedIpv4(ip: string, allowLoopback = false): { blocked: boolean; reason?: string } {
  const ipNum = ipv4ToUint32(ip);

  if (!allowLoopback && inCidr4(ipNum, '127.0.0.0', 8)) {
    return { blocked: true, reason: 'IPv4 loopback range (127.0.0.0/8)' };
  }
  if (inCidr4(ipNum, '0.0.0.0', 8)) {
    return { blocked: true, reason: 'Unspecified IPv4 range (0.0.0.0/8)' };
  }
  if (inCidr4(ipNum, '10.0.0.0', 8)) {
    return { blocked: true, reason: 'Private RFC1918 range (10.0.0.0/8)' };
  }
  if (inCidr4(ipNum, '100.64.0.0', 10)) {
    return { blocked: true, reason: 'Carrier-grade NAT range (100.64.0.0/10)' };
  }
  if (inCidr4(ipNum, '169.254.0.0', 16)) {
    return { blocked: true, reason: 'Link-local / cloud metadata range (169.254.0.0/16)' };
  }
  if (inCidr4(ipNum, '172.16.0.0', 12)) {
    return { blocked: true, reason: 'Private RFC1918 range (172.16.0.0/12)' };
  }
  if (inCidr4(ipNum, '192.0.0.0', 24)) {
    return { blocked: true, reason: 'IETF protocol assignment range (192.0.0.0/24)' };
  }
  if (inCidr4(ipNum, '192.0.2.0', 24)) {
    return { blocked: true, reason: 'TEST-NET-1 documentation range (192.0.2.0/24)' };
  }
  if (inCidr4(ipNum, '192.168.0.0', 16)) {
    return { blocked: true, reason: 'Private RFC1918 range (192.168.0.0/16)' };
  }
  if (inCidr4(ipNum, '198.18.0.0', 15)) {
    return { blocked: true, reason: 'Benchmarking range (198.18.0.0/15)' };
  }
  if (inCidr4(ipNum, '198.51.100.0', 24)) {
    return { blocked: true, reason: 'TEST-NET-2 range (198.51.100.0/24)' };
  }
  if (inCidr4(ipNum, '203.0.113.0', 24)) {
    return { blocked: true, reason: 'TEST-NET-3 range (203.0.113.0/24)' };
  }
  if (inCidr4(ipNum, '224.0.0.0', 4)) {
    return { blocked: true, reason: 'Multicast range (224.0.0.0/4)' };
  }
  if (inCidr4(ipNum, '240.0.0.0', 4)) {
    return { blocked: true, reason: 'Reserved future-use / broadcast range (240.0.0.0/4)' };
  }

  return { blocked: false };
}

function expandIpv6(ip: string): Uint16Array {
  const zoneIdx = ip.indexOf('%');
  const clean = zoneIdx >= 0 ? ip.slice(0, zoneIdx) : ip;
  const halves = clean.split('::');
  if (halves.length > 2) {
    throw new Error(`Invalid IPv6 address: ${ip}`);
  }

  const parseSide = (side: string): number[] => {
    if (!side) return [];
    const tokens = side.split(':');
    const out: number[] = [];
    for (const tok of tokens) {
      if (tok.includes('.')) {
        const ipv4 = ipv4ToUint32(tok);
        out.push((ipv4 >>> 16) & 0xffff, ipv4 & 0xffff);
      } else {
        const val = parseInt(tok, 16);
        if (Number.isNaN(val) || val < 0 || val > 0xffff) {
          throw new Error(`Invalid IPv6 hextet: ${tok}`);
        }
        out.push(val);
      }
    }
    return out;
  };

  const left = parseSide(halves[0] ?? '');
  const right = halves.length === 2 ? parseSide(halves[1] ?? '') : [];
  const missing = 8 - (left.length + right.length);
  if (missing < 0 || (halves.length === 1 && missing !== 0)) {
    throw new Error(`Invalid IPv6 segment count: ${ip}`);
  }

  const result = new Uint16Array(8);
  let idx = 0;
  for (const v of left) result[idx++] = v;
  for (let i = 0; i < missing; i++) result[idx++] = 0;
  for (const v of right) result[idx++] = v;
  return result;
}

export function isPrivateOrReservedIpv6(ip: string, allowLoopback = false): { blocked: boolean; reason?: string } {
  const segs = expandIpv6(ip);
  const allZero = segs.every((s) => s === 0);
  if (allZero) {
    return { blocked: true, reason: 'IPv6 unspecified address (::)' };
  }

  const isLoopback = segs.slice(0, 7).every((s) => s === 0) && segs[7] === 1;
  if (isLoopback) {
    return allowLoopback ? { blocked: false } : { blocked: true, reason: 'IPv6 loopback address (::1)' };
  }

  // IPv4-mapped IPv6 ::ffff:a.b.c.d
  const isV4Mapped =
    segs[0] === 0 &&
    segs[1] === 0 &&
    segs[2] === 0 &&
    segs[3] === 0 &&
    segs[4] === 0 &&
    segs[5] === 0xffff;
  if (isV4Mapped) {
    const a = (segs[6]! >>> 8) & 0xff;
    const b = segs[6]! & 0xff;
    const c = (segs[7]! >>> 8) & 0xff;
    const d = segs[7]! & 0xff;
    return isPrivateOrReservedIpv4(`${a}.${b}.${c}.${d}`, allowLoopback);
  }

  // Unique local fc00::/7 (includes AWS fd00:ec2::254)
  if ((segs[0]! & 0xfe00) === 0xfc00) {
    return { blocked: true, reason: 'IPv6 unique local / internal range (fc00::/7)' };
  }

  // Link-local fe80::/10
  if ((segs[0]! & 0xffc0) === 0xfe80) {
    return { blocked: true, reason: 'IPv6 link-local range (fe80::/10)' };
  }

  // Multicast ff00::/8
  if ((segs[0]! & 0xff00) === 0xff00) {
    return { blocked: true, reason: 'IPv6 multicast range (ff00::/8)' };
  }

  // Documentation 2001:db8::/32
  if (segs[0] === 0x2001 && segs[1] === 0x0db8) {
    return { blocked: true, reason: 'IPv6 documentation range (2001:db8::/32)' };
  }

  // NAT64 64:ff9b::/96 -> embedded IPv4 in last 32 bits
  if (segs[0] === 0x0064 && segs[1] === 0xff9b && segs[2] === 0 && segs[3] === 0 && segs[4] === 0 && segs[5] === 0) {
    const a = (segs[6]! >>> 8) & 0xff;
    const b = segs[6]! & 0xff;
    const c = (segs[7]! >>> 8) & 0xff;
    const d = segs[7]! & 0xff;
    return isPrivateOrReservedIpv4(`${a}.${b}.${c}.${d}`, allowLoopback);
  }

  return { blocked: false };
}

export function validateIpAddress(ip: string, allowLoopback = false): { blocked: boolean; reason?: string } {
  const family = net.isIP(ip);
  if (family === 4) {
    return isPrivateOrReservedIpv4(ip, allowLoopback);
  }
  if (family === 6) {
    return isPrivateOrReservedIpv6(ip, allowLoopback);
  }
  return { blocked: true, reason: `Unrecognized IP address format: ${ip}` };
}

export interface VerifiedDestination {
  url: URL;
  hostname: string;
  port: number;
  resolvedAddress: string;
  family: 4 | 6;
}

export async function validateAndResolveUrl(
  rawUrl: string,
  options: SsrfValidationOptions = {},
): Promise<VerifiedDestination> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new SsrfBlockedError(rawUrl, 'Invalid URL syntax');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new SsrfBlockedError(rawUrl, `Disallowed scheme "${parsed.protocol}"`);
  }

  if (parsed.username || parsed.password) {
    throw new SsrfBlockedError(rawUrl, 'Credentials in URL userinfo are disallowed');
  }

  const defaultPort = parsed.protocol === 'https:' ? 443 : 80;
  const port = parsed.port ? Number(parsed.port) : defaultPort;
  const allowedPorts = options.allowedPorts ?? (options.allowLoopbackForTesting ? undefined : [80, 443]);
  if (allowedPorts && !allowedPorts.includes(port)) {
    throw new SsrfBlockedError(rawUrl, `Disallowed port ${port}`);
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname) {
    throw new SsrfBlockedError(rawUrl, 'Empty hostname');
  }

  const allowLoopback = options.allowLoopbackForTesting ?? false;
  if (!allowLoopback) {
    if (
      BLOCKED_HOSTNAMES.has(hostname) ||
      hostname.endsWith('.localhost') ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal')
    ) {
      throw new SsrfBlockedError(rawUrl, `Blocked internal/metadata hostname "${hostname}"`);
    }
  }

  const ipFamily = net.isIP(hostname);
  if (ipFamily === 4 || ipFamily === 6) {
    const check = validateIpAddress(hostname, allowLoopback);
    if (check.blocked) {
      throw new SsrfBlockedError(rawUrl, check.reason ?? 'Blocked IP literal');
    }
    return {
      url: parsed,
      hostname,
      port,
      resolvedAddress: hostname,
      family: ipFamily,
    };
  }

  // Resolve all A and AAAA records and verify EVERY returned IP against SSRF rules
  const records = await dns.lookup(hostname, { all: true, verbatim: true }).catch((err: Error) => {
    throw new SsrfBlockedError(rawUrl, `DNS resolution failed: ${err.message}`);
  });

  if (!records || records.length === 0) {
    throw new SsrfBlockedError(rawUrl, 'DNS resolution returned no addresses');
  }

  for (const rec of records) {
    const check = validateIpAddress(rec.address, allowLoopback);
    if (check.blocked) {
      throw new SsrfBlockedError(
        rawUrl,
        `DNS record for "${hostname}" resolved to blocked address ${rec.address}: ${check.reason}`,
      );
    }
  }

  const primary = records[0]!;
  return {
    url: parsed,
    hostname,
    port,
    resolvedAddress: primary.address,
    family: primary.family === 6 ? 6 : 4,
  };
}
