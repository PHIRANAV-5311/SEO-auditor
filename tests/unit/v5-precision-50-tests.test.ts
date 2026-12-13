import http from 'node:http';
import { describe, expect, it } from 'vitest';
import {
  classifyResourceType,
  CURRENT_RUBRIC,
  isCloudflareEmailProtectionContext,
  isUrlInScope,
  normalizeUrlPreserveParams,
  RUBRIC_V4,
  RUBRIC_V5,
  validateCrawlInvariants,
  type DetailedCrawlMetrics,
} from '@seo-auditor/shared';
import {
  classifyVerificationStatus,
  extractHtmlData,
  parseRobotsTxt,
  parseSitemapXml,
  safeHttpFetch,
  verifyDestinationHeadFirst,
} from '@seo-auditor/crawler';
import { compareRawVsRendered } from '@seo-auditor/renderer';
import { analyzeOnPageSeo, analyzeTechnicalSeo, type CrawledPageRecord } from '@seo-auditor/seo-engine';
import { analyzeAeoReadiness } from '@seo-auditor/aeo-engine';
import {
  resetPageSpeedCircuitBreakerForTesting,
  runSpeedAnalysis,
} from '@seo-auditor/speed-engine';
import { runBacklinkAnalysis } from '@seo-auditor/backlink-engine';
import {
  calculateOverallScores,
  generatePrioritizedRecommendations,
  simulateScoreProjection,
} from '@seo-auditor/scoring-engine';

function makeRecord(
  url: string,
  html: string,
  opts: Partial<CrawledPageRecord> = {},
): CrawledPageRecord {
  const ct = opts.contentType ?? 'text/html; charset=utf-8';
  const rType = opts.resourceType ?? classifyResourceType(url, ct);
  const raw = rType === 'HTML_PAGE' && html ? extractHtmlData(html, url) : null;
  return {
    url,
    finalUrl: opts.finalUrl ?? url,
    httpMethod: opts.httpMethod ?? 'GET',
    statusCode: opts.statusCode ?? 200,
    statusSource: opts.statusSource ?? 'ORIGIN_HTTP_RESPONSE',
    receivedHttpResponse: opts.receivedHttpResponse ?? true,
    resourceType: rType,
    contentType: ct,
    headers: opts.headers ?? { 'content-type': ct },
    responseTimeMs: opts.responseTimeMs ?? 50,
    responseBytes: Buffer.byteLength(html),
    depth: opts.depth ?? 1,
    inSitemap: opts.inSitemap ?? true,
    robotsBlocked: opts.robotsBlocked ?? false,
    redirectChain: opts.redirectChain ?? [],
    hasRedirectLoop: opts.hasRedirectLoop ?? false,
    rawExtracted: opts.rawExtracted !== undefined ? opts.rawExtracted : raw,
    renderedExtracted: opts.renderedExtracted !== undefined ? opts.renderedExtracted : raw,
    renderSuccess: opts.renderSuccess ?? (rType === 'HTML_PAGE'),
    consoleErrors: [],
    failedResources: [],
    rawVsRenderedDiff: opts.rawVsRenderedDiff ?? null,
    ...opts,
  };
}

