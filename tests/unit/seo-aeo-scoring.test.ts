import { describe, expect, it } from 'vitest';
import { CURRENT_RUBRIC } from '@seo-auditor/shared';
import { extractHtmlData } from '@seo-auditor/crawler';
import { compareRawVsRendered } from '@seo-auditor/renderer';
import { analyzeOnPageSeo, analyzeTechnicalSeo, type CrawledPageRecord } from '@seo-auditor/seo-engine';
import { analyzeAeoReadiness } from '@seo-auditor/aeo-engine';
import { runBacklinkAnalysis } from '@seo-auditor/backlink-engine';
import { runSpeedAnalysis } from '@seo-auditor/speed-engine';
import {
  calculateOverallScores,
  generatePrioritizedRecommendations,
  simulateScoreProjection,
} from '@seo-auditor/scoring-engine';

function makePage(url: string, html: string, statusCode = 200): CrawledPageRecord {
  const raw = extractHtmlData(html, url);
  return {
    url,
    finalUrl: url,
    statusCode,
    contentType: 'text/html',
    headers: { 'content-type': 'text/html' },
    responseTimeMs: 120,
    responseBytes: Buffer.byteLength(html),
    depth: 0,
    inSitemap: true,
    robotsBlocked: false,
    redirectChain: [],
    hasRedirectLoop: false,
    rawExtracted: raw,
    renderedExtracted: raw,
    renderSuccess: true,
    consoleErrors: [],
    failedResources: [],
    rawVsRenderedDiff: null,
  };
}

describe('SEO, AEO, Off-Page, Speed & Deterministic Scoring', () => {
  it('detects broken internal links, duplicate titles, and raw vs rendered JS diffs', () => {
    const p1 = makePage(
      'https://example.com/',
      `<html><head><title>Shared Title</title><meta name="description" content="Desc"></head>
       <body><h1>Home</h1><a href="/missing">Broken</a><img src="/a.png" alt=""></body></html>`,
    );
    const p2 = makePage(
      'https://example.com/about',
      `<html><head><title>Shared Title</title></head><body><h1>About</h1></body></html>`,
    );
    const p404 = makePage('https://example.com/missing', '<html><body>Not found</body></html>', 404);

    const rawOnly = extractHtmlData('<html><head></head><body><div id="app"></div></body></html>', 'https://example.com/spa');
    const renderedSpa = extractHtmlData(
      `<html><head><title>SPA Title</title></head><body><h1>Hydrated H1</h1><p>${'word '.repeat(180)}</p></body></html>`,
      'https://example.com/spa',
    );
    const diff = compareRawVsRendered(rawOnly, renderedSpa);
    expect(diff.hasMeaningfulDifference).toBe(true);
    expect(diff.titleChanged).toBe(true);

    const tech = analyzeTechnicalSeo({
      seedOrigin: 'https://example.com',
      robotsFetchOutcome: 'parsed',
      robotsStatusCode: 200,
      sitemapCount: 1,
      sitemapErrors: [],
      sitemapUrls: new Set(['https://example.com/', 'https://example.com/about']),
      pages: [p1, p2, p404],
    });
    expect(tech.findings.some((f) => f.issueFamily === 'broken_internal_links')).toBe(true);

    const onpage = analyzeOnPageSeo([p1, p2, p404]);
    expect(onpage.findings.some((f) => f.issueFamily === 'duplicate_titles')).toBe(true);
    // Decorative alt="" on p1 must NOT be flagged
    expect(onpage.findings.some((f) => f.issueFamily === 'images_missing_alt')).toBe(false);
  });

  it('produces honest unavailable states for missing backlinks and disabled speed', async () => {
    const bl = await runBacklinkAnalysis({ targetOrigin: 'https://example.com' });
    expect(bl.available).toBe(false);
    expect(bl.unavailableMessage).toContain('Backlink analysis unavailable');

    const spd = await runSpeedAnalysis({
      seedUrl: 'https://example.com/',
      pages: [],
      enabled: false,
    });
    expect(spd.available).toBe(false);
  });

  it('separates AEO Readiness Score, keeps heuristics labeled, and preserves deterministic math', () => {
    const p1 = makePage(
      'https://example.com/',
      `<html><head><title>Home</title><script type="application/ld+json">{"@type":"Organization","name":"Ex","url":"https://example.com"}</script></head>
       <body><h1>What is SEO Auditor?</h1><p>SEO Auditor measures 100% of crawlable pages in 25ms.</p></body></html>`,
    );

    const aeo = analyzeAeoReadiness({
      seedOrigin: 'https://example.com',
      crawlerAccess: {},
      llmsTxt: {
        url: 'https://example.com/llms.txt',
        exists: false,
        statusCode: 404,
        hasMarkdownHeadings: false,
        referencedUrlsCount: 0,
        brokenReferencedUrls: [],
        note: 'missing',
      },
      pages: [p1],
    });
    expect(aeo.scoreBreakdown.score).toBeGreaterThan(0);
    expect(aeo.scoreBreakdown.subscores.some((s) => s.isHeuristic)).toBe(true);

    const tech = analyzeTechnicalSeo({
      seedOrigin: 'https://example.com',
      robotsFetchOutcome: 'parsed',
      robotsStatusCode: 200,
      sitemapCount: 1,
      sitemapErrors: [],
      sitemapUrls: new Set(['https://example.com/']),
      pages: [p1],
    });
    const onpage = analyzeOnPageSeo([p1]);

    const input = {
      totalPagesEvaluated: 1,
      findings: [...tech.findings, ...onpage.findings, ...aeo.findings],
      pillarAvailability: {
        technical: { available: true },
        onpage: { available: true },
        speed: { available: false, reason: 'No API key' },
        offpage: { available: false, reason: 'No provider' },
      },
      aeoScoreBreakdown: aeo.scoreBreakdown,
      rubric: CURRENT_RUBRIC,
      calculatedAt: '2026-01-01T00:00:00.000Z',
    };

    const run1 = calculateOverallScores(input);
    const run2 = calculateOverallScores(input);
    expect(run1).toEqual(run2);
    expect(run1.measurementCoverage).toBe(60); // technical (30%) + onpage (30%)
    expect(run1.status).toBe('Provisional');

    // Suppress overall score when coverage < 50%
    const lowCoverage = calculateOverallScores({
      ...input,
      pillarAvailability: {
        technical: { available: true }, // 30% < 50%
        onpage: { available: false },
        speed: { available: false },
        offpage: { available: false },
      },
    });
    expect(lowCoverage.seoHealthScore).toBeNull();
    expect(lowCoverage.status).toBe('Insufficient Data');

    const recs = generatePrioritizedRecommendations(input);
    const proj = simulateScoreProjection(
      input,
      recs.map((r) => r.issueFamily),
      false,
    );
    expect(proj.projectedScore).toBe(100);
    expect(proj.rankingProjectionNote).toBe('Insufficient data for a reliable ranking projection.');
  });
});
