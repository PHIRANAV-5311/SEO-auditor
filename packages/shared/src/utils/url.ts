export interface NormalizedUrlResult {
  originalUrl: string;
  normalizedUrl: string;
  origin: string;
  hostname: string;
  protocol: 'http:' | 'https:';
  pathname: string;
  search: string;
}

/**
 * Normalizes a user-submitted or discovered URL while strictly preserving query parameters.
 * - Defaults bare domain inputs to https://
 * - Lowercases protocol and hostname
 * - Strips default ports (:80 for http, :443 for https)
 * - Strips URL #fragments
 * - Sorts query parameter pairs deterministically WITHOUT dropping unknown parameters
 */
export function normalizeUrlPreserveParams(rawInput: string, baseUrl?: string): NormalizedUrlResult {
  let candidate = rawInput.trim();
  if (!baseUrl && !/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  const parsed = baseUrl ? new URL(candidate, baseUrl) : new URL(candidate);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported URL scheme "${parsed.protocol}". Only http and https are allowed.`);
  }

  parsed.hash = '';
  parsed.hostname = parsed.hostname.toLowerCase();

  if ((parsed.protocol === 'http:' && parsed.port === '80') || (parsed.protocol === 'https:' && parsed.port === '443')) {
    parsed.port = '';
  }

  // Normalize empty pathname to "/"
  if (!parsed.pathname) {
    parsed.pathname = '/';
  }

  // Sort query params deterministically while preserving all keys and values
  if (parsed.search) {
    const params = Array.from(parsed.searchParams.entries());
    params.sort((a, b) => {
      if (a[0] !== b[0]) return a[0].localeCompare(b[0]);
      return a[1].localeCompare(b[1]);
    });
    const rebuilt = new URLSearchParams();
    for (const [k, v] of params) {
      rebuilt.append(k, v);
    }
    const qs = rebuilt.toString();
    parsed.search = qs ? `?${qs}` : '';
  }

  const normalizedUrl = parsed.toString();
  return {
    originalUrl: rawInput,
    normalizedUrl,
    origin: parsed.origin,
    hostname: parsed.hostname,
    protocol: parsed.protocol,
    pathname: parsed.pathname,
    search: parsed.search,
  };
}

/**
 * Extracts a registrable-domain approximation (e.g., sub.example.com -> example.com,
 * sub.example.co.uk -> example.co.uk for common multi-part ccSLDs).
 */
export function getRegistrableDomain(hostname: string): string {
  const clean = hostname.toLowerCase().replace(/\.$/, '');
  const parts = clean.split('.').filter(Boolean);
  if (parts.length <= 2) return clean;

  const multiPartSecondLevel = new Set(['co', 'com', 'org', 'net', 'gov', 'edu', 'ac']);
  const last = parts[parts.length - 1] ?? '';
  const secondLast = parts[parts.length - 2] ?? '';
  if (last.length === 2 && multiPartSecondLevel.has(secondLast) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return parts.slice(-2).join('.');
}

export function isUrlInScope(
  targetUrl: string,
  seedOrigin: string,
  policy: 'same_origin' | 'same_registrable_domain' | 'approved_subdomains',
  approvedSubdomains: string[] = [],
  includePatterns: string[] = [],
  excludePatterns: string[] = [],
): { allowed: boolean; reason?: string } {
  const target = new URL(targetUrl);
  const seed = new URL(seedOrigin);

  if (policy === 'same_origin') {
    if (target.origin !== seed.origin) {
      return { allowed: false, reason: `Origin ${target.origin} differs from seed origin ${seed.origin}` };
    }
  } else if (policy === 'same_registrable_domain') {
    const targetReg = getRegistrableDomain(target.hostname);
    const seedReg = getRegistrableDomain(seed.hostname);
    if (targetReg !== seedReg) {
      return { allowed: false, reason: `Domain ${target.hostname} is outside registrable domain ${seedReg}` };
    }
  } else if (policy === 'approved_subdomains') {
    const allowedHosts = new Set([seed.hostname.toLowerCase(), ...approvedSubdomains.map((h) => h.toLowerCase())]);
    if (!allowedHosts.has(target.hostname.toLowerCase())) {
      return { allowed: false, reason: `Hostname ${target.hostname} is not in approved subdomains` };
    }
  }

  const fullPath = `${target.pathname}${target.search}`;
  for (const pattern of excludePatterns) {
    if (!pattern) continue;
    try {
      const regex = new RegExp(pattern, 'i');
      if (regex.test(fullPath) || regex.test(targetUrl)) {
        return { allowed: false, reason: `Matched exclude pattern "${pattern}"` };
      }
    } catch {
      if (fullPath.includes(pattern)) {
        return { allowed: false, reason: `Matched exclude substring "${pattern}"` };
      }
    }
  }

  if (includePatterns.length > 0) {
    const matchedInclude = includePatterns.some((pattern) => {
      if (!pattern) return false;
      try {
        const regex = new RegExp(pattern, 'i');
        return regex.test(fullPath) || regex.test(targetUrl);
      } catch {
        return fullPath.includes(pattern);
      }
    });
    if (!matchedInclude) {
      return { allowed: false, reason: 'Did not match any include pattern' };
    }
  }

  return { allowed: true };
}