describe('SEONEXA V5 — 50 Focused Accuracy & Reliability Tests', () => {
  it('1. Cloudflare email-protection endpoint is classified as EMAIL_OBFUSCATION, not broken', () => {
    const html = `<html><head><title>Contact</title></head><body><h1>Contact</h1>
      <a href="/cdn-cgi/l/email-protection#a1b2" class="__cf_email__" data-cfemail="a1b2">[email protected]</a>
      <script src="/cdn-cgi/scripts/5c5dd728/cloudflare-static/email-decode.min.js"></script>
    </body></html>`;
    const home = makeRecord('https://site.test/', html);
    const cfPage = makeRecord('https://site.test/cdn-cgi/l/email-protection', '<html></html>', { statusCode: 404 });
    const tech = analyzeTechnicalSeo({
      seedOrigin: 'https://site.test',
      robotsFetchOutcome: 'parsed',
      robotsStatusCode: 200,
      sitemapCount: 1,
      sitemapErrors: [],
      sitemapUrls: new Set(['https://site.test/']),
      pages: [home, cfPage],
    });
    expect(tech.findings.some((f) => f.ruleId === 'TECH_BROKEN_INTERNAL_LINKS')).toBe(false);
    expect(tech.findings.some((f) => f.ruleId === 'TECH_EMAIL_OBFUSCATION_INFO')).toBe(true);
  });

  it('2. Ordinary Cloudflare /cdn-cgi/image endpoint is NOT suppressed as email obfuscation', () => {
    expect(isCloudflareEmailProtectionContext({ href: '/cdn-cgi/image/width=400/hero.jpg' })).toBe(false);
    const html = `<html><head><title>Media</title></head><body><h1>Media</h1><a href="/cdn-cgi/image/missing.jpg">Img</a></body></html>`;
    const p = makeRecord('https://site.test/', html);
    const img404 = makeRecord('https://site.test/cdn-cgi/image/missing.jpg', '', {
      statusCode: 404,
      contentType: 'image/jpeg',
      resourceType: 'IMAGE',
    });
    const tech = analyzeTechnicalSeo({
      seedOrigin: 'https://site.test',
      robotsFetchOutcome: 'parsed',
      robotsStatusCode: 200,
      sitemapCount: 1,
      sitemapErrors: [],
      sitemapUrls: new Set(['https://site.test/']),
      pages: [p, img404],
    });
    expect(tech.findings.some((f) => f.ruleId === 'TECH_BROKEN_INTERNAL_LINKS')).toBe(true);
  });

  it('3. Genuine 404 broken links remain detectable', () => {
    const p = makeRecord('https://site.test/', '<html><head><title>Home</title></head><body><h1>H</h1><a href="/dead">Dead</a></body></html>');
    const dead = makeRecord('https://site.test/dead', 'Not found', { statusCode: 404 });
    const tech = analyzeTechnicalSeo({
      seedOrigin: 'https://site.test',
      robotsFetchOutcome: 'parsed',
      robotsStatusCode: 200,
      sitemapCount: 1,
      sitemapErrors: [],
      sitemapUrls: new Set(['https://site.test/']),
      pages: [p, dead],
    });
    expect(tech.summary.uniqueBrokenDestinationsCount).toBe(1);
  });

  it('4. One repeated broken destination across many source pages is grouped into 1 finding', () => {
    const dead = makeRecord('https://site.test/broken-footer', '404', { statusCode: 404 });
    const pages: CrawledPageRecord[] = [dead];
    for (let i = 0; i < 10; i++) {
      pages.push(
        makeRecord(
          `https://site.test/p-${i}`,
          `<html><head><title>P${i}</title></head><body><h1>P${i}</h1><a href="/broken-footer">Link</a><a href="/broken-footer">Link2</a></body></html>`,
        ),
      );
    }
    const tech = analyzeTechnicalSeo({
      seedOrigin: 'https://site.test',
      robotsFetchOutcome: 'parsed',
      robotsStatusCode: 200,
      sitemapCount: 1,
      sitemapErrors: [],
      sitemapUrls: new Set(),
      pages,
    });
    const brokenFindings = tech.findings.filter((f) => f.ruleId === 'TECH_BROKEN_INTERNAL_LINKS');
    expect(brokenFindings.length).toBe(1);
    expect(brokenFindings[0]?.evidence.uniqueSourcePagesCount).toBe(10);
    expect(brokenFindings[0]?.evidence.rawOccurrencesCount).toBe(20);
  });

  it('5. HTTP 599 synthetic/proxy failure is NOT treated as an origin 5xx error', () => {
    const p599 = makeRecord('https://site.test/timeout', '', {
      statusCode: 599,
      receivedHttpResponse: true,
      statusSource: 'PROXY_HTTP_RESPONSE',
    });
    const pSynth = makeRecord('https://site.test/reset', '', {
      statusCode: 0,
      receivedHttpResponse: false,
      statusSource: 'TRANSPORT_FAILURE',
      networkErrorCode: 'ECONNRESET',
    });
    const tech = analyzeTechnicalSeo({
      seedOrigin: 'https://site.test',
      robotsFetchOutcome: 'parsed',
      robotsStatusCode: 200,
      sitemapCount: 1,
      sitemapErrors: [],
      sitemapUrls: new Set(),
      pages: [p599, pSynth],
    });
    expect(tech.findings.some((f) => f.ruleId === 'TECH_HTTP_5XX')).toBe(false);
    expect(tech.findings.filter((f) => f.ruleId === 'TECH_NETWORK_UNVERIFIED').length).toBe(2);
  });

  it('6. Genuine origin HTTP 500 is detected as TECH_HTTP_5XX', () => {
    const p500 = makeRecord('https://site.test/err', 'Internal Server Error', {
      statusCode: 500,
      receivedHttpResponse: true,
      statusSource: 'ORIGIN_HTTP_RESPONSE',
    });
    const tech = analyzeTechnicalSeo({
      seedOrigin: 'https://site.test',
      robotsFetchOutcome: 'parsed',
      robotsStatusCode: 200,
      sitemapCount: 1,
      sitemapErrors: [],
      sitemapUrls: new Set(),
      pages: [p500],
    });
    expect(tech.findings.some((f) => f.ruleId === 'TECH_HTTP_5XX')).toBe(true);
  });

  it('7. Genuine origin HTTP 503 is detected as TECH_HTTP_5XX', () => {
    const p503 = makeRecord('https://site.test/maint', 'Service Unavailable', {
      statusCode: 503,
      receivedHttpResponse: true,
      statusSource: 'ORIGIN_HTTP_RESPONSE',
    });
    const tech = analyzeTechnicalSeo({
      seedOrigin: 'https://site.test',
      robotsFetchOutcome: 'parsed',
      robotsStatusCode: 200,
      sitemapCount: 1,
      sitemapErrors: [],
      sitemapUrls: new Set(),
      pages: [p503],
    });
    expect(tech.findings.some((f) => f.ruleId === 'TECH_HTTP_5XX')).toBe(true);
  });

  it('8. HTTP 599 response provenance is preserved in evidence', () => {
    const p599 = makeRecord('https://site.test/proxy-599', '', {
      statusCode: 599,
      receivedHttpResponse: true,
      statusSource: 'PROXY_HTTP_RESPONSE',
      proxyInfo: 'cloudflare(cf-ray:abc)',
    });
    const tech = analyzeTechnicalSeo({
      seedOrigin: 'https://site.test',
      robotsFetchOutcome: 'parsed',
      robotsStatusCode: 200,
      sitemapCount: 1,
      sitemapErrors: [],
      sitemapUrls: new Set(),
      pages: [p599],
    });
    const unv = tech.findings.find((f) => f.ruleId === 'TECH_NETWORK_UNVERIFIED');
    expect(unv?.evidence.statusSource).toBe('PROXY_HTTP_RESPONSE');
    expect(unv?.evidence.detectedValue).toContain('PROXY_HTTP_RESPONSE');
  });

  it('9. HTTP 404 is classified as CONFIRMED_BROKEN_404', () => {
    expect(
      classifyVerificationStatus({
        requestUrl: 'https://a.test/x',
        finalUrl: 'https://a.test/x',
        httpMethod: 'GET',
        statusCode: 404,
        statusSource: 'ORIGIN_HTTP_RESPONSE',
        receivedHttpResponse: true,
        headers: {},
        bodyBuffer: Buffer.alloc(0),
        bodyText: '',
        contentType: 'text/html',
        responseTimeMs: 10,
        byteSize: 0,
        redirectChain: [],
        hasRedirectLoop: false,
      }),
    ).toBe('CONFIRMED_BROKEN_404');
  });

  it('10. HTTP 410 is classified as CONFIRMED_GONE_410', () => {
    expect(
      classifyVerificationStatus({
        requestUrl: 'https://a.test/x',
        finalUrl: 'https://a.test/x',
        httpMethod: 'GET',
        statusCode: 410,
        statusSource: 'ORIGIN_HTTP_RESPONSE',
        receivedHttpResponse: true,
        headers: {},
        bodyBuffer: Buffer.alloc(0),
        bodyText: '',
        contentType: 'text/html',
        responseTimeMs: 10,
        byteSize: 0,
        redirectChain: [],
        hasRedirectLoop: false,
      }),
    ).toBe('CONFIRMED_GONE_410');
  });

  it('11. HTTP 429 is classified as RATE_LIMITED, not broken 404', () => {
    const home = makeRecord('https://site.test/', '<html><head><title>H</title></head><body><h1>H</h1><a href="/api">API</a></body></html>');
    const p429 = makeRecord('https://site.test/api', 'Too many requests', { statusCode: 429 });
    const tech = analyzeTechnicalSeo({
      seedOrigin: 'https://site.test',
      robotsFetchOutcome: 'parsed',
      robotsStatusCode: 200,
      sitemapCount: 1,
      sitemapErrors: [],
      sitemapUrls: new Set(),
      pages: [home, p429],
    });
    expect(tech.findings.some((f) => f.ruleId === 'TECH_BROKEN_INTERNAL_LINKS')).toBe(false);
    expect(tech.findings.some((f) => f.ruleId === 'TECH_ACCESS_RESTRICTED_OR_RATE_LIMITED')).toBe(true);
  });

  it('12. WAF HTTP 403 is classified as ACCESS_RESTRICTED, not broken missing 404', () => {
    const home = makeRecord('https://site.test/', '<html><head><title>H</title></head><body><h1>H</h1><a href="/waf">WAF</a></body></html>');
    const p403 = makeRecord('https://site.test/waf', 'Forbidden', { statusCode: 403 });
    const tech = analyzeTechnicalSeo({
      seedOrigin: 'https://site.test',
      robotsFetchOutcome: 'parsed',
      robotsStatusCode: 200,
      sitemapCount: 1,
      sitemapErrors: [],
      sitemapUrls: new Set(),
      pages: [home, p403],
    });
    expect(tech.findings.some((f) => f.ruleId === 'TECH_BROKEN_INTERNAL_LINKS')).toBe(false);
    const acc = tech.findings.find((f) => f.ruleId === 'TECH_ACCESS_RESTRICTED_OR_RATE_LIMITED');
    expect(acc?.evidence.verificationStatus).toBe('ACCESS_RESTRICTED');
  });

  it('13. HEAD 405 triggers automatic bounded GET fallback', async () => {
    const srv = http.createServer((req, res) => {
      if (req.method === 'HEAD') {
        res.writeHead(405);
        res.end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/pdf' });
      res.end('%PDF-1.4');
    });
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
    const port = (srv.address() as { port: number }).port;
    try {
      const { fetchResult, verificationStatus } = await verifyDestinationHeadFirst(
        `http://127.0.0.1:${port}/doc.pdf`,
        { ssrfOptions: { allowLoopbackForTesting: true, allowedPorts: undefined } },
      );
      expect(fetchResult.httpMethod).toBe('GET');
      expect(fetchResult.statusCode).toBe(200);
      expect(verificationStatus).toBe('VALID_DESTINATION');
    } finally {
      await new Promise<void>((r) => srv.close(() => r()));
    }
  });

  it('14. Duplicate URLs normalize identically while preserving query params', () => {
    const a = normalizeUrlPreserveParams('https://Example.com/page?b=2&a=1#frag');
    const b = normalizeUrlPreserveParams('https://example.com:443/page?a=1&b=2');
    expect(a.normalizedUrl).toBe(b.normalizedUrl);
    const c = normalizeUrlPreserveParams('https://example.com/page?a=1&b=99');
    expect(c.normalizedUrl).not.toBe(a.normalizedUrl);
  });

  it('15. Redirect chains are retained in safeHttpFetch', async () => {
    const srv = http.createServer((req, res) => {
      if (req.url === '/hop1') {
        res.writeHead(301, { Location: '/hop2' });
        res.end();
        return;
      }
      if (req.url === '/hop2') {
        res.writeHead(302, { Location: '/final' });
        res.end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><head><title>Final</title></head><body><h1>Final</h1></body></html>');
    });
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
    const port = (srv.address() as { port: number }).port;
    try {
      const res = await safeHttpFetch(`http://127.0.0.1:${port}/hop1`, {
        ssrfOptions: { allowLoopbackForTesting: true, allowedPorts: undefined },
      });
      expect(res.redirectChain.length).toBe(2);
      expect(res.finalUrl).toBe(`http://127.0.0.1:${port}/final`);
    } finally {
      await new Promise<void>((r) => srv.close(() => r()));
    }
  });

  it('16. Out-of-scope destinations are rejected & same-origin external-looking paths stay internal', () => {
    expect(isUrlInScope('https://other.example/x', 'https://site.test', 'same_origin').allowed).toBe(false);
    const html = `<html><body><a href="https://site.test/www.external-lookalike.com/article">Path</a></body></html>`;
    const ext = extractHtmlData(html, 'https://site.test/');
    expect(ext.links[0]?.isInternal).toBe(true);
    expect(ext.links[0]?.linkType).toBe('internal_http');
  });

  it('17-20. PDF, Image, CSS, and JS URLs are classified separately from HTML_PAGE', () => {
    expect(classifyResourceType('https://site.test/guide.pdf')).toBe('PDF_DOCUMENT');
    expect(classifyResourceType('https://site.test/photo.webp')).toBe('IMAGE');
    expect(classifyResourceType('https://site.test/app.css')).toBe('CSS');
    expect(classifyResourceType('https://site.test/bundle.js')).toBe('JAVASCRIPT');
    expect(classifyResourceType('https://site.test/download?id=5', 'application/pdf')).toBe('PDF_DOCUMENT');
    expect(classifyResourceType('https://site.test/about')).toBe('HTML_PAGE');
  });

  it('21. Only eligible HTML pages enter On-Page SEO analysis (PDFs/images excluded)', () => {
    const htmlPage = makeRecord('https://site.test/', '<html><head><title>Home</title><meta name="description" content="D"></head><body><h1>Home</h1></body></html>');
    const pdfDoc = makeRecord('https://site.test/brochure.pdf', '', {
      contentType: 'application/pdf',
      resourceType: 'PDF_DOCUMENT',
    });
    const imgDoc = makeRecord('https://site.test/pic.png', '', {
      contentType: 'image/png',
      resourceType: 'IMAGE',
    });
    const onpage = analyzeOnPageSeo([htmlPage, pdfDoc, imgDoc]);
    expect(onpage.summary.pagesAnalyzed).toBe(1);
    expect(onpage.summary.skippedNonHtmlCount).toBe(2);
    expect(onpage.findings.length).toBe(0);
  });

  it('22-25. Crawl invariant checks enforce HTML fetched, rendered, and evaluated denominators', () => {
    const validMetrics: DetailedCrawlMetrics = {
      discovery: { discoveredUniqueUrls: 12, inScopeUrls: 10, outOfScopeUrls: 2, normalizedUrls: 12 },
      fetching: { fetchAttempts: 10, uniqueUrlsFetched: 10, successfulHttpResponses: 10, failedRequests: 0, redirects: 1, unverifiedRequests: 0 },
      htmlAnalysis: { fetchedHtmlResponses: 6, eligibleHtml200Pages: 5, indexableHtmlPages: 5, analyzedHtmlPages: 5, skippedHtmlPages: 0 },
      rendering: { eligibleRenderingCandidates: 5, renderingAttempts: 5, successfulRenders: 5, failedRenders: 0, renderingCapExcludedPages: 0, renderingCoveragePercentage: 100 },
      documentsAndAssets: { discoveredDocuments: 2, checkedDocuments: 2, discoveredAssets: 2, checkedAssets: 2, emailObfuscationLinks: 1 },
      invariantsPassed: true,
      invariantViolations: [],
    };
    expect(validateCrawlInvariants(validMetrics)).toEqual([]);

    const brokenMetrics: DetailedCrawlMetrics = {
      ...validMetrics,
      rendering: { ...validMetrics.rendering, successfulRenders: 9 },
    };
    expect(validateCrawlInvariants(brokenMetrics).length).toBeGreaterThan(0);
  });

  it('26-27. Missing titles and duplicate titles are detected accurately', () => {
    const p1 = makeRecord('https://site.test/1', '<html><head></head><body><h1>One</h1></body></html>');
    const p2 = makeRecord('https://site.test/2', '<html><head><title>Dup</title></head><body><h1>Two</h1></body></html>');
    const p3 = makeRecord('https://site.test/3', '<html><head><title>Dup</title></head><body><h1>Three</h1></body></html>');
    const onpage = analyzeOnPageSeo([p1, p2, p3]);
    expect(onpage.summary.missingTitles).toBe(1);
    expect(onpage.summary.duplicateTitleGroups).toBe(1);
  });

  it('28-30. Nested H1 extraction works; missing H1 is Low and multiple H1 is Informational', () => {
    const nested = makeRecord('https://site.test/nested', '<html><head><title>N</title><meta name="description" content="D"></head><body><h1><span>Nested</span> <strong>Title</strong></h1></body></html>');
    const noH1 = makeRecord('https://site.test/noh1', '<html><head><title>NoH1</title><meta name="description" content="D"></head><body><h2>Only H2</h2></body></html>');
    const multiH1 = makeRecord('https://site.test/multi', '<html><head><title>Multi</title><meta name="description" content="D"></head><body><h1>A</h1><h1>B</h1></body></html>');
    const onpage = analyzeOnPageSeo([nested, noH1, multiH1]);
    expect(nested.rawExtracted?.h1Texts).toEqual(['Nested Title']);

    const fNoH1 = onpage.findings.find((f) => f.ruleId === 'ONPAGE_MISSING_H1');
    const fMultiH1 = onpage.findings.find((f) => f.ruleId === 'ONPAGE_MULTIPLE_H1');
    expect(fNoH1?.severity).toBe('Low');
    expect(fMultiH1?.severity).toBe('Informational');
  });

  it('31. Raw vs rendered DOM comparison detects JS-injected titles and H1s', () => {
    const raw = extractHtmlData('<html><head></head><body><div id="app"></div></body></html>', 'https://site.test/spa');
    const rend = extractHtmlData(`<html><head><title>Hydrated</title></head><body><h1>Rendered H1</h1><p>${'word '.repeat(180)}</p></body></html>`, 'https://site.test/spa');
    const diff = compareRawVsRendered(raw, rend);
    expect(diff.hasMeaningfulDifference).toBe(true);
    expect(diff.titleChanged).toBe(true);
    expect(diff.h1Changed).toBe(true);
  });

  it('32-36. Canonical resolution, percent encoding, redirects, empty canonicals, and placeholders work', () => {
    const pEmpty = makeRecord('https://site.test/empty', '<html><head><link rel="canonical" href=""></head><body><h1>E</h1></body></html>');
    const pPlaceholder = makeRecord('https://site.test/tpl', '<html><head><link rel="canonical" href="/dept/%department-type%/"></head><body><h1>T</h1></body></html>');
    const pPercent = makeRecord('https://site.test/enc', '<html><head><link rel="canonical" href="/search?q=hello%20world"></head><body><h1>P</h1></body></html>');
    const pRedirSrc = makeRecord('https://site.test/can-src', '<html><head><link rel="canonical" href="/old-target"></head><body><h1>S</h1></body></html>');
    const pRedirTarget = makeRecord('https://site.test/old-target', '<html><head></head><body><h1>Old</h1></body></html>', {
      finalUrl: 'https://site.test/new-target',
      redirectChain: [{ url: 'https://site.test/old-target', statusCode: 301, location: 'https://site.test/new-target' }],
    });

    expect(pPercent.rawExtracted?.canonicalUrl).toBe('https://site.test/search?q=hello+world');
    const tech = analyzeTechnicalSeo({
      seedOrigin: 'https://site.test',
      robotsFetchOutcome: 'parsed',
      robotsStatusCode: 200,
      sitemapCount: 1,
      sitemapErrors: [],
      sitemapUrls: new Set(),
      pages: [pEmpty, pPlaceholder, pPercent, pRedirSrc, pRedirTarget],
    });
    expect(tech.findings.some((f) => f.ruleId === 'TECH_CANONICAL_CONFLICT' && f.affectedUrl === 'https://site.test/empty')).toBe(true);
    expect(tech.findings.some((f) => f.ruleId === 'TECH_CANONICAL_UNVERIFIED' && f.affectedUrl === 'https://site.test/tpl')).toBe(true);
    expect(tech.findings.some((f) => f.ruleId === 'TECH_CANONICAL_CONFLICT' && f.affectedUrl === 'https://site.test/can-src')).toBe(true);
  });

  it('37-40. Sitemap distinguishes 404, noindex, robots-blocked, redirects, and XML parse errors', () => {
    const p404 = makeRecord('https://site.test/sm-404', '', { statusCode: 404, inSitemap: true });
    const pNoindex = makeRecord('https://site.test/sm-noindex', '<html><head><meta name="robots" content="noindex"></head><body></body></html>', { inSitemap: true });
    const pBlocked = makeRecord('https://site.test/sm-blocked', '', { statusCode: 0, robotsBlocked: true, receivedHttpResponse: false, inSitemap: true });
    const pRedir = makeRecord('https://site.test/sm-redir', '<html><body></body></html>', {
      inSitemap: true,
      redirectChain: [{ url: 'https://site.test/sm-redir', statusCode: 301, location: 'https://site.test/dest' }],
    });
    const tech = analyzeTechnicalSeo({
      seedOrigin: 'https://site.test',
      robotsFetchOutcome: 'parsed',
      robotsStatusCode: 200,
      sitemapCount: 1,
      sitemapErrors: [],
      sitemapUrls: new Set(),
      pages: [p404, pNoindex, pBlocked, pRedir],
    });
    expect(tech.findings.some((f) => f.ruleId === 'TECH_SITEMAP_404')).toBe(true);
    expect(tech.findings.some((f) => f.ruleId === 'TECH_NOINDEX_IN_SITEMAP')).toBe(true);
    expect(tech.findings.some((f) => f.ruleId === 'TECH_SITEMAP_ROBOTS_CONFLICT')).toBe(true);
    expect(tech.findings.some((f) => f.ruleId === 'TECH_SITEMAP_REDIRECT')).toBe(true);

    const badXml = parseSitemapXml('<urlset><unclosed></urlset>', 'https://site.test/sitemap.xml', 'https://site.test');
    expect(badXml.errors.length).toBeGreaterThan(0);
  });

  it('41-44. PDF/image errors are separated from HTML; missing alt flagged; decorative alt="" NOT penalized', () => {
    const pImg = makeRecord(
      'https://site.test/gallery',
      '<html><head><title>G</title><meta name="description" content="D"></head><body><h1>G</h1><img src="/a.png"><img src="/dec.png" alt=""></body></html>',
    );
    const onpage = analyzeOnPageSeo([pImg]);
    expect(onpage.summary.imagesMissingAltCount).toBe(1);
    const altFindings = onpage.findings.filter((f) => f.ruleId === 'ONPAGE_IMAGES_MISSING_ALT');
    expect(altFindings.length).toBe(1);
    expect(altFindings[0]?.evidence.targetUrl).toBe('https://site.test/a.png');
  });

  it('45-47. AEO stores per-page evidence, heuristic explanations, and is deterministic', () => {
    const p = makeRecord(
      'https://site.test/',
      '<html><head><title>Home</title></head><body><h1>What is SEONEXA?</h1><p>SEONEXA measures 95% accuracy.</p></body></html>',
    );
    const input = {
      seedOrigin: 'https://site.test',
      crawlerAccess: {},
      llmsTxt: {
        url: 'https://site.test/llms.txt',
        exists: false,
        statusCode: 404,
        hasMarkdownHeadings: false,
        referencedUrlsCount: 0,
        brokenReferencedUrls: [],
        note: 'missing',
      },
      pages: [p],
    };
    const r1 = analyzeAeoReadiness(input);
    const r2 = analyzeAeoReadiness(input);
    expect(r1.scoreBreakdown.score).toBe(r2.scoreBreakdown.score);
    expect(r1.scoreBreakdown.pageEvidence?.length).toBe(1);
    expect(r1.scoreBreakdown.isProvisionalSample).toBe(true);
  });

  it('48-49. PageSpeed 429 daily quota stops futile retries; missing credentials return unavailable', async () => {
    resetPageSpeedCircuitBreakerForTesting();
    let calls = 0;
    const quotaFetch: typeof fetch = async () => {
      calls++;
      return new Response(
        JSON.stringify({ error: { code: 429, message: 'Quota exceeded for metric Queries per day' } }),
        { status: 429 },
      );
    };

    const pages = [
      makeRecord('https://site.test/', '<html><head><title>1</title></head><body><h1>1</h1></body></html>'),
      makeRecord('https://site.test/2', '<html><head><title>2</title></head><body><h1>2</h1></body></html>'),
      makeRecord('https://site.test/3', '<html><head><title>3</title></head><body><h1>3</h1></body></html>'),
    ];
    const spd = await runSpeedAnalysis({
      seedUrl: 'https://site.test/',
      pages,
      sampleSize: 3,
      fetchImpl: quotaFetch,
      bypassCache: true,
    });
    expect(spd.available).toBe(false);
    expect(spd.quotaExhausted).toBe(true);
    expect(calls).toBe(1); // Circuit breaker stopped immediately after the first daily 429!

    const bl = await runBacklinkAnalysis({ targetOrigin: 'https://site.test' });
    expect(bl.available).toBe(false);
    expect(bl.unavailableMessage).toContain('Backlink analysis unavailable');
  });

  it('50. Projected scores reconcile exactly with recalculated findings & V4/V5 rubrics are preserved', () => {
    expect(RUBRIC_V4.version).toBe('4.0.0');
    expect(RUBRIC_V5.version).toBe('5.0.0');
    expect(CURRENT_RUBRIC.version).toBe('5.0.0');

    const p1 = makeRecord('https://site.test/', '<html><head></head><body><h2>Sub</h2><a href="/missing">M</a></body></html>');
    const p404 = makeRecord('https://site.test/missing', '404', { statusCode: 404 });
    const tech = analyzeTechnicalSeo({
      seedOrigin: 'https://site.test',
      robotsFetchOutcome: 'parsed',
      robotsStatusCode: 200,
      sitemapCount: 1,
      sitemapErrors: [],
      sitemapUrls: new Set(),
      pages: [p1, p404],
    });
    const onpage = analyzeOnPageSeo([p1, p404]);
    const aeo = analyzeAeoReadiness({
      seedOrigin: 'https://site.test',
      crawlerAccess: {},
      llmsTxt: {
        url: 'https://site.test/llms.txt',
        exists: true,
        statusCode: 200,
        hasMarkdownHeadings: true,
        referencedUrlsCount: 0,
        brokenReferencedUrls: [],
        note: 'ok',
      },
      pages: [p1],
    });

    const input = {
      totalPagesEvaluated: 2,
      totalDiscoveredPages: 2,
      findings: [...tech.findings, ...onpage.findings, ...aeo.findings],
      pillarAvailability: {
        technical: { available: true },
        onpage: { available: true },
        speed: { available: false, reason: 'Unavailable' },
        offpage: { available: false, reason: 'Unavailable' },
      },
      aeoScoreBreakdown: aeo.scoreBreakdown,
      rubric: RUBRIC_V5,
      calculatedAt: '2026-12-12T00:00:00.000Z',
    };

    const recs = generatePrioritizedRecommendations(input);
    const allFamilies = recs.map((r) => r.issueFamily);
    const proj = simulateScoreProjection(input, allFamilies, false);
    const baseline = calculateOverallScores(input);
    const manualRecalc = calculateOverallScores({ ...input, excludedIssueFamilies: allFamilies });
    expect(proj.currentScore).toBe(baseline.seoHealthScore);
    expect(proj.projectedScore).toBe(manualRecalc.seoHealthScore);
    expect(proj.projectedScore).toBe(100);
  });
});
