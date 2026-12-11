import { randomUUID } from 'node:crypto';
import { SCORING_RULES, type NormalizedFinding } from '@seo-auditor/shared';
import { getEffectiveExtracted, type CrawledPageRecord } from './types.js';
import { validateStructuredDataBlocks } from './structured-data.js';

export interface TechnicalAnalysisInput {
  seedOrigin: string;
  robotsFetchOutcome: 'parsed' | 'allowed_missing_4xx' | 'temporarily_unavailable_5xx' | 'network_error';
  robotsStatusCode: number | null;
  sitemapCount: number;
  sitemapErrors: Array<{ sitemapUrl: string; reason: string }>;
  sitemapUrls: Set<string>;
  pages: CrawledPageRecord[];
}

export interface TechnicalDiagnosticsSummary {
  indexableCount: number;
  nonIndexableCount: number;
  brokenInternalLinksCount: number;
  redirectChainCount: number;
  soft404CandidateCount: number;
  unlinkedSitemapUrls: string[];
  structuredDataTypes: string[];
}

function makeFinding(
  ruleKey: keyof typeof SCORING_RULES,
  affectedUrl: string,
  evidence: NormalizedFinding['evidence'],
  overrides?: Partial<NormalizedFinding>,
): NormalizedFinding {
  const rule = SCORING_RULES[ruleKey]!;
  return {
    id: randomUUID(),
    ruleId: rule.ruleId,
    ruleVersion: rule.ruleVersion,
    issueFamily: rule.issueFamily,
    category: rule.category,
    title: rule.title,
    description: rule.description,
    severity: rule.severity,
    confidence: 'HIGH',
    confidenceExplanation: 'Directly measured from HTTP response, headers, or parsed HTML/DOM.',
    detectionMethod: 'Deterministic HTTP/DOM inspection',
    source: 'SEOAuditor Technical Analyzer',
    isHeuristic: rule.isHeuristic,
    affectedUrl,
    evidence,
    remediationGuidance: rule.remediationGuidance,
    timestamp: new Date().toISOString(),
    ...overrides,
  };
}

export function isNoindexDirective(metaRobots: string | null, xRobotsTag: string | null): boolean {
  const combined = `${metaRobots ?? ''} ${xRobotsTag ?? ''}`.toLowerCase();
  return /\bnoindex\b/.test(combined);
}

