import http from 'node:http';
import https from 'node:https';
import type { LookupAddress } from 'node:dns';
import {
  getCrawlerIdentity,
  type LinkVerificationStatus,
  type StatusSource,
} from '@seo-auditor/shared';
import { SsrfBlockedError, validateAndResolveUrl, type SsrfValidationOptions } from './ssrf.js';

export interface RedirectHop {
  url: string;
  statusCode: number;
  location?: string;
}

export interface HttpFetchResult {
  requestUrl: string;
  finalUrl: string;
  httpMethod: 'GET' | 'HEAD';
  statusCode: number; // 0 when no genuine HTTP response was received
  statusSource: StatusSource;
  receivedHttpResponse: boolean;
  networkErrorCode?: string;
  errorMessage?: string;
  proxyInfo?: string;
  headers: Record<string, string>;
  bodyBuffer: Buffer;
  bodyText: string;
  contentType: string;
  responseTimeMs: number;
  byteSize: number;
  redirectChain: RedirectHop[];
  hasRedirectLoop: boolean;
}

export interface HttpFetchOptions {
  method?: 'GET' | 'HEAD';
  userAgent?: string;
  timeoutMs?: number;
  maxRedirects?: number;
  maxBytes?: number;
  maxRetries?: number;
  skipBodyOnNonText?: boolean;
  ssrfOptions?: SsrfValidationOptions;
}

function detectProxyInfo(headers: Record<string, string>): string | undefined {
  const indicators: string[] = [];
  if (headers['cf-ray']) indicators.push(`cloudflare(cf-ray:${headers['cf-ray']})`);
  if (headers['via']) indicators.push(`via:${headers['via']}`);
  if (headers['x-amz-cf-id']) indicators.push('cloudfront');
  if (headers['x-varnish']) indicators.push('varnish');
  if (headers['x-cache']) indicators.push(`x-cache:${headers['x-cache']}`);
  return indicators.length > 0 ? indicators.join('; ') : undefined;
}

function classifyNetworkFailure(err: unknown): { statusSource: StatusSource; code: string; message: string } {
  const e = err as NodeJS.ErrnoException;
  const code = String(e?.code ?? 'UNKNOWN_ERROR');
  const message = String(e?.message ?? 'Unknown transport error');

  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || /DNS/i.test(message)) {
    return { statusSource: 'DNS_FAILURE', code, message };
  }
  if (code === 'ETIMEDOUT' || code === 'ESOCKETTIMEDOUT' || /timed out/i.test(message)) {
    return { statusSource: 'CONNECTION_TIMEOUT', code, message };
  }
  if (
    code.startsWith('ERR_TLS') ||
    code.includes('CERT') ||
    /SSL|TLS|certificate/i.test(message)
  ) {
    return { statusSource: 'TLS_FAILURE', code, message };
  }
  if (
    code === 'ECONNRESET' ||
    code === 'ECONNREFUSED' ||
    code === 'EPIPE' ||
    code === 'ENETUNREACH' ||
    code === 'EHOSTUNREACH'
  ) {
    return { statusSource: 'TRANSPORT_FAILURE', code, message };
  }
  return { statusSource: 'TRANSPORT_FAILURE', code, message };
}

function parseRetryAfterMs(headerVal?: string): number | null {
  if (!headerVal) return null;
  const seconds = Number(headerVal);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(10000, seconds * 1000);
  }
  const dateMs = Date.parse(headerVal);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, Math.min(10000, dateMs - Date.now()));
  }
  return null;
}

