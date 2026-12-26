import { describe, expect, it } from 'vitest';
import { extractHtmlData } from '@seo-auditor/crawler';
import { analyzeOnPageSeo, analyzeTechnicalSeo, type CrawledPageRecord } from '@seo-auditor/seo-engine';
import { analyzeAeoReadiness } from '@seo-auditor/aeo-engine';

function makePage(url: string, html: string, overrides: Partial<CrawledPageRecord> = {}): CrawledPageRecord {
  const extracted = extractHtmlData(html, url);
  return {
    url,
    finalUrl: url,
    statusCode: 200,
    contentType: 'text/html; charset=utf-8',
    resourceType: 'HTML_PAGE',
    headers: {},
    responseTimeMs: 50,
    responseBytes: html.length,
    depth: 1,
    discoverySource: 'seed',
    robotsBlocked: false,
    redirectChain: [],
    hasRedirectLoop: false,
    rawExtracted: extracted,
    ...overrides,
  };
}

describe('Backend SEO Upgrade Checks', () => {
  it('detects mixed content, missing lang/viewport, deep crawl depth, and orphan sitemap URLs', () => {
    const httpsHome = makePage(
      'https://example.com/',
      `<html><head><title>Example Home Page Title</title><meta name="description" content="Complete description for example home page that is long enough."></head>
       <body><h1>Welcome</h1><img src="http://cdn.example.com/banner.jpg" alt="Banner"></body></html>`,
      { depth: 0 },
    );
    const deepPage = makePage(
      'https://example.com/docs/a/b/c/deep',
      `<html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Deep Documentation Page</title><meta name="description" content="Complete description for deep page that meets length requirements."></head>
       <body><h1>Deep</h1></body></html>`,
      { depth: 4 },
    );
    const linkedPage = makePage(
      'https://example.com/about',
      `<html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>About Example Company</title><meta name="description" content="Complete description for about page that meets length requirements."></head>
       <body><h1>About</h1><a href="https://example.com/docs/a/b/c/deep">Deep</a></body></html>`,
      { depth: 1 },
    );

    const res = analyzeTechnicalSeo({
      seedOrigin: 'https://example.com',
      robotsFetchOutcome: 'parsed',
      robotsStatusCode: 200,
      sitemapCount: 1,
      sitemapErrors: [],
      sitemapUrls: new Set(['https://example.com/', 'https://example.com/orphan-page']),
      pages: [httpsHome, deepPage, linkedPage],
    });

    const families = new Set(res.findings.map((f) => f.issueFamily));
    expect(families.has('mixed_content')).toBe(true);
    expect(families.has('missing_lang_or_viewport')).toBe(true);
    expect(families.has('deep_crawl_depth')).toBe(true);
    expect(families.has('orphan_sitemap_pages')).toBe(true);
    expect(families.has('missing_social_meta')).toBe(true);
  });

  it('detects duplicate meta descriptions, title/desc length, missing image dimensions, and context-aware thin content', () => {
    const sharedDesc = 'Shared meta description across multiple product pages that exceeds fifty characters easily.';
    const p1 = makePage(
      'https://example.com/products/widget-a',
      `<html lang="en"><head><title>Widget A — Ultra Long Enterprise SEO Product Title Exceeding Sixty Five Characters Limit</title><meta name="description" content="${sharedDesc}"></head>
       <body><main><h1>Widget A</h1><p>Only a few words here.</p><img src="/a.png" alt="Widget A"></main></body></html>`,
    );
    const p2 = makePage(
      'https://example.com/products/widget-b',
      `<html lang="en"><head><title>Widget B — Enterprise SEO Product</title><meta name="description" content="${sharedDesc}"></head>
       <body><main><h1>Widget B</h1><p>${'detailed specification '.repeat(45)}</p><img src="/b.png" alt="Widget B" width="400" height="300"></main></body></html>`,
    );
    const checkout = makePage(
      'https://example.com/checkout',
      `<html lang="en"><head><title>Checkout</title></head><body><main><h1>Checkout</h1><p>Complete order.</p></main></body></html>`,
    );

    const res = analyzeOnPageSeo([p1, p2, checkout]);
    const families = new Set(res.findings.map((f) => f.issueFamily));

    expect(families.has('duplicate_meta_descriptions')).toBe(true);
    expect(families.has('title_or_desc_length')).toBe(true);
    expect(families.has('images_missing_dimensions')).toBe(true);
    expect(families.has('thin_content')).toBe(true);

    // Utility checkout page must NOT be flagged for thin content
    const checkoutThin = res.findings.filter((f) => f.issueFamily === 'thin_content' && f.affectedUrl.includes('/checkout'));
    expect(checkoutThin.length).toBe(0);
  });

  it('detects AEO noai directives and missing blog author/date attribution', () => {
    const blog = makePage(
      'https://example.com/blog/seo-guide-2026',
      `<html lang="en"><head><meta name="robots" content="index, follow, noai"><title>SEO Guide 2026</title></head>
       <body><main><h1>SEO Guide</h1><p>${'useful guide content '.repeat(35)}</p></main></body></html>`,
    );

    const res = analyzeAeoReadiness({
      seedOrigin: 'https://example.com',
      crawlerAccess: {},
      llmsTxt: {
        url: 'https://example.com/llms.txt',
        exists: true,
        statusCode: 200,
        hasMarkdownHeadings: true,
        isQualityContent: true,
        referencedUrlsCount: 2,
        brokenReferencedUrls: [],
        note: 'Valid llms.txt',
      },
      pages: [blog],
    });

    const families = new Set(res.findings.map((f) => f.issueFamily));
    expect(families.has('aeo_noai_directive')).toBe(true);
    expect(families.has('aeo_missing_attribution')).toBe(true);
  });

  it('detects insecure HTTP canonical on HTTPS page and invalid relative hreflang URLs', () => {
    const page = makePage(
      'https://example.com/secure-page',
      `<html lang="en"><head>
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Secure Page Title Here</title>
        <link rel="canonical" href="http://example.com/secure-page">
        <link rel="alternate" hreflang="en-US" href="/relative-path">
      </head><body><h1>Secure Page</h1></body></html>`,
    );

    const res = analyzeTechnicalSeo({
      seedOrigin: 'https://example.com',
      robotsFetchOutcome: 'parsed',
      robotsStatusCode: 200,
      sitemapCount: 1,
      sitemapErrors: [],
      sitemapUrls: new Set(['https://example.com/secure-page']),
      pages: [page],
    });

    expect(res.findings.some((f) => f.issueFamily === 'canonical_conflicts' && f.evidence.detectedValue.includes('HTTP canonical'))).toBe(true);
    expect(res.findings.some((f) => f.issueFamily === 'canonical_unverified_target' && f.evidence.detectedValue.includes('hreflang'))).toBe(true);
  });
});