export function analyzeTechnicalSeo(input: TechnicalAnalysisInput): {
  findings: NormalizedFinding[];
  summary: TechnicalDiagnosticsSummary;
} {
  const findings: NormalizedFinding[] = [];
  const now = new Date().toISOString();

  // Map URL -> crawled page record
  const pageByUrl = new Map<string, CrawledPageRecord>();
  for (const p of input.pages) {
    pageByUrl.set(p.url, p);
    if (p.finalUrl && !pageByUrl.has(p.finalUrl)) {
      pageByUrl.set(p.finalUrl, p);
    }
  }

  // Track inbound internal links across crawled pages
  const inboundCounts = new Map<string, number>();
  for (const p of input.pages) {
    const ext = getEffectiveExtracted(p);
    if (!ext) continue;
    for (const link of ext.links) {
      if (link.isInternal && link.resolvedUrl) {
        inboundCounts.set(link.resolvedUrl, (inboundCounts.get(link.resolvedUrl) ?? 0) + 1);
      }
    }
  }

  // Robots.txt & sitemap baseline availability
  if (input.robotsFetchOutcome === 'allowed_missing_4xx' || input.sitemapCount === 0) {
    findings.push(
      makeFinding('TECH_MISSING_SITEMAP_OR_ROBOTS', input.seedOrigin, {
        url: `${input.seedOrigin}/robots.txt`,
        detectedValue: `robotsStatus=${input.robotsStatusCode ?? 'error'}, sitemapsFound=${input.sitemapCount}`,
        expectedCondition: 'Valid /robots.txt (200) and at least one valid XML sitemap',
        apiSource: 'robots_and_sitemap_discovery',
      }),
    );
  }

  let indexableCount = 0;
  let nonIndexableCount = 0;
  let brokenInternalLinksCount = 0;
  let redirectChainCount = 0;
  let soft404CandidateCount = 0;
  const structuredDataTypes = new Set<string>();

  for (const page of input.pages) {
    const xRobotsTag = page.headers['x-robots-tag'] ?? null;
    const extracted = getEffectiveExtracted(page);
    const metaRobots = extracted?.metaRobots ?? null;
    const noindex = isNoindexDirective(metaRobots, xRobotsTag);

    // 1. 5xx HTTP errors
    if (page.statusCode >= 500) {
      findings.push(
        makeFinding('TECH_HTTP_5XX', page.url, {
          url: page.url,
          detectedValue: `HTTP ${page.statusCode}`,
          expectedCondition: 'HTTP 200 OK',
          responseHeaders: page.headers,
          rawSnapshotKey: page.rawSnapshotKey,
        }),
      );
      nonIndexableCount++;
      continue;
    }

    // 2. Redirect loops or long redirect chains (>= 3 hops)
    if (page.hasRedirectLoop || page.redirectChain.length >= 3) {
      redirectChainCount++;
      findings.push(
        makeFinding('TECH_REDIRECT_LOOP_OR_CHAIN', page.url, {
          url: page.url,
          detectedValue: page.hasRedirectLoop
            ? `Redirect loop (${page.redirectChain.length} hops)`
            : `${page.redirectChain.length} redirect hops -> ${page.finalUrl}`,
          expectedCondition: 'Direct HTTP 200 or at most 1 canonical redirect hop',
          responseHeaders: page.headers,
        }),
      );
    }

    // 3. Indexability & Sitemap conflict (noindex or robots-blocked in sitemap)
    if (page.inSitemap && (noindex || page.robotsBlocked || page.statusCode >= 400)) {
      findings.push(
        makeFinding('TECH_NOINDEX_IN_SITEMAP', page.url, {
          url: page.url,
          detectedValue: `inSitemap=true, status=${page.statusCode}, noindex=${noindex}, robotsBlocked=${page.robotsBlocked}`,
          expectedCondition: 'Sitemap URLs must return 200 OK and be crawlable/indexable',
          htmlElement: metaRobots ? `<meta name="robots" content="${metaRobots}">` : undefined,
          responseHeaders: page.headers,
        }),
      );
    }

    // Soft-404 candidate detection (heuristic: HTTP 200 with explicit 404 phrasing & tiny body)
    if (page.statusCode === 200 && extracted) {
      const titleLower = (extracted.title ?? '').toLowerCase();
      if (
        (/\b(404|page not found|not found)\b/.test(titleLower) && extracted.wordCount < 250) ||
        (extracted.wordCount > 0 && extracted.wordCount < 40 && /\bnot found\b/i.test(extracted.mainContentText))
      ) {
        soft404CandidateCount++;
      }
    }

    if (page.statusCode === 200 && !noindex && !page.robotsBlocked) {
      indexableCount++;
    } else {
      nonIndexableCount++;
    }

    if (!extracted) continue;

    // 4. Canonical conflicts
    if (extracted.canonicalUrl) {
      const canonicalTarget = pageByUrl.get(extracted.canonicalUrl);
      if (canonicalTarget && canonicalTarget.statusCode >= 400) {
        findings.push(
          makeFinding('TECH_CANONICAL_CONFLICT', page.url, {
            url: page.url,
            detectedValue: `canonical="${extracted.canonicalUrl}" returns HTTP ${canonicalTarget.statusCode}`,
            expectedCondition: 'rel="canonical" target should return HTTP 200 OK',
            htmlElement: `<link rel="canonical" href="${extracted.canonicalUrl}">`,
          }),
        );
      } else if (
        page.rawExtracted?.canonicalUrl &&
        page.renderedExtracted?.canonicalUrl &&
        page.rawExtracted.canonicalUrl !== page.renderedExtracted.canonicalUrl
      ) {
        findings.push(
          makeFinding('TECH_CANONICAL_CONFLICT', page.url, {
            url: page.url,
            detectedValue: `Raw canonical "${page.rawExtracted.canonicalUrl}" != Rendered canonical "${page.renderedExtracted.canonicalUrl}"`,
            expectedCondition: 'Raw HTML and rendered DOM must declare identical canonical URLs',
            htmlElement: `<link rel="canonical" href="${page.renderedExtracted.canonicalUrl}">`,
          }),
        );
      }
    }

    // 5. Broken internal links check
    for (const link of extracted.links) {
      if (!link.isInternal || !link.resolvedUrl) continue;
      const targetPage = pageByUrl.get(link.resolvedUrl);
      if (targetPage && targetPage.statusCode >= 400 && targetPage.statusCode < 500) {
        brokenInternalLinksCount++;
        findings.push(
          makeFinding('TECH_BROKEN_INTERNAL_LINKS', page.url, {
            url: page.url,
            detectedValue: `Internal link to "${link.resolvedUrl}" returned HTTP ${targetPage.statusCode} (anchor: "${link.anchorText.slice(0, 80)}")`,
            expectedCondition: 'Internal links should resolve to HTTP 200 OK destinations',
            htmlElement: `<a href="${link.rawHref}">${link.anchorText.slice(0, 80)}</a>`,
          }),
        );
      }
    }

    // 6. JS rendering critical differences & render errors
    if (page.rawVsRenderedDiff?.hasMeaningfulDifference) {
      findings.push(
        makeFinding(
          'TECH_JS_CRITICAL_CONTENT_DIFF',
          page.url,
          {
            url: page.url,
            detectedValue: page.rawVsRenderedDiff.criticalSignals.join(' '),
            expectedCondition: 'Critical metadata, headings, links, and main content should be present in initial raw HTML',
            rawSnapshotKey: page.rawSnapshotKey,
            renderedSnapshotKey: page.renderedSnapshotKey,
            screenshotKey: page.screenshotKey,
          },
          { timestamp: now },
        ),
      );
    }

    if (page.rawExtracted && !page.renderSuccess && page.renderError) {
      findings.push(
        makeFinding('TECH_RENDER_ERRORS', page.url, {
          url: page.url,
          detectedValue: `Render error: ${page.renderError}`,
          expectedCondition: 'Page should render cleanly in headless Chromium without navigation errors',
          screenshotKey: page.screenshotKey,
        }),
      );
    }

    // 7. Structured data validation
    const sdReport = validateStructuredDataBlocks(extracted.structuredData);
    for (const t of sdReport.detectedTypes) structuredDataTypes.add(t);

    for (const inv of sdReport.invalidBlocks) {
      findings.push(
        makeFinding('TECH_INVALID_STRUCTURED_DATA', page.url, {
          url: page.url,
          detectedValue: `Invalid ${inv.format}: ${inv.error}`,
          expectedCondition: 'Valid JSON-LD syntax matching Schema.org vocabulary',
          htmlElement: inv.snippet,
        }),
      );
    }
    for (const elig of sdReport.eligibilityChecks) {
      if (!elig.eligibleForRichResult) {
        findings.push(
          makeFinding('TECH_INVALID_STRUCTURED_DATA', page.url, {
            url: page.url,
            detectedValue: elig.note,
            expectedCondition: `Populate required Google rich-result fields for ${elig.schemaType}`,
          }),
        );
      }
    }
  }

  // Pages discovered in sitemap that had 0 inbound internal links
  const unlinkedSitemapUrls: string[] = [];
  for (const sUrl of input.sitemapUrls) {
    if ((inboundCounts.get(sUrl) ?? 0) === 0 && sUrl !== `${input.seedOrigin}/` && sUrl !== input.seedOrigin) {
      unlinkedSitemapUrls.push(sUrl);
    }
  }

  return {
    findings,
    summary: {
      indexableCount,
      nonIndexableCount,
      brokenInternalLinksCount,
      redirectChainCount,
      soft404CandidateCount,
      unlinkedSitemapUrls,
      structuredDataTypes: Array.from(structuredDataTypes),
    },
  };
}