async function singlePinnedRequest(
  targetUrl: string,
  method: 'GET' | 'HEAD',
  userAgent: string,
  timeoutMs: number,
  maxBytes: number,
  skipBodyOnNonText: boolean,
  ssrfOptions: SsrfValidationOptions,
): Promise<{
  statusCode: number;
  headers: Record<string, string>;
  bodyBuffer: Buffer;
  elapsedMs: number;
}> {
  const verified = await validateAndResolveUrl(targetUrl, ssrfOptions);
  const start = Date.now();

  return new Promise((resolve, reject) => {
    const isHttps = verified.url.protocol === 'https:';
    const mod = isHttps ? https : http;

    const req = mod.request(
      {
        protocol: verified.url.protocol,
        hostname: verified.hostname,
        port: verified.port,
        path: `${verified.url.pathname}${verified.url.search}`,
        method,
        timeout: timeoutMs,
        headers: {
          'User-Agent': userAgent,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.5',
          'Accept-Encoding': 'identity',
          Connection: 'close',
        },
        lookup: (_hostname, opts, cb) => {
          if (opts && typeof opts === 'object' && 'all' in opts && opts.all) {
            const addrs: LookupAddress[] = [{ address: verified.resolvedAddress, family: verified.family }];
            cb(null, addrs);
          } else {
            cb(null, verified.resolvedAddress, verified.family);
          }
        },
      },
      (res) => {
        const normalizedHeaders: Record<string, string> = {};
        for (const [k, v] of Object.entries(res.headers)) {
          if (Array.isArray(v)) normalizedHeaders[k.toLowerCase()] = v.join(', ');
          else if (typeof v === 'string') normalizedHeaders[k.toLowerCase()] = v;
        }

        const contentType = normalizedHeaders['content-type'] ?? '';
        const isText = /text|xml|json|javascript|html|xhtml/i.test(contentType);

        if (method === 'HEAD' || (skipBodyOnNonText && contentType && !isText)) {
          res.resume();
          resolve({
            statusCode: res.statusCode ?? 0,
            headers: normalizedHeaders,
            bodyBuffer: Buffer.alloc(0),
            elapsedMs: Date.now() - start,
          });
          return;
        }

        const chunks: Buffer[] = [];
        let received = 0;

        res.on('data', (chunk: Buffer) => {
          received += chunk.length;
          if (received > maxBytes) {
            req.destroy(new Error(`Response exceeded max size limit of ${maxBytes} bytes`));
            return;
          }
          chunks.push(chunk);
        });

        res.on('end', () => {
          resolve({
            statusCode: res.statusCode ?? 0,
            headers: normalizedHeaders,
            bodyBuffer: Buffer.concat(chunks),
            elapsedMs: Date.now() - start,
          });
        });

        res.on('error', reject);
      },
    );

    req.on('timeout', () => {
      const err = new Error(`HTTP request timed out after ${timeoutMs}ms`) as NodeJS.ErrnoException;
      err.code = 'ETIMEDOUT';
      req.destroy(err);
    });
    req.on('error', reject);
    req.end();
  });
}

async function fetchWithRetryOnce(
  url: string,
  method: 'GET' | 'HEAD',
  userAgent: string,
  timeoutMs: number,
  maxBytes: number,
  maxRetries: number,
  skipBodyOnNonText: boolean,
  ssrfOptions: SsrfValidationOptions,
) {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await singlePinnedRequest(
        url,
        method,
        userAgent,
        timeoutMs,
        maxBytes,
        skipBodyOnNonText,
        ssrfOptions,
      );
      if ((res.statusCode === 429 || res.statusCode === 503) && attempt < maxRetries) {
        const retryMs = parseRetryAfterMs(res.headers['retry-after']) ?? 250 * 2 ** attempt + Math.random() * 150;
        await new Promise((r) => setTimeout(r, retryMs));
        continue;
      }
      return res;
    } catch (err) {
      if (err instanceof SsrfBlockedError) throw err;
      lastError = err;
      if (attempt < maxRetries) {
        const backoffMs = 200 * 2 ** attempt + Math.random() * 120;
        await new Promise((r) => setTimeout(r, backoffMs));
      }
    }
  }
  throw lastError;
}

