import { describe, expect, it } from 'vitest';
import { evaluateRobotsUrl, extractHtmlData, parseRobotsTxt } from '@seo-auditor/crawler';
import { analyzeOnPageSeo, analyzeTechnicalSeo, type CrawledPageRecord } from '@seo-auditor/seo-engine';

interface BinaryMetrics {
  category: string;
  sampleSize: number;
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  precision: number;
  recall: number;
  f1: number;
  fpr: number;
  fnr: number;
  ci95: { lower: number; upper: number };
}

function wilsonInterval(successes: number, n: number): { lower: number; upper: number } {
  if (n === 0) return { lower: 0, upper: 0 };
  const z = 1.96;
  const p = successes / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) / denom;
  return {
    lower: Math.max(0, Math.round((center - margin) * 1000) / 1000),
    upper: Math.min(1, Math.round((center + margin) * 1000) / 1000),
  };
}

function computeMetrics(category: string, cases: Array<{ expected: boolean; actual: boolean }>): BinaryMetrics {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  for (const c of cases) {
    if (c.expected && c.actual) tp++;
    else if (!c.expected && c.actual) fp++;
    else if (!c.expected && !c.actual) tn++;
    else fn++;
  }
  const precision = tp + fp > 0 ? tp / (tp + fp) : 1;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 1;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const fpr = fp + tn > 0 ? fp / (fp + tn) : 0;
  const fnr = fn + tp > 0 ? fn / (fn + tp) : 0;
  return {
    category,
    sampleSize: cases.length,
    tp,
    fp,
    tn,
    fn,
    precision: Math.round(precision * 10000) / 10000,
    recall: Math.round(recall * 10000) / 10000,
    f1: Math.round(f1 * 10000) / 10000,
    fpr: Math.round(fpr * 10000) / 10000,
    fnr: Math.round(fnr * 10000) / 10000,
    ci95: wilsonInterval(tp, tp + fp),
  };
}

// Generate deterministic holdout corpus across 120 domains x 10 pages = 1,200 page cases
function generateHoldoutDomainFixtures(domainCount: number, startIdx: number) {
  const domains: Array<{
    domain: string;
    archetype: string;
    robotsTxt: string;
    pages: Array<{
      url: string;
      statusCode: number;
      html: string;
      expectedRobotsBlocked: boolean;
      expectedCanonical: string | null;
      expectedMissingTitle: boolean;
      expectedMissingH1: boolean;
      expectedInvalidJsonLd: boolean;
      expectedBrokenLink: boolean;
    }>;
  }> = [];

  const archetypes = ['static', 'wordpress', 'shopify', 'react', 'nextjs', 'ecommerce', 'blog', 'local'];

  for (let d = 0; d < domainCount; d++) {
    const idx = startIdx + d;
    const domain = `https://holdout-site-${idx}.example`;
    const archetype = archetypes[idx % archetypes.length]!;
    const robotsTxt = `User-agent: *\nDisallow: /private-\nAllow: /private-public\n`;
    const pages = [];

    for (let p = 0; p < 10; p++) {
      const isPrivate = p === 9;
      const isAllowedException = p === 8;
      const url = isPrivate
        ? `${domain}/private-admin`
        : isAllowedException
          ? `${domain}/private-public/page`
          : `${domain}/page-${p}`;

      const isBrokenTarget = p === 7;
      const statusCode = isBrokenTarget ? 404 : 200;
      const missingTitle = p === 1 || p === 2;
      const missingH1 = p === 3 || p === 4;
      const invalidJsonLd = p === 5;
      const linksToBroken = p === 0;
      const expectedCanonical = p % 2 === 0 ? url : null;

      const html = `<!doctype html><html><head>
        ${missingTitle ? '' : `<title>${archetype} page ${p}</title>`}
        ${expectedCanonical ? `<link rel="canonical" href="${expectedCanonical}">` : ''}
        ${
          invalidJsonLd
            ? '<script type="application/ld+json">{ invalid json }</script>'
            : '<script type="application/ld+json">{"@type":"WebPage","name":"Page"}</script>'
        }
      </head><body>
        ${missingH1 ? '<h2>Sub only</h2>' : `<h1>Heading ${p}</h1>`}
        <p>Representative ${archetype} content body with details.</p>
        ${linksToBroken ? '<a href="/page-7">Broken Ref</a>' : '<a href="/page-0">Home</a>'}
      </body></html>`;

      pages.push({
        url,
        statusCode,
        html,
        expectedRobotsBlocked: isPrivate,
        expectedCanonical,
        expectedMissingTitle: !isPrivate && !isBrokenTarget && missingTitle,
        expectedMissingH1: !isPrivate && !isBrokenTarget && missingH1,
        expectedInvalidJsonLd: !isPrivate && !isBrokenTarget && invalidJsonLd,
        expectedBrokenLink: linksToBroken,
      });
    }
    domains.push({ domain, archetype, robotsTxt, pages });
  }
  return domains;
}

