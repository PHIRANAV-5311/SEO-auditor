import http from 'node:http';
import https from 'node:https';
import type { LookupAddress } from 'node:dns';
import { validateAndResolveUrl, type SsrfValidationOptions } from './ssrf.js';

export interface RedirectHop {
  url: string;
  statusCode: number;
  location?: string;
}

export interface HttpFetchResult {
  requestUrl: string;
  finalUrl: string;
  statusCode: number;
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
  userAgent?: string;
  timeoutMs?: number;
  maxRedirects?: number;
  maxBytes?: number;
  ssrfOptions?: SsrfValidationOptions;
}

const DEFAULT_USER_AGENT =
  process.env.CRAWLER_USER_AGENT ?? 'SEOAuditorBot/1.0 (+https://seoauditor.example.com/crawler)';

async function singlePinnedRequest(
  targetUrl: string,
  userAgent: string,
  timeoutMs: number,
  maxBytes: number,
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
        method: 'GET',
        timeout: timeoutMs,
        headers: {
          'User-Agent': userAgent,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.5',
          'Accept-Encoding': 'identity',
          Connection: 'close',
        },
        // Pin DNS lookup to the SSRF-verified IP to prevent DNS rebinding TOCTOU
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
          const normalizedHeaders: Record<string, string> = {};
          for (const [k, v] of Object.entries(res.headers)) {
            if (Array.isArray(v)) normalizedHeaders[k.toLowerCase()] = v.join(', ');
            else if (typeof v === 'string') normalizedHeaders[k.toLowerCase()] = v;
          }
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
      req.destroy(new Error(`HTTP request timed out after ${timeoutMs}ms`));
    });
    req.on('error', reject);
    req.end();
  });
}

export async function safeHttpFetch(
  initialUrl: string,
  options: HttpFetchOptions = {},
): Promise<HttpFetchResult> {
  const userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
  const timeoutMs = options.timeoutMs ?? 15000;
  const maxRedirects = options.maxRedirects ?? 10;
  const maxBytes = options.maxBytes ?? 10 * 1024 * 1024;
  const ssrfOptions = options.ssrfOptions ?? {};

  const visited = new Set<string>();
  const redirectChain: RedirectHop[] = [];
  let currentUrl = initialUrl;
  let totalTimeMs = 0;
  let hasRedirectLoop = false;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (visited.has(currentUrl)) {
      hasRedirectLoop = true;
      return {
        requestUrl: initialUrl,
        finalUrl: currentUrl,
        statusCode: 310,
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

    const res = await singlePinnedRequest(currentUrl, userAgent, timeoutMs, maxBytes, ssrfOptions);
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

    return {
      requestUrl: initialUrl,
      finalUrl: currentUrl,
      statusCode: res.statusCode,
      headers: res.headers,
      bodyBuffer: res.bodyBuffer,
      bodyText,
      contentType,
      responseTimeMs: totalTimeMs,
      byteSize: res.bodyBuffer.byteLength,
      redirectChain,
      hasRedirectLoop,
    };
  }

  return {
    requestUrl: initialUrl,
    finalUrl: currentUrl,
    statusCode: 310,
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
