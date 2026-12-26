import type { ResourceType, TelemetryNodePageType } from '../types/audit.js';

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

/**
 * Recognizes confirmed Cloudflare email-obfuscation markup without suppressing
 * legitimate /cdn-cgi/image or other Cloudflare utility endpoints.
 */
export function isCloudflareEmailProtectionContext(params: {
  href?: string | null;
  classAttr?: string | null;
  dataCfEmail?: string | null;
  hasCfEmailChild?: boolean;
  pageHasEmailDecodeScript?: boolean;
}): boolean {
  const href = (params.href ?? '').toLowerCase();
  const classAttr = (params.classAttr ?? '').toLowerCase();
  const hasCfClass = /\b__cf_email__\b/.test(classAttr);
  const hasDataCfEmail = Boolean(params.dataCfEmail?.trim()) || Boolean(params.hasCfEmailChild);
  const isCfEmailEndpoint = /\/cdn-cgi\/l\/email-protection(?:[#?/]|$)/.test(href);

  if (isCfEmailEndpoint || hasDataCfEmail || hasCfClass) {
    return true;
  }
  if (params.pageHasEmailDecodeScript && href.includes('email-protection#')) {
    return true;
  }
  return false;
}

/**
 * Classifies a URL + optional response Content-Type into an explicit ResourceType.
 * Uses actual Content-Type first when known, falling back to URL pathname extensions.
 */
export function classifyResourceType(url: string, contentType?: string | null): ResourceType {
  if (isCloudflareEmailProtectionContext({ href: url })) {
    return 'EMAIL_OBFUSCATION';
  }

  const ct = (contentType ?? '').toLowerCase().split(';')[0]?.trim() ?? '';
  if (ct) {
    if (ct === 'text/html' || ct === 'application/xhtml+xml') return 'HTML_PAGE';
    if (ct === 'application/pdf') return 'PDF_DOCUMENT';
    if (
      ct.includes('wordprocessingml') ||
      ct.includes('spreadsheetml') ||
      ct.includes('presentationml') ||
      ct === 'application/msword' ||
      ct === 'application/vnd.ms-excel' ||
      ct === 'application/vnd.ms-powerpoint'
    ) {
      return 'OFFICE_DOCUMENT';
    }
    if (ct.startsWith('image/')) return 'IMAGE';
    if (ct === 'text/css') return 'CSS';
    if (ct.includes('javascript') || ct === 'application/ecmascript') return 'JAVASCRIPT';
    if (ct.startsWith('font/') || ct.includes('fontobject') || ct === 'application/font-woff') return 'FONT';
    if (ct.startsWith('video/')) return 'VIDEO';
    if (ct.startsWith('audio/')) return 'AUDIO';
    if (ct.includes('zip') || ct.includes('gzip') || ct.includes('x-tar') || ct.includes('rar')) return 'ARCHIVE';
    if (ct === 'application/octet-stream') return 'OTHER_BINARY';
  }

  let pathname = '';
  try {
    pathname = new URL(url).pathname.toLowerCase();
  } catch {
    pathname = url.toLowerCase().split('?')[0] ?? '';
  }

  if (/\.pdf$/.test(pathname)) return 'PDF_DOCUMENT';
  if (/\.(docx?|xlsx?|pptx?|odt|ods|rtf)$/.test(pathname)) return 'OFFICE_DOCUMENT';
  if (/\.(png|jpe?g|gif|webp|avif|svg|ico|bmp|tiff?)$/.test(pathname)) return 'IMAGE';
  if (/\.css$/.test(pathname)) return 'CSS';
  if (/\.(mjs|cjs|js)$/.test(pathname)) return 'JAVASCRIPT';
  if (/\.(woff2?|ttf|otf|eot)$/.test(pathname)) return 'FONT';
  if (/\.(mp4|webm|mov|avi|mkv)$/.test(pathname)) return 'VIDEO';
  if (/\.(mp3|wav|ogg|m4a|flac)$/.test(pathname)) return 'AUDIO';
  if (/\.(zip|tar|gz|tgz|rar|7z)$/.test(pathname)) return 'ARCHIVE';

  if (!ct) {
    // No extension or HTML extension without Content-Type yet -> candidate HTML page
    if (pathname === '' || pathname === '/' || /\.(html?|xhtml|php|aspx?|jsp)$/.test(pathname) || !/\.[a-z0-9]{2,6}$/.test(pathname)) {
      return 'HTML_PAGE';
    }
    return 'UNKNOWN';
  }

  return 'UNKNOWN';
}

export function getCrawlerIdentity(env: Record<string, string | undefined> = process.env): {
  userAgent: string;
  contactUrl: string;
} {
  const baseUrl = (env.APP_BASE_URL ?? env.FRONTEND_URL ?? 'http://localhost:3000').replace(/\/$/, '');
  const contactUrl = env.CRAWLER_CONTACT_URL?.trim() || `${baseUrl}/crawler`;
  const userAgent = env.CRAWLER_USER_AGENT?.trim() || `CERBOVANTBot/1.0 (+${contactUrl})`;
  return { userAgent, contactUrl };
}

/**
 * Classifies a crawled or discovered URL into a semantic topology node type.
 */
export function classifyTelemetryPageType(params: {
  url: string;
  seedOrigin: string;
  statusCode?: number | null;
  hasRedirect?: boolean;
  processed?: boolean;
  depth?: number;
}): TelemetryNodePageType {
  if (params.processed === false && (params.statusCode === null || params.statusCode === undefined)) {
    return 'unprocessed';
  }
  if (params.statusCode === 0 || (params.statusCode !== null && params.statusCode !== undefined && params.statusCode >= 400)) {
    return 'failed';
  }
  if (params.hasRedirect || (params.statusCode !== null && params.statusCode !== undefined && params.statusCode >= 300 && params.statusCode < 400)) {
    return 'redirect';
  }
  try {
    const parsed = new URL(params.url);
    const seed = new URL(params.seedOrigin);
    if (parsed.origin !== seed.origin) {
      return 'external';
    }
    const p = parsed.pathname.toLowerCase();
    if (p === '/' || p === '' || params.depth === 0) {
      return 'homepage';
    }
    if (/\/(blog|news|articles?|posts?|insights?|journal|stories)(\/|$)/.test(p)) {
      return 'blog';
    }
    if (/\/(categor(y|ies)|collections?|topics?|tags?|departments?|programs?|academics?)(\/|$)/.test(p)) {
      return 'category';
    }
    if (/\/(products?|services?|solutions?|shop|store|item|pricing|courses?)(\/|$)/.test(p)) {
      return 'product_service';
    }
    return 'internal';
  } catch {
    return 'internal';
  }
}

export function formatTelemetryUrlLabel(url: string, seedOrigin: string): string {
  try {
    const parsed = new URL(url);
    const seed = new URL(seedOrigin);
    if (parsed.origin === seed.origin) {
      if (parsed.pathname === '/' && !parsed.search) return 'Homepage (/)';
      const combined = `${parsed.pathname}${parsed.search}`;
      return combined.length > 44 ? `${combined.slice(0, 41)}...` : combined;
    }
    const hostPath = `${parsed.hostname}${parsed.pathname}`;
    return hostPath.length > 44 ? `${hostPath.slice(0, 41)}...` : hostPath;
  } catch {
    return url.length > 44 ? `${url.slice(0, 41)}...` : url;
  }
}