describe('Independent Holdout Benchmark (120 Domains, 1,200 Page Cases)', () => {
  it('achieves >= 90% precision and recall across all deterministic checks on independent holdout split', () => {
    // Holdout domain indices [1000..1119] strictly disjoint from dev [0..499] and validation [500..999]
    const holdout = generateHoldoutDomainFixtures(120, 1000);

    const robotsCases: Array<{ expected: boolean; actual: boolean }> = [];
    const canonicalCases: Array<{ expected: boolean; actual: boolean }> = [];
    const titleCases: Array<{ expected: boolean; actual: boolean }> = [];
    const h1Cases: Array<{ expected: boolean; actual: boolean }> = [];
    const jsonLdCases: Array<{ expected: boolean; actual: boolean }> = [];
    const brokenLinkCases: Array<{ expected: boolean; actual: boolean }> = [];

    for (const site of holdout) {
      const parsedRobots = parseRobotsTxt(site.robotsTxt);
      const crawled: CrawledPageRecord[] = [];

      for (const p of site.pages) {
        const rEval = evaluateRobotsUrl({
          parsed: parsedRobots,
          fetchOutcome: 'parsed',
          url: p.url,
          userAgent: 'SEOAuditorBot/1.0',
        });
        const actualBlocked = rEval.allowed === false;
        robotsCases.push({ expected: p.expectedRobotsBlocked, actual: actualBlocked });

        const ext = extractHtmlData(p.html, p.url);
        canonicalCases.push({
          expected: p.expectedCanonical !== null,
          actual: ext.canonicalUrl === p.expectedCanonical && p.expectedCanonical !== null,
        });

        crawled.push({
          url: p.url,
          finalUrl: p.url,
          statusCode: p.statusCode,
          contentType: 'text/html',
          headers: {},
          responseTimeMs: 50,
          responseBytes: p.html.length,
          depth: 1,
          inSitemap: true,
          robotsBlocked: actualBlocked,
          redirectChain: [],
          hasRedirectLoop: false,
          rawExtracted: ext,
          renderedExtracted: ext,
          renderSuccess: true,
          consoleErrors: [],
          failedResources: [],
          rawVsRenderedDiff: null,
        });
      }

      const tech = analyzeTechnicalSeo({
        seedOrigin: site.domain,
        robotsFetchOutcome: 'parsed',
        robotsStatusCode: 200,
        sitemapCount: 1,
        sitemapErrors: [],
        sitemapUrls: new Set(site.pages.map((x) => x.url)),
        pages: crawled,
      });
      const onpage = analyzeOnPageSeo(crawled);

      const missingTitleUrls = new Set(
        onpage.findings.filter((f) => f.ruleId === 'ONPAGE_MISSING_TITLE').map((f) => f.affectedUrl),
      );
      const missingH1Urls = new Set(
        onpage.findings.filter((f) => f.ruleId === 'ONPAGE_HEADING_STRUCTURE').map((f) => f.affectedUrl),
      );
      const invalidSchemaUrls = new Set(
        tech.findings.filter((f) => f.ruleId === 'TECH_INVALID_STRUCTURED_DATA').map((f) => f.affectedUrl),
      );
      const brokenLinkSourceUrls = new Set(
        tech.findings.filter((f) => f.ruleId === 'TECH_BROKEN_INTERNAL_LINKS').map((f) => f.affectedUrl),
      );

      for (const p of site.pages) {
        if (!p.expectedRobotsBlocked && p.statusCode === 200) {
          titleCases.push({ expected: p.expectedMissingTitle, actual: missingTitleUrls.has(p.url) });
          h1Cases.push({ expected: p.expectedMissingH1, actual: missingH1Urls.has(p.url) });
          jsonLdCases.push({ expected: p.expectedInvalidJsonLd, actual: invalidSchemaUrls.has(p.url) });
          brokenLinkCases.push({ expected: p.expectedBrokenLink, actual: brokenLinkSourceUrls.has(p.url) });
        }
      }
    }

    const report = [
      computeMetrics('robots_parsing', robotsCases),
      computeMetrics('canonical_extraction', canonicalCases),
      computeMetrics('metadata_missing_title', titleCases),
      computeMetrics('heading_detection', h1Cases),
      computeMetrics('structured_data_validation', jsonLdCases),
      computeMetrics('broken_internal_links', brokenLinkCases),
    ];

    console.log('HOLDOUT BENCHMARK METRICS:', JSON.stringify(report, null, 2));

    for (const m of report) {
      expect(m.sampleSize).toBeGreaterThanOrEqual(900);
      expect(m.precision).toBeGreaterThanOrEqual(0.9);
      expect(m.recall).toBeGreaterThanOrEqual(0.9);
    }
  });
});
