import { randomUUID } from 'node:crypto';
import {
  classifyResourceType,
  SCORING_RULES,
  type LinkVerificationStatus,
  type NormalizedFinding,
  type StatusSource,
} from '@seo-auditor/shared';
import { classifyVerificationStatus, type HttpFetchResult } from '@seo-auditor/crawler';
import { getEffectiveExtracted, isEligibleHtmlRecord, type CrawledPageRecord } from './types.js';
import { classifyPageType } from './page-classifier.js';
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

export interface BrokenLinkGroupSummary {
  destinationUrl: string;
  destinationResourceType: string;
  statusCode: number;
  statusSource: StatusSource;
  verificationStatus: LinkVerificationStatus;
  uniqueSourcePagesCount: number;
  totalOccurrences: number;
  sampleSourcePages: string[];
  sampleAnchors: string[];
}

export interface TechnicalDiagnosticsSummary {
  htmlPagesEvaluated: number;
  documentsEvaluated: number;
  indexableCount: number;
  nonIndexableCount: number;
  uniqueBrokenDestinationsCount: number;
  brokenInternalLinkOccurrencesCount: number;
  brokenLinkGroups: BrokenLinkGroupSummary[];
  emailObfuscationOccurrencesCount: number;
  networkUnverifiedCount: number;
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
    provenance: 'directly_observed',
    confidenceExplanation: 'Directly measured from HTTP response, headers, or parsed HTML/DOM.',
    detectionMethod: 'Deterministic HTTP/DOM inspection',
    source: 'CERBOVANT Technical Analyzer',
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
  return /\b(noindex|none)\b/.test(combined);
}

function inferVerificationStatus(page: CrawledPageRecord): LinkVerificationStatus {
  if (page.verificationStatus) return page.verificationStatus;
  const fakeRes: HttpFetchResult = {
    requestUrl: page.url,
    finalUrl: page.finalUrl,
    httpMethod: page.httpMethod ?? 'GET',
    statusCode: page.statusCode,
    statusSource: page.statusSource ?? (page.statusCode > 0 ? 'ORIGIN_HTTP_RESPONSE' : 'TRANSPORT_FAILURE'),
    receivedHttpResponse: page.receivedHttpResponse ?? page.statusCode > 0,
    headers: page.headers,
    bodyBuffer: Buffer.alloc(0),
    bodyText: '',
    contentType: page.contentType,
    responseTimeMs: page.responseTimeMs,
    byteSize: page.responseBytes,
    redirectChain: page.redirectChain,
    hasRedirectLoop: page.hasRedirectLoop,
  };
  return classifyVerificationStatus(fakeRes);
}

