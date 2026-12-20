import { describe, expect, it } from 'vitest';
import { extractHtmlData } from '@seo-auditor/crawler';
import {
  analyzeOnPageSeo,
  analyzeTechnicalSeo,
  classifyPageType,
  evaluateGroundTruthChecks,
  validateStructuredDataBlocks,
  type CrawledPageRecord,
} from '@seo-auditor/seo-engine';
import { analyzeAeoReadiness } from '@seo-auditor/aeo-engine';

function makePage(url: string, html: string, overrides: Partial<CrawledPageRecord> = {}): CrawledPageRecord {
  return {
    url,
    finalUrl: url,
    httpMethod: 'GET',
    statusCode: 200,
    statusSource: 'ORIGIN_HTTP_RESPONSE',
    receivedHttpResponse: true,
    resourceType: 'HTML_PAGE',
    contentType: 'text/html',
    headers: {},
    responseTimeMs: 45,
    responseBytes: html.length,
    depth: 1,
    inSitemap: true,
    robotsBlocked: false,
    redirectChain: [],
    hasRedirectLoop: false,
    rawExtracted: extractHtmlData(html, url),
    renderedExtracted: null,
    renderSuccess: false,
    consoleErrors: [],
    failedResources: [],
    rawVsRenderedDiff: null,
    ...overrides,
  };
}

describe('Page-Type Classification, Schema Relevance, Utility Protection & Ground-Truth Validator', () => {
  it('classifies product, category, blog, utility (checkout/account/attachment), and JS pages accurately', () => {
    const product = makePage(
      'https://shop.test/product/yamaha-r15',
      '<html><head><title>Yamaha R15</title><script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Yamaha R15","offers":{"@type":"Offer","price":"180000"}}</script></head><body><h1>Yamaha R15</h1></body></html>',
    );
    const category = makePage('https://shop.test/category/bikes', '<html><head><title>Bikes</title></head><body><h1>Bikes</h1></body></html>');
    const blog = makePage('https://shop.test/blog/maintenance-tips', '<html><head><title>Tips</title></head><body><h1>Tips</h1></body></html>');
    const checkout = makePage('https://shop.test/checkout/', '<html><head><title>Checkout</title></head><body><div>Pay</div></body></html>');
    const attachment = makePage('https://shop.test/?attachment_id=3109', '<html><head><title>Img</title></head><body><img src="/a.png" alt="Logo"></body></html>');

    expect(classifyPageType(product.url, product.rawExtracted).pageType).toBe('product');
    expect(classifyPageType(category.url, category.rawExtracted).pageType).toBe('category');
    expect(classifyPageType(blog.url, blog.rawExtracted).pageType).toBe('blog');
    expect(classifyPageType(checkout.url, checkout.rawExtracted).isUtilityPage).toBe(true);
    expect(classifyPageType(attachment.url, attachment.rawExtracted).pageType).toBe('attachment_utility');

    // Utility pages must NOT be penalized for missing editorial H1 or meta description
    const onpage = analyzeOnPageSeo([checkout, attachment]);
    expect(onpage.findings.some((f) => f.ruleId === 'ONPAGE_MISSING_H1')).toBe(false);
    expect(onpage.findings.some((f) => f.ruleId === 'ONPAGE_MISSING_META_DESCRIPTION')).toBe(false);
  });

  it('detects conflicting JSON-LD entities and does not award 25/25 AEO schema score for generic Organization-only schema on blog pages', () => {
    const blogWithGenericOrgOnly = makePage(
      'https://shop.test/blog/guide',
      `<html><head><title>Guide</title>
        <script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Brand A","url":"https://shop.test"}</script>
        <script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Brand B","url":"https://shop.test"}</script>
      </head><body><main><h1>What is ABS?</h1><p>ABS prevents wheel lockup by 90% in wet conditions with 2026 braking sensors.</p></main></body></html>`,
    );

    const sd = validateStructuredDataBlocks(blogWithGenericOrgOnly.rawExtracted!.structuredData, 'blog');
    expect(sd.relevanceStatus).toBe('generic_only');
    expect(sd.entityConflicts.length).toBe(1);

    const tech = analyzeTechnicalSeo({
      seedOrigin: 'https://shop.test',
      robotsFetchOutcome: 'parsed',
      robotsStatusCode: 200,
      sitemapCount: 1,
      sitemapErrors: [],
      sitemapUrls: new Set([blogWithGenericOrgOnly.url]),
      pages: [blogWithGenericOrgOnly],
    });
    expect(tech.findings.some((f) => f.evidence.detectedValue.includes('Conflicting Organization entities'))).toBe(true);

    const aeo = analyzeAeoReadiness({
      seedOrigin: 'https://shop.test',
      crawlerAccess: {},
      llmsTxt: {
        url: 'https://shop.test/llms.txt',
        exists: false,
        statusCode: 404,
        hasMarkdownHeadings: false,
        referencedUrlsCount: 0,
        brokenReferencedUrls: [],
        note: 'missing',
      },
      pages: [blogWithGenericOrgOnly],
    });
    const sdSub = aeo.scoreBreakdown.subscores.find((s) => s.key === 'structured_data');
    expect(sdSub!.score).toBeLessThan(25);
  });

  it('evaluates ground-truth records separately for html_check vs issue_level and warns on small sample Wilson CI', () => {
    const res = evaluateGroundTruthChecks([
      {
        url: 'https://shop.test/',
        checkName: 'missing_h1',
        level: 'html_check',
        expectedResult: false,
        actualResult: false,
        verificationMethod: 'Chromium DOM h1 count',
        evidence: '24 visible H1s',
      },
      {
        url: 'https://shop.test/offers',
        checkName: 'missing_h1',
        level: 'issue_level',
        expectedResult: true,
        actualResult: true,
        verificationMethod: 'Chromium DOM h1 count',
        evidence: '0 H1s',
      },
    ]);

    expect(res.htmlCheckMetrics.tn).toBe(1);
    expect(res.issueLevelMetrics.tp).toBe(1);
    expect(res.issueLevelMetrics.sufficientForSiteWideClaim).toBe(false);
    expect(res.issueLevelMetrics.confidenceLimitation).toMatch(/Small validation sample/i);
  });
});