export async function safeHttpFetch(
  initialUrl: string,
  options: HttpFetchOptions = {},
): Promise<HttpFetchResult> {
  const method = options.method ?? 'GET';
  const userAgent = options.userAgent ?? getCrawlerIdentity().userAgent;
  const timeoutMs = options.timeoutMs ?? 15000;
  const maxRedirects = options.maxRedirects ?? 10;
  const maxBytes = options.maxBytes ?? 10 * 1024 * 1024;
  const maxRetries = options.maxRetries ?? 1;
  const skipBodyOnNonText = options.skipBodyOnNonText ?? false;
  const ssrfOptions = options.ssrfOptions ?? {};

  const visited = new Set<string>();
  const redirectChain: RedirectHop[] = [];
  let currentUrl = initialUrl;
  let totalTimeMs = 0;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (visited.has(currentUrl)) {
      return {
        requestUrl: initialUrl,
        finalUrl: currentUrl,
        httpMethod: method,
        statusCode: 0,
        statusSource: 'CLIENT_SYNTHETIC_ERROR',
        receivedHttpResponse: false,
        networkErrorCode: 'ERR_REDIRECT_LOOP',
        errorMessage: 'Redirect loop detected',
        headers: {},
        bodyBuffer: Buffer.alloc(0),
        bodyText: '',
        contentType: 'text/plain',
        responseTimeMs: totalTimeMs,
        byteSize: 0,
        redirectChain,
        hasRedirectLoop: true,
      };
    }
    visited.add(currentUrl);

    let res: {
      statusCode: number;
      headers: Record<string, string>;
      bodyBuffer: Buffer;
      elapsedMs: number;
    };
    try {
      res = await fetchWithRetryOnce(
        currentUrl,
        method,
        userAgent,
        timeoutMs,
        maxBytes,
        maxRetries,
        skipBodyOnNonText,
        ssrfOptions,
      );
    } catch (err) {
      if (err instanceof SsrfBlockedError) throw err;
      const failure = classifyNetworkFailure(err);
      return {
        requestUrl: initialUrl,
        finalUrl: currentUrl,
        httpMethod: method,
        statusCode: 0,
        statusSource: failure.statusSource,
        receivedHttpResponse: false,
        networkErrorCode: failure.code,
        errorMessage: failure.message,
        headers: {},
        bodyBuffer: Buffer.alloc(0),
        bodyText: '',
        contentType: 'text/plain',
        responseTimeMs: totalTimeMs,
        byteSize: 0,
        redirectChain,
        hasRedirectLoop: false,
      };
    }

    totalTimeMs += res.elapsedMs;

    const isRedirect = res.statusCode >= 300 && res.statusCode < 400 && res.headers.location;
    if (isRedirect && hop < maxRedirects) {
      const nextUrl = new URL(res.headers.location!, currentUrl).toString();
      redirectChain.push({
        url: currentUrl,
        statusCode: res.statusCode,
        location: nextUrl,
      });
      currentUrl = nextUrl;
      continue;
    }

    const contentType = res.headers['content-type'] ?? 'application/octet-stream';
    const isText = /text|xml|json|javascript|html|xhtml/i.test(contentType);
    const bodyText = isText ? res.bodyBuffer.toString('utf8') : '';
    const proxyInfo = detectProxyInfo(res.headers);

    let statusSource: StatusSource = 'ORIGIN_HTTP_RESPONSE';
    if (res.statusCode === 599) {
      statusSource = proxyInfo ? 'PROXY_HTTP_RESPONSE' : 'UNKNOWN_RESPONSE_SOURCE';
    } else if (proxyInfo && (res.statusCode === 502 || res.statusCode === 504)) {
      statusSource = 'PROXY_HTTP_RESPONSE';
    }

    return {
      requestUrl: initialUrl,
      finalUrl: currentUrl,
      httpMethod: method,
      statusCode: res.statusCode,
      statusSource,
      receivedHttpResponse: true,
      proxyInfo,
      headers: res.headers,
      bodyBuffer: res.bodyBuffer,
      bodyText,
      contentType,
      responseTimeMs: totalTimeMs,
      byteSize: res.bodyBuffer.byteLength,
      redirectChain,
      hasRedirectLoop: false,
    };
  }

  return {
    requestUrl: initialUrl,
    finalUrl: currentUrl,
    httpMethod: method,
    statusCode: 0,
    statusSource: 'CLIENT_SYNTHETIC_ERROR',
    receivedHttpResponse: false,
    networkErrorCode: 'ERR_TOO_MANY_REDIRECTS',
    errorMessage: `Exceeded ${maxRedirects} redirects`,
    headers: {},
    bodyBuffer: Buffer.alloc(0),
    bodyText: '',
    contentType: 'text/plain',
    responseTimeMs: totalTimeMs,
    byteSize: 0,
    redirectChain,
    hasRedirectLoop: false,
  };
}

/**
 * Classifies an HTTP fetch outcome into a LinkVerificationStatus.
 * Supports HEAD-first with automatic GET fallback when HEAD returns 405, 501, or 403.
 */
export async function verifyDestinationHeadFirst(
  targetUrl: string,
  options: HttpFetchOptions = {},
): Promise<{ fetchResult: HttpFetchResult; verificationStatus: LinkVerificationStatus }> {
  let res = await safeHttpFetch(targetUrl, {
    ...options,
    method: 'HEAD',
    skipBodyOnNonText: true,
  });

  if (
    !res.receivedHttpResponse ||
    res.statusCode === 405 ||
    res.statusCode === 501 ||
    res.statusCode === 403 ||
    res.statusCode === 400
  ) {
    res = await safeHttpFetch(targetUrl, {
      ...options,
      method: 'GET',
      skipBodyOnNonText: true,
    });
  }

  return {
    fetchResult: res,
    verificationStatus: classifyVerificationStatus(res),
  };
}

export function classifyVerificationStatus(res: HttpFetchResult): LinkVerificationStatus {
  if (!res.receivedHttpResponse || res.statusCode === 0) {
    return 'NETWORK_UNVERIFIED';
  }
  if (res.statusCode === 599) {
    return 'NETWORK_UNVERIFIED';
  }
  if (res.statusCode >= 200 && res.statusCode < 300) {
    return res.redirectChain.length > 0 ? 'REDIRECTED_VALID' : 'VALID_DESTINATION';
  }
  if (res.statusCode === 404) return 'CONFIRMED_BROKEN_404';
  if (res.statusCode === 410) return 'CONFIRMED_GONE_410';
  if (res.statusCode === 403 || res.statusCode === 401) return 'ACCESS_RESTRICTED';
  if (res.statusCode === 429) return 'RATE_LIMITED';
  if (res.statusCode >= 500 && res.statusCode < 599) return 'CONFIRMED_SERVER_FAILURE';
  return 'UNKNOWN';
}