export function analyzeTechnicalSeo(input: TechnicalAnalysisInput): {
  findings: NormalizedFinding[];
  summary: TechnicalDiagnosticsSummary;
} {
  const findings: NormalizedFinding[] = [];
  const now = new Date().toISOString();

  // Map URL -> crawled page/resource record
  const pageByUrl = new Map<string, CrawledPageRecord>();
  for (const p of input.pages) {
    pageByUrl.set(p.url, p);
    if (p.finalUrl && !pageByUrl.has(p.finalUrl)) {
      pageByUrl.set(p.finalUrl, p);
    }
  }

  // Track inbound internal links across HTML pages
  const inboundCounts = new Map<string, number>();
  for (const p of input.pages) {
    if (!isEligibleHtmlRecord(p)) continue;
    const ext = getEffectiveExtracted(p);
    if (!ext) continue;
    for (const link of ext.links) {
      if (link.linkType === 'internal_http' && link.resolvedUrl) {
        inboundCounts.set(link.resolvedUrl, (inboundCounts.get(link.resolvedUrl) ?? 0) + 1);
      }
    }
  }

  // Robots.txt & sitemap baseline availability
  if (input.robotsFetchOutcome === 'allowed_missing_4xx' || input.sitemapCount === 0) {
    findings.push(
      makeFinding('TECH_MISSING_SITEMAP_OR_ROBOTS', input.seedOrigin, {
        url: `${input.seedOrigin}/robots.txt`,
        statusCode: input.robotsStatusCode ?? undefined,
        statusSource: input.robotsStatusCode ? 'ORIGIN_HTTP_RESPONSE' : 'TRANSPORT_FAILURE',
        detectedValue: `robotsStatus=${input.robotsStatusCode ?? 'error'}, sitemapsFound=${input.sitemapCount}`,
        expectedCondition: 'Valid /robots.txt (200) and at least one valid XML sitemap',
        apiSource: 'robots_and_sitemap_discovery',
      }),
    );
  }

  let htmlPagesEvaluated = 0;
  let documentsEvaluated = 0;
  let indexableCount = 0;
  let nonIndexableCount = 0;
  let redirectChainCount = 0;
  let soft404CandidateCount = 0;
  let networkUnverifiedCount = 0;
  const structuredDataTypes = new Set<string>();

  // Track grouped link & sitemap issues by root cause
  const brokenDestMap = new Map<
    string,
    {
      target: CrawledPageRecord;
      verificationStatus: LinkVerificationStatus;
      sourcePages: Set<string>;
      occurrences: number;
      anchors: Set<string>;
    }
  >();
  const restrictedDestMap = new Map<
    string,
    { target: CrawledPageRecord; sourcePages: Set<string>; occurrences: number }
  >();
  const emailObfuscationSources = new Set<string>();
  let emailObfuscationOccurrencesCount = 0;

  const sitemap404Urls: string[] = [];
  const sitemapNoindexUrls: string[] = [];
  const sitemapRobotsUrls: string[] = [];
  const sitemapRedirectUrls: string[] = [];

  for (const page of input.pages) {
    const isHtml = isEligibleHtmlRecord(page);
    if (isHtml) htmlPagesEvaluated++;
    else documentsEvaluated++;

    const xRobotsTag = page.headers['x-robots-tag'] ?? null;
    const extracted = isHtml ? getEffectiveExtracted(page) : null;
    const metaRobots = extracted?.metaRobots ?? null;
    const noindex = isNoindexDirective(metaRobots, xRobotsTag);
    const receivedHttp = page.receivedHttpResponse ?? (page.statusCode > 0 && page.statusCode !== 599);
    const statusSource: StatusSource =
      page.statusSource ?? (receivedHttp ? 'ORIGIN_HTTP_RESPONSE' : 'TRANSPORT_FAILURE');

    // Sitemap discrepancy checks must run even for robots-blocked (status 0) or non-200 pages
    if (page.inSitemap) {
      if (page.robotsBlocked) {
        sitemapRobotsUrls.push(page.url);
      } else if (page.statusCode === 404 || page.statusCode === 410) {
        sitemap404Urls.push(page.url);
      } else if (noindex) {
        sitemapNoindexUrls.push(page.url);
      } else if (page.redirectChain.length > 0) {
        sitemapRedirectUrls.push(page.url);
      }
    }

    // 1. Network / transport errors or non-standard 599 vs genuine origin 5xx
    if (!receivedHttp || page.statusCode === 0 || page.statusCode === 599) {
      if (!page.robotsBlocked) {
        networkUnverifiedCount++;
        findings.push(
          makeFinding(
            'TECH_NETWORK_UNVERIFIED',
            page.url,
            {
              url: page.url,
              httpMethod: page.httpMethod ?? 'GET',
              statusCode: page.statusCode,
              statusSource,
              verificationStatus: 'NETWORK_UNVERIFIED',
              detectedValue:
                page.statusCode === 599
                  ? `Non-standard HTTP 599 (${statusSource}${page.proxyInfo ? `, ${page.proxyInfo}` : ''}) — origin attribution uncertain`
                  : `No HTTP response (${statusSource}: ${page.networkErrorCode ?? page.errorMessage ?? 'transport failure'})`,
              expectedCondition: 'Verified origin HTTP response',
              responseHeaders: page.headers,
            },
            {
              confidence: 'MEDIUM',
              provenance: 'inferred',
              confidenceExplanation:
                'Request failed at transport/proxy layer or returned non-standard 599 without confirmed origin 5xx.',
            },
          ),
        );
      }
      nonIndexableCount++;
      continue;
    }

    if (page.statusCode >= 500 && page.statusCode < 599) {
      findings.push(
        makeFinding('TECH_HTTP_5XX', page.url, {
          url: page.url,
          httpMethod: page.httpMethod ?? 'GET',
          statusCode: page.statusCode,
          statusSource,
          verificationStatus: 'CONFIRMED_SERVER_FAILURE',
          detectedValue: `HTTP ${page.statusCode} (${statusSource})`,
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
          httpMethod: page.httpMethod ?? 'GET',
          statusCode: page.statusCode,
          statusSource,
          detectedValue: page.hasRedirectLoop
            ? `Redirect loop (${page.redirectChain.length} hops)`
            : `${page.redirectChain.length} redirect hops -> ${page.finalUrl}`,
          expectedCondition: 'Direct HTTP 200 or at most 1 canonical redirect hop',
          responseHeaders: page.headers,
        }),
      );
    }

    // 3. Soft-404 candidate detection (HTML only, GSC Soft-404 parity)
    if (isHtml && page.statusCode === 200 && extracted && !extracted.isCloudflareChallengePage) {
      const titleLower = (extracted.title ?? '').toLowerCase();
      if (
        (/\b(404|page not found|not found|nothing found)\b/.test(titleLower) && extracted.wordCount < 250) ||
        (extracted.wordCount > 0 && extracted.wordCount < 40 && /\b(not found|no results found|page doesn't exist)\b/i.test(extracted.mainContentText))
      ) {
        soft404CandidateCount++;
        findings.push(
          makeFinding('TECH_SOFT_404', page.url, {
            url: page.url,
            httpMethod: page.httpMethod ?? 'GET',
            statusCode: page.statusCode,
            statusSource,
            detectedValue: `HTTP 200 with soft-404 signals (title="${extracted.title ?? ''}", words=${extracted.wordCount})`,
            expectedCondition: 'Return HTTP 404/410 for missing pages or publish substantive 200 content',
          }),
        );
      }
    }

    if (isHtml && page.statusCode === 200 && !noindex && !page.robotsBlocked) {
      indexableCount++;
    } else {
      nonIndexableCount++;
    }

    if (!extracted) continue;

    // 4. Canonical validation (HTML pages only)
    if (extracted.hasEmptyCanonical) {
      findings.push(
        makeFinding('TECH_CANONICAL_CONFLICT', page.url, {
          url: page.url,
          detectedValue: 'Empty <link rel="canonical" href=""> element detected',
          expectedCondition: 'Valid non-empty canonical URL or omit canonical element',
          htmlElement: '<link rel="canonical" href="">',
        }),
      );
    }
    if (extracted.hasConflictingCanonicals) {
      findings.push(
        makeFinding('TECH_CANONICAL_CONFLICT', page.url, {
          url: page.url,
          detectedValue: `Multiple conflicting canonical tags (${extracted.canonicals.map((c) => c.rawHref).join(' vs ')})`,
          expectedCondition: 'Single unambiguous rel="canonical" target',
        }),
      );
    }

    for (const can of extracted.canonicals) {
      if (can.isEmpty) continue;
      if (can.isPlaceholder) {
        findings.push(
          makeFinding(
            'TECH_CANONICAL_UNVERIFIED',
            page.url,
            {
              url: page.url,
              targetUrl: can.rawHref,
              detectedValue: `Canonical contains template placeholder "${can.rawHref}"`,
              expectedCondition: 'Resolved canonical URL without uninterpolated template tokens',
              htmlElement: `<link rel="canonical" href="${can.rawHref}">`,
            },
            { confidence: 'MEDIUM' },
          ),
        );
        continue;
      }

      if (!can.resolvedUrl) continue;
      if (page.url.startsWith('https://') && (/^http:\/\//i.test(can.rawHref) || can.resolvedUrl.startsWith('http://'))) {
        findings.push(
          makeFinding('TECH_CANONICAL_CONFLICT', page.url, {
            url: page.url,
            targetUrl: can.rawHref,
            detectedValue: `HTTPS page declares insecure HTTP canonical "${can.rawHref}"`,
            expectedCondition: 'HTTPS pages must declare HTTPS canonical URLs',
            htmlElement: `<link rel="canonical" href="${can.rawHref}">`,
          }),
        );
      }
      const canonicalTarget = pageByUrl.get(can.resolvedUrl);
      if (!canonicalTarget) {
        if (can.resolvedUrl !== page.finalUrl && can.resolvedUrl !== page.url) {
          findings.push(
            makeFinding(
              'TECH_CANONICAL_UNVERIFIED',
              page.url,
              {
                url: page.url,
                targetUrl: can.resolvedUrl,
                detectedValue: `Canonical target "${can.resolvedUrl}" was not fetched during crawl`,
                expectedCondition: 'Canonical target verified as indexable HTTP 200',
                htmlElement: `<link rel="canonical" href="${can.rawHref}">`,
              },
              { confidence: 'MEDIUM', provenance: 'inferred' },
            ),
          );
        }
        continue;
      }

      const targetHttpOk = canonicalTarget.receivedHttpResponse ?? canonicalTarget.statusCode > 0;
      const targetNoindex = isNoindexDirective(
        getEffectiveExtracted(canonicalTarget)?.metaRobots ?? null,
        canonicalTarget.headers['x-robots-tag'] ?? null,
      );

      if (targetHttpOk && canonicalTarget.statusCode >= 400 && canonicalTarget.statusCode < 599) {
        findings.push(
          makeFinding('TECH_CANONICAL_CONFLICT', page.url, {
            url: page.url,
            targetUrl: can.resolvedUrl,
            statusCode: canonicalTarget.statusCode,
            statusSource: canonicalTarget.statusSource ?? 'ORIGIN_HTTP_RESPONSE',
            detectedValue: `canonical="${can.resolvedUrl}" returns HTTP ${canonicalTarget.statusCode}`,
            expectedCondition: 'rel="canonical" target should return HTTP 200 OK',
            htmlElement: `<link rel="canonical" href="${can.rawHref}">`,
          }),
        );
      } else if (canonicalTarget.redirectChain.length > 0) {
        findings.push(
          makeFinding(
            'TECH_CANONICAL_CONFLICT',
            page.url,
            {
              url: page.url,
              targetUrl: can.resolvedUrl,
              statusCode: canonicalTarget.statusCode,
              detectedValue: `canonical="${can.resolvedUrl}" redirects (${canonicalTarget.redirectChain.length} hop(s)) -> ${canonicalTarget.finalUrl}`,
              expectedCondition: 'rel="canonical" should point directly to final canonical URL without redirects',
              htmlElement: `<link rel="canonical" href="${can.rawHref}">`,
            },
            { severity: 'Medium' },
          ),
        );
      } else if (targetNoindex || canonicalTarget.robotsBlocked) {
        const isSelfCanonical =
          canonicalTarget.url === page.url ||
          canonicalTarget.finalUrl === page.finalUrl ||
          can.resolvedUrl === page.url ||
          can.resolvedUrl === page.finalUrl;
        // A noindex page with a self-referencing canonical is intentional; only flag if canonical
        // points to a DIFFERENT URL that is noindex/blocked, or if the target is robots-blocked.
        if (!isSelfCanonical || canonicalTarget.robotsBlocked) {
          findings.push(
            makeFinding('TECH_CANONICAL_CONFLICT', page.url, {
              url: page.url,
              targetUrl: can.resolvedUrl,
              detectedValue: `canonical="${can.resolvedUrl}" has conflicting directive (noindex=${targetNoindex}, robotsBlocked=${canonicalTarget.robotsBlocked})`,
              expectedCondition: 'Canonical destination must be crawlable and indexable',
              htmlElement: `<link rel="canonical" href="${can.rawHref}">`,
            }),
          );
        }
      }
    }

    if (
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

    // 4b. Mixed content on HTTPS pages
    if (page.url.startsWith('https://') && extracted.mixedContentUrls && extracted.mixedContentUrls.length > 0) {
      findings.push(
        makeFinding('TECH_MIXED_CONTENT', page.url, {
          url: page.url,
          targetUrl: extracted.mixedContentUrls[0],
          rawOccurrencesCount: extracted.mixedContentUrls.length,
          uniqueSourcePagesCount: 1,
          detectedValue: `${extracted.mixedContentUrls.length} insecure http:// subresource(s) on HTTPS page (sample: ${extracted.mixedContentUrls[0]})`,
          expectedCondition: 'All subresources on HTTPS pages must use HTTPS',
        }),
      );
    }

    // 4c. Indexable HTML technical metadata: lang, viewport, crawl depth, and social tags
    const pageClassification = classifyPageType(page.url, extracted);
    if (!noindex && !pageClassification.isUtilityPage) {
      const missingAttrs: string[] = [];
      if (!extracted.lang) missingAttrs.push('<html lang>');
      if (extracted.viewport === null || extracted.viewport === undefined) missingAttrs.push('<meta name="viewport">');
      if (missingAttrs.length > 0) {
        findings.push(
          makeFinding('TECH_MISSING_LANG_OR_VIEWPORT', page.url, {
            url: page.url,
            detectedValue: `Missing ${missingAttrs.join(' and ')}`,
            expectedCondition: 'Indexable HTML pages should declare <html lang> and <meta name="viewport">',
          }),
        );
      }

      if (page.depth >= 4) {
        findings.push(
          makeFinding('TECH_DEEP_CRAWL_DEPTH', page.url, {
            url: page.url,
            detectedValue: `Crawl depth ${page.depth} (> 3 clicks from homepage)`,
            expectedCondition: 'Keep key indexable pages within crawl depth <= 3',
          }),
        );
      }

      const hasOg = Boolean(extracted.openGraph['og:title'] && extracted.openGraph['og:description']);
      const hasTw = Boolean(extracted.twitterCard['twitter:card']);
      if (!hasOg || !hasTw) {
        const missingSocial = [
          !hasOg ? 'Open Graph (og:title, og:description)' : null,
          !hasTw ? 'Twitter Card (twitter:card)' : null,
        ]
          .filter(Boolean)
          .join(' & ');
        findings.push(
          makeFinding('TECH_MISSING_SOCIAL_META', page.url, {
            url: page.url,
            detectedValue: `Missing ${missingSocial}`,
            expectedCondition: 'Content pages should declare Open Graph and Twitter Card tags',
          }),
        );
      }

      // Validate hreflang alternates (must use valid BCP-47/x-default tag and absolute http(s) URL)
      for (const hl of extracted.hreflangLinks) {
        const validCode = /^(x-default|[a-z]{2,3}(-[a-z0-9]{2,8})*)$/i.test(hl.hreflang);
        const validAbsUrl = /^https?:\/\//i.test(hl.href);
        if (!validCode || !validAbsUrl) {
          findings.push(
            makeFinding(
              'TECH_CANONICAL_UNVERIFIED',
              page.url,
              {
                url: page.url,
                targetUrl: hl.href,
                detectedValue: `Invalid hreflang="${hl.hreflang}" href="${hl.href}"`,
                expectedCondition: 'Hreflang tags require valid language/region codes (or x-default) and absolute http(s) URLs',
                htmlElement: `<link rel="alternate" hreflang="${hl.hreflang}" href="${hl.href}">`,
              },
              { confidence: 'HIGH' },
            ),
          );
          break;
        }
      }
    }

    // 5. Internal link verification + Cloudflare email obfuscation recognition + grouping
    for (const link of extracted.links) {
      if (link.isCloudflareEmailProtection || link.linkType === 'email_obfuscation') {
        emailObfuscationSources.add(page.url);
        emailObfuscationOccurrencesCount++;
        continue;
      }

      if (link.linkType !== 'internal_http' || !link.resolvedUrl) continue;

      const targetPage = pageByUrl.get(link.resolvedUrl);
      if (!targetPage) continue;

      const vStatus = inferVerificationStatus(targetPage);
      if (vStatus === 'CONFIRMED_BROKEN_404' || vStatus === 'CONFIRMED_GONE_410') {
        let entry = brokenDestMap.get(link.resolvedUrl);
        if (!entry) {
          entry = {
            target: targetPage,
            verificationStatus: vStatus,
            sourcePages: new Set<string>(),
            occurrences: 0,
            anchors: new Set<string>(),
          };
          brokenDestMap.set(link.resolvedUrl, entry);
        }
        entry.sourcePages.add(page.url);
        entry.occurrences++;
        if (link.anchorText) entry.anchors.add(link.anchorText.slice(0, 60));
      } else if (vStatus === 'ACCESS_RESTRICTED' || vStatus === 'RATE_LIMITED') {
        let entry = restrictedDestMap.get(link.resolvedUrl);
        if (!entry) {
          entry = { target: targetPage, sourcePages: new Set<string>(), occurrences: 0 };
          restrictedDestMap.set(link.resolvedUrl, entry);
        }
        entry.sourcePages.add(page.url);
        entry.occurrences++;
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

    // 7. Structured data validation (HTML pages only, page-type aware + entity conflict check)
    const pageClass = classifyPageType(page.url, extracted);
    const sdReport = validateStructuredDataBlocks(extracted.structuredData, pageClass.pageType);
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
    for (const conflict of sdReport.entityConflicts) {
      findings.push(
        makeFinding('TECH_INVALID_STRUCTURED_DATA', page.url, {
          url: page.url,
          detectedValue: conflict.note,
          expectedCondition: `Consistent single ${conflict.schemaType} entity identity per page`,
        }),
      );
    }
  }

  // Emit grouped broken internal links (1 finding per unique broken destination!)
  const brokenLinkGroups: BrokenLinkGroupSummary[] = [];
  let brokenInternalLinkOccurrencesCount = 0;

  for (const [destUrl, grp] of brokenDestMap.entries()) {
    const samplePages = Array.from(grp.sourcePages).slice(0, 10);
    const sampleAnchors = Array.from(grp.anchors).slice(0, 5);
    const destType = grp.target.resourceType ?? classifyResourceType(destUrl, grp.target.contentType);
    const statusSrc = grp.target.statusSource ?? 'ORIGIN_HTTP_RESPONSE';

    brokenInternalLinkOccurrencesCount += grp.occurrences;
    brokenLinkGroups.push({
      destinationUrl: destUrl,
      destinationResourceType: destType,
      statusCode: grp.target.statusCode,
      statusSource: statusSrc,
      verificationStatus: grp.verificationStatus,
      uniqueSourcePagesCount: grp.sourcePages.size,
      totalOccurrences: grp.occurrences,
      sampleSourcePages: samplePages,
      sampleAnchors,
    });

    findings.push(
      makeFinding('TECH_BROKEN_INTERNAL_LINKS', destUrl, {
        url: samplePages[0] ?? destUrl,
        targetUrl: destUrl,
        httpMethod: grp.target.httpMethod ?? 'GET',
        statusCode: grp.target.statusCode,
        statusSource: statusSrc,
        verificationStatus: grp.verificationStatus,
        sourcePagesSample: samplePages,
        uniqueSourcePagesCount: grp.sourcePages.size,
        rawOccurrencesCount: grp.occurrences,
        detectedValue: `1 unique broken destination (${destType}, HTTP ${grp.target.statusCode}, ${grp.verificationStatus}) appears across ${grp.sourcePages.size} page(s) and ${grp.occurrences} link occurrence(s)${sampleAnchors.length > 0 ? ` (anchors: ${sampleAnchors.join(', ')})` : ''}`,
        expectedCondition: 'Internal links should resolve to HTTP 200 OK destinations',
        responseHeaders: grp.target.headers,
      }),
    );
  }

  // Emit grouped 403/429 access-restricted destinations (never marked broken 404!)
  for (const [destUrl, grp] of restrictedDestMap.entries()) {
    const samplePages = Array.from(grp.sourcePages).slice(0, 5);
    findings.push(
      makeFinding(
        'TECH_ACCESS_RESTRICTED_OR_RATE_LIMITED',
        destUrl,
        {
          url: samplePages[0] ?? destUrl,
          targetUrl: destUrl,
          httpMethod: grp.target.httpMethod ?? 'GET',
          statusCode: grp.target.statusCode,
          statusSource: grp.target.statusSource ?? 'ORIGIN_HTTP_RESPONSE',
          verificationStatus: grp.target.statusCode === 429 ? 'RATE_LIMITED' : 'ACCESS_RESTRICTED',
          sourcePagesSample: samplePages,
          uniqueSourcePagesCount: grp.sourcePages.size,
          rawOccurrencesCount: grp.occurrences,
          detectedValue: `HTTP ${grp.target.statusCode} across ${grp.sourcePages.size} source page(s) (${grp.occurrences} occurrences) — access/rate-limited, not classified as broken 404`,
          expectedCondition: 'Verify crawler access policy if public indexing is intended',
          responseHeaders: grp.target.headers,
        },
        { confidence: 'MEDIUM' },
      ),
    );
  }

  // Emit single grouped informational finding for Cloudflare email obfuscation
  if (emailObfuscationOccurrencesCount > 0) {
    const sampleSrc = Array.from(emailObfuscationSources).slice(0, 5);
    findings.push(
      makeFinding('TECH_EMAIL_OBFUSCATION_INFO', sampleSrc[0] ?? input.seedOrigin, {
        url: sampleSrc[0] ?? input.seedOrigin,
        verificationStatus: 'SPECIAL_LINK',
        sourcePagesSample: sampleSrc,
        uniqueSourcePagesCount: emailObfuscationSources.size,
        rawOccurrencesCount: emailObfuscationOccurrencesCount,
        detectedValue: `Email address protected by Cloudflare email obfuscation — not evaluated as a normal webpage link (${emailObfuscationOccurrencesCount} occurrence(s) across ${emailObfuscationSources.size} page(s)).`,
        expectedCondition: 'Informational classification only (not a broken link)',
      }),
    );
  }

  // Emit grouped Sitemap root-cause findings instead of uncontrolled per-URL duplicates
  if (sitemap404Urls.length > 0) {
    findings.push(
      makeFinding('TECH_SITEMAP_404', input.seedOrigin, {
        url: `${input.seedOrigin}/sitemap.xml`,
        sourcePagesSample: sitemap404Urls.slice(0, 10),
        uniqueSourcePagesCount: sitemap404Urls.length,
        rawOccurrencesCount: sitemap404Urls.length,
        detectedValue: `${sitemap404Urls.length} sitemap URL(s) returned confirmed 404/410 (sample: ${sitemap404Urls.slice(0, 3).join(', ')})`,
        expectedCondition: 'XML sitemap entries must return HTTP 200 OK',
      }),
    );
  }
  if (sitemapNoindexUrls.length > 0) {
    findings.push(
      makeFinding('TECH_NOINDEX_IN_SITEMAP', input.seedOrigin, {
        url: `${input.seedOrigin}/sitemap.xml`,
        sourcePagesSample: sitemapNoindexUrls.slice(0, 10),
        uniqueSourcePagesCount: sitemapNoindexUrls.length,
        rawOccurrencesCount: sitemapNoindexUrls.length,
        detectedValue: `${sitemapNoindexUrls.length} sitemap URL(s) declare noindex (sample: ${sitemapNoindexUrls.slice(0, 3).join(', ')})`,
        expectedCondition: 'Sitemap URLs must not conflict with noindex directives',
      }),
    );
  }
  if (sitemapRobotsUrls.length > 0) {
    findings.push(
      makeFinding('TECH_SITEMAP_ROBOTS_CONFLICT', input.seedOrigin, {
        url: `${input.seedOrigin}/sitemap.xml`,
        sourcePagesSample: sitemapRobotsUrls.slice(0, 10),
        uniqueSourcePagesCount: sitemapRobotsUrls.length,
        rawOccurrencesCount: sitemapRobotsUrls.length,
        detectedValue: `${sitemapRobotsUrls.length} sitemap URL(s) are blocked by robots.txt (sample: ${sitemapRobotsUrls.slice(0, 3).join(', ')})`,
        expectedCondition: 'Sitemap URLs should be crawlable under robots.txt',
      }),
    );
  }
  if (sitemapRedirectUrls.length > 0) {
    findings.push(
      makeFinding('TECH_SITEMAP_REDIRECT', input.seedOrigin, {
        url: `${input.seedOrigin}/sitemap.xml`,
        sourcePagesSample: sitemapRedirectUrls.slice(0, 10),
        uniqueSourcePagesCount: sitemapRedirectUrls.length,
        rawOccurrencesCount: sitemapRedirectUrls.length,
        detectedValue: `${sitemapRedirectUrls.length} sitemap URL(s) redirect (3xx) instead of final 200 URLs (sample: ${sitemapRedirectUrls.slice(0, 3).join(', ')})`,
        expectedCondition: 'XML sitemaps should reference final canonical HTTP 200 URLs',
      }),
    );
  }

  // Pages discovered in sitemap that had 0 inbound internal links
  const unlinkedSitemapUrls: string[] = [];
  for (const sUrl of input.sitemapUrls) {
    if ((inboundCounts.get(sUrl) ?? 0) === 0 && sUrl !== `${input.seedOrigin}/` && sUrl !== input.seedOrigin) {
      unlinkedSitemapUrls.push(sUrl);
    }
  }
  if (unlinkedSitemapUrls.length > 0 && input.pages.length >= 3) {
    findings.push(
      makeFinding('TECH_ORPHAN_SITEMAP_PAGES', input.seedOrigin, {
        url: `${input.seedOrigin}/sitemap.xml`,
        sourcePagesSample: unlinkedSitemapUrls.slice(0, 10),
        uniqueSourcePagesCount: unlinkedSitemapUrls.length,
        rawOccurrencesCount: unlinkedSitemapUrls.length,
        detectedValue: `${unlinkedSitemapUrls.length} sitemap URL(s) have 0 inbound internal links (sample: ${unlinkedSitemapUrls.slice(0, 3).join(', ')})`,
        expectedCondition: 'Important sitemap pages should receive at least one internal link',
      }),
    );
  }

  return {
    findings,
    summary: {
      htmlPagesEvaluated,
      documentsEvaluated,
      indexableCount,
      nonIndexableCount,
      uniqueBrokenDestinationsCount: brokenLinkGroups.length,
      brokenInternalLinkOccurrencesCount,
      brokenLinkGroups,
      emailObfuscationOccurrencesCount,
      networkUnverifiedCount,
      redirectChainCount,
      soft404CandidateCount,
      unlinkedSitemapUrls,
      structuredDataTypes: Array.from(structuredDataTypes),
    },
  };
}
