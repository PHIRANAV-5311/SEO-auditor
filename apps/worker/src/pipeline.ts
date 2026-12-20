import { randomUUID } from 'node:crypto';
import {
  classifyResourceType,
  classifyTelemetryPageType,
  CURRENT_RUBRIC,
  DEFAULT_AUDIT_CONFIG,
  getCrawlerIdentity,
  isUrlInScope,
  normalizeUrlPreserveParams,
  validateCrawlInvariants,
  type AuditConfig,
  type AuditProgressEvent,
  type AuditStatus,
  type CrawlCoverageSummary,
  type CrawlerTelemetryEvent,
  type DetailedCrawlMetrics,
  type DiscoverySource,
  type NormalizedFinding,
  type ResourceType,
} from '@seo-auditor/shared';
import {
  auditEvents,
  auditFindings,
  audits,
  crawledPages,
  crawlSessions,
  discoveredUrls,
  eq,
  and,
  desc,
  findingEvidence,
  fixStates,
  httpResponses,
  integrationConnections,
  overallScores,
  pageSnapshots,
  pillarScores,
  providerResponses,
  recommendations,
  redirectChains,
  renderSnapshots,
  reportArtifacts,
  robotsSnapshots,
  sitemapRecords,
  type AppDatabase,
} from '@seo-auditor/database';
import {
  classifyVerificationStatus,
  decodeSitemapBuffer,
  evaluateCrawlerRegistryAccess,
  evaluateRobotsUrl,
  extractHtmlData,
  MAX_SITEMAP_INDEX_DEPTH,
  parseRobotsTxt,
  parseSitemapXml,
  safeHttpFetch,
  verifyDestinationHeadFirst,
  type ParsedRobotsTxt,
  type RobotsFetchOutcome,
  type SsrfValidationOptions,
} from '@seo-auditor/crawler';
import { compareRawVsRendered, PlaywrightRenderer } from '@seo-auditor/renderer';
import {
  analyzeOnPageSeo,
  analyzeTechnicalSeo,
  isEligibleHtmlRecord,
  isNoindexDirective,
  type CrawledPageRecord,
} from '@seo-auditor/seo-engine';
import { runSpeedAnalysis } from '@seo-auditor/speed-engine';
import { analyzeAeoReadiness, inspectLlmsTxt } from '@seo-auditor/aeo-engine';
import { runBacklinkAnalysis } from '@seo-auditor/backlink-engine';
import { decryptCredentials, fetchAiVisibilityReport } from '@seo-auditor/integrations';
import {
  calculateOverallScores,
  generatePrioritizedRecommendations,
  simulateScoreProjection,
  type PillarAvailabilityMap,
} from '@seo-auditor/scoring-engine';
import { generateAuditPdfBuffer, ObjectStorageService } from '@seo-auditor/report-engine';

export interface PipelineDependencies {
  db: AppDatabase;
  storage: ObjectStorageService;
  publishProgress?: (event: AuditProgressEvent) => Promise<void> | void;
  ssrfOptions?: SsrfValidationOptions;
  renderer?: PlaywrightRenderer;
  fetchImpl?: typeof fetch;
  maxRenderPages?: number;
}

class AuditCancelledError extends Error {
  constructor() {
    super('Audit was cancelled by user.');
    this.name = 'AuditCancelledError';
  }
}

export async function executeAuditPipeline(
  deps: PipelineDependencies,
  auditId: string,
): Promise<void> {
  const { db, storage } = deps;
  const ssrfOptions = deps.ssrfOptions ?? {};
  const userAgent = getCrawlerIdentity().userAgent;

  const [auditRow] = await db.select().from(audits).where(eq(audits.id, auditId));
  if (!auditRow) {
    throw new Error(`Audit ${auditId} not found`);
  }

  const config: AuditConfig = {
    ...DEFAULT_AUDIT_CONFIG,
    ...(auditRow.configJson ?? {}),
  };

  const emitProgress = async (
    stage: AuditStatus,
    message: string,
    metrics?: AuditProgressEvent['metrics'],
    telemetry?: CrawlerTelemetryEvent,
  ) => {
    await db
      .update(audits)
      .set({ status: stage, currentStage: stage, updatedAt: new Date() })
      .where(eq(audits.id, auditId));

    const eventId = randomUUID();
    const now = new Date();
    const persistedMetrics =
      metrics || telemetry
        ? ({
            ...(metrics ?? {}),
            ...(telemetry ? { telemetry } : {}),
          } as Record<string, unknown>)
        : null;

    await db.insert(auditEvents).values({
      id: eventId,
      auditId,
      stage,
      message,
      metricsJson: persistedMetrics,
      createdAt: now,
    });

    if (deps.publishProgress) {
      await deps.publishProgress({
        id: eventId,
        auditId,
        stage,
        message,
        metrics,
        telemetry,
        timestamp: now.toISOString(),
      });
    }
  };

  const assertNotCancelled = async () => {
    const [fresh] = await db.select({ status: audits.status }).from(audits).where(eq(audits.id, auditId));
    if (fresh?.status === 'cancelled') {
      throw new AuditCancelledError();
    }
  };

  let ownRenderer: PlaywrightRenderer | null = null;
  try {
    await db
      .update(audits)
      .set({
        startedAt: new Date(),
        status: 'initializing',
        currentStage: 'initializing',
        rubricVersion: CURRENT_RUBRIC.version,
      })
      .where(eq(audits.id, auditId));

    await db
      .insert(crawlSessions)
      .values({ auditId, status: 'running' })
      .onConflictDoNothing();

    const seedNormalized = normalizeUrlPreserveParams(auditRow.targetUrl);
    const seedOrigin = seedNormalized.origin;
    await emitProgress(
      'initializing',
      `Initializing audit for ${auditRow.targetUrl}`,
      undefined,
      {
        eventType: 'crawl_started',
        auditId,
        sourceUrl: seedNormalized.normalizedUrl,
        destinationUrl: seedNormalized.normalizedUrl,
        timestamp: new Date().toISOString(),
        crawlDepth: 0,
        discoveryMethod: 'seed',
        isInternal: true,
        pageType: 'homepage',
      },
    );
    await assertNotCancelled();

    // Load organization integrations
    const encSecret = process.env.INTEGRATION_ENCRYPTION_KEY ?? process.env.AUTH_SECRET ?? 'dev-secret-change-me';
    const orgIntegrations = await db
      .select()
      .from(integrationConnections)
      .where(eq(integrationConnections.organizationId, auditRow.organizationId));

    const decryptedCreds: Record<string, { apiKey?: string; accessToken?: string; metadata?: Record<string, string> }> = {};
    for (const conn of orgIntegrations) {
      try {
        decryptedCreds[conn.provider] = decryptCredentials(conn.encryptedCredentials, encSecret);
      } catch {
        // Ignore unreadable legacy credentials
      }
    }

    // STAGE 1: ROBOTS & SITEMAP DISCOVERY
    await emitProgress('discovering', 'Fetching robots.txt and discovering XML sitemaps...');
    const robotsUrl = `${seedOrigin}/robots.txt`;

    let parsedRobots: ParsedRobotsTxt | null = null;
    let robotsOutcome: RobotsFetchOutcome = 'network_error';
    let robotsStatusCode: number | null = null;

    try {
      const robotsRes = await safeHttpFetch(robotsUrl, {
        userAgent,
        timeoutMs: config.requestTimeoutMs,
        maxBytes: 600 * 1024,
        ssrfOptions,
      });
      robotsStatusCode = robotsRes.statusCode;
      const robotsCt = (robotsRes.contentType || '').toLowerCase();
      const robotsTrimmed = robotsRes.bodyText.trim();
      const robotsIsHtmlFallback =
        robotsCt.includes('text/html') ||
        robotsCt.includes('application/xhtml+xml') ||
        /^<!doctype\s+html/i.test(robotsTrimmed) ||
        /^<html[\s>]/i.test(robotsTrimmed);

      if (robotsRes.statusCode >= 200 && robotsRes.statusCode < 300 && !robotsIsHtmlFallback) {
        parsedRobots = parseRobotsTxt(robotsRes.bodyText);
        robotsOutcome = 'parsed';
      } else if (robotsIsHtmlFallback || (robotsRes.statusCode >= 400 && robotsRes.statusCode < 500)) {
        robotsOutcome = 'allowed_missing_4xx';
      } else if (robotsRes.statusCode >= 500) {
        robotsOutcome = 'temporarily_unavailable_5xx';
      }
    } catch {
      robotsOutcome = 'network_error';
    }

    const crawlerAccess = evaluateCrawlerRegistryAccess(parsedRobots, robotsOutcome, seedNormalized.normalizedUrl);
    await db.insert(robotsSnapshots).values({
      auditId,
      robotsUrl,
      statusCode: robotsStatusCode,
      fetchOutcome: robotsOutcome,
      rawContent: parsedRobots ? JSON.stringify(parsedRobots.groups) : null,
      sitemapsJson: parsedRobots?.sitemaps ?? [],
      crawlerAccessJson: crawlerAccess as unknown as Record<string, unknown>,
    });

    // Discover sitemaps
    const candidateSitemaps = new Set<string>(parsedRobots?.sitemaps ?? []);
    if (candidateSitemaps.size === 0) {
      candidateSitemaps.add(`${seedOrigin}/sitemap.xml`);
    }

    const processedSitemaps = new Set<string>();
    const sitemapUrlsSet = new Set<string>();
    const sitemapErrors: Array<{ sitemapUrl: string; reason: string }> = [];

    interface CrawlQueueItem {
      url: string;
      depth: number;
      source: DiscoverySource;
      inSitemap: boolean;
      predictedType: ResourceType;
      parentUrl?: string;
      anchorText?: string;
    }

    const htmlQueue: CrawlQueueItem[] = [
      {
        url: seedNormalized.normalizedUrl,
        depth: 0,
        source: 'seed',
        inSitemap: false,
        predictedType: 'HTML_PAGE',
        parentUrl: seedNormalized.normalizedUrl,
      },
    ];
    const assetQueue: CrawlQueueItem[] = [];
    const seenUrls = new Map<
      string,
      { depth: number; source: DiscoverySource; inSitemap: boolean; predictedType: ResourceType; parentUrl?: string; anchorText?: string }
    >();
    seenUrls.set(seedNormalized.normalizedUrl, {
      depth: 0,
      source: 'seed',
      inSitemap: false,
      predictedType: 'HTML_PAGE',
      parentUrl: seedNormalized.normalizedUrl,
    });

    let outOfScopeUrlsCount = 0;
    let emailObfuscationLinksCount = 0;
    let emittedRouteEvents = 0;

    const enqueueDiscoveredUrl = (
      url: string,
      depth: number,
      source: DiscoverySource,
      inSitemap: boolean,
      parentUrl?: string,
      anchorText?: string,
    ) => {
      const predictedType = classifyResourceType(url);
      if (predictedType === 'EMAIL_OBFUSCATION') {
        emailObfuscationLinksCount++;
        return;
      }
      if (seenUrls.has(url)) {
        if (inSitemap) seenUrls.get(url)!.inSitemap = true;
        return;
      }
      const isHtmlCandidate = predictedType === 'HTML_PAGE' || predictedType === 'UNKNOWN';
      if (isHtmlCandidate && htmlQueue.length >= config.maxPages * 2) return;
      if (!isHtmlCandidate && assetQueue.length >= Math.min(config.maxPages * 2, 1500)) return;

      seenUrls.set(url, { depth, source, inSitemap, predictedType, parentUrl, anchorText });
      if (isHtmlCandidate) {
        htmlQueue.push({ url, depth, source, inSitemap, predictedType, parentUrl, anchorText });
      } else {
        assetQueue.push({ url, depth, source, inSitemap, predictedType, parentUrl, anchorText });
      }
    };

    const enqueueSitemapRecursive = async (sitemapUrl: string, depth: number) => {
      if (depth > MAX_SITEMAP_INDEX_DEPTH || processedSitemaps.has(sitemapUrl)) return;
      processedSitemaps.add(sitemapUrl);

      try {
        const res = await safeHttpFetch(sitemapUrl, {
          userAgent,
          timeoutMs: config.requestTimeoutMs,
          maxBytes: 25 * 1024 * 1024,
          ssrfOptions,
        });
        if (!res.receivedHttpResponse || res.statusCode < 200 || res.statusCode >= 300) {
          await db.insert(sitemapRecords).values({
            auditId,
            sitemapUrl,
            isIndex: false,
            statusCode: res.receivedHttpResponse ? res.statusCode : 0,
            urlCount: 0,
            errorCount: 1,
            errorsJson: [res.receivedHttpResponse ? `HTTP ${res.statusCode}` : (res.errorMessage ?? 'Network error')],
          });
          return;
        }
        const xmlText = decodeSitemapBuffer(res.bodyBuffer, res.contentType, sitemapUrl);
        const parsed = parseSitemapXml(xmlText, sitemapUrl, seedOrigin);
        for (const err of parsed.errors) sitemapErrors.push(err);

        await db.insert(sitemapRecords).values({
          auditId,
          sitemapUrl,
          isIndex: parsed.isIndex,
          statusCode: res.statusCode,
          urlCount: parsed.urls.length,
          errorCount: parsed.errors.length,
          errorsJson: parsed.errors.map((e) => e.reason),
        });

        for (const child of parsed.childSitemaps) {
          await enqueueSitemapRecursive(child, depth + 1);
        }

        for (const entry of parsed.urls) {
          if (entry.crossHost && config.scopePolicy === 'same_origin') {
            outOfScopeUrlsCount++;
            continue;
          }
          sitemapUrlsSet.add(entry.normalizedUrl);
          const scope = isUrlInScope(
            entry.normalizedUrl,
            seedOrigin,
            config.scopePolicy,
            config.approvedSubdomains,
            config.includePatterns,
            config.excludePatterns,
          );
          if (!scope.allowed) {
            outOfScopeUrlsCount++;
            continue;
          }

          enqueueDiscoveredUrl(
            entry.normalizedUrl,
            1,
            parsed.isIndex ? 'sitemap_index' : 'sitemap_xml',
            true,
          );
        }
      } catch (err) {
        sitemapErrors.push({ sitemapUrl, reason: (err as Error).message });
      }
    };

    for (const sm of candidateSitemaps) {
      await enqueueSitemapRecursive(sm, 0);
    }

    await emitProgress('discovering', `Discovered ${seenUrls.size} URL(s) across seed and sitemaps`, {
      discovered: seenUrls.size,
      totalTarget: config.maxPages,
    });

    // STAGE 2A: HTML CRAWLING (maxPages counts ONLY eligible HTML pages!)
    const crawledRecords: CrawledPageRecord[] = [];
    const inboundCounts = new Map<string, number>();
    let fetchAttempts = 0;
    let fetchedCount = 0;
    let htmlFetchedCount = 0;
    let eligibleHtml200Count = 0;
    let indexableHtmlCount = 0;
    let robotsBlockedCount = 0;
    let failedCount = 0;
    let unverifiedRequestsCount = 0;
    let skippedCount = 0;
    let redirectedCount = 0;
    let sitemapOnlyCount = 0;
    let internalLinkCount = 0;
    let jsDiscoveredCount = 0;

    let queueIdx = 0;
    let inFlight = 0;
    let htmlFetchBudget: number = config.maxPages;
    const activeBatch = async () => {
      while (htmlFetchedCount + inFlight < htmlFetchBudget) {
        const item = queueIdx < htmlQueue.length ? htmlQueue[queueIdx++] : undefined;
        if (!item) {
          if (inFlight > 0) {
            await new Promise((r) => setTimeout(r, 15));
            continue;
          }
          break;
        }
        inFlight++;
        try {
          await assertNotCancelled();

          if (item.depth > config.maxDepth) {
            skippedCount++;
            await db
              .insert(discoveredUrls)
              .values({
                auditId,
                originalUrl: item.url,
                normalizedUrl: item.url,
                discoverySource: item.source,
                depth: item.depth,
                outcome: 'skipped',
                skipReason: `Exceeded maxDepth (${config.maxDepth})`,
                inSitemap: item.inSitemap,
              })
              .onConflictDoNothing();
            continue;
          }

          const robotsEval = evaluateRobotsUrl({
            parsed: parsedRobots,
            fetchOutcome: robotsOutcome,
            url: item.url,
            userAgent,
            mode: 'rep',
          });

          if (robotsEval.allowed === false) {
            robotsBlockedCount++;
            await db
              .insert(discoveredUrls)
              .values({
                auditId,
                originalUrl: item.url,
                normalizedUrl: item.url,
                discoverySource: item.source,
                depth: item.depth,
                outcome: 'robots_blocked',
                skipReason: robotsEval.matchedRule ?? 'Disallowed by robots.txt',
                inSitemap: item.inSitemap,
              })
              .onConflictDoNothing();

            crawledRecords.push({
              url: item.url,
              finalUrl: item.url,
              httpMethod: 'GET',
              statusCode: 0,
              statusSource: 'UNKNOWN_RESPONSE_SOURCE',
              receivedHttpResponse: false,
              resourceType: item.predictedType,
              contentType: '',
              headers: {},
              responseTimeMs: 0,
              responseBytes: 0,
              depth: item.depth,
              inSitemap: item.inSitemap,
              robotsBlocked: true,
              robotsMatchedRule: robotsEval.matchedRule,
              redirectChain: [],
              hasRedirectLoop: false,
              rawExtracted: null,
              renderedExtracted: null,
              renderSuccess: false,
              consoleErrors: [],
              failedResources: [],
              rawVsRenderedDiff: null,
            });
            continue;
          }

          fetchAttempts++;
          try {
            const res = await safeHttpFetch(item.url, {
              userAgent,
              timeoutMs: config.requestTimeoutMs,
              skipBodyOnNonText: true,
              ssrfOptions,
            });

            if (!res.receivedHttpResponse) {
              failedCount++;
              unverifiedRequestsCount++;
              await db
                .insert(discoveredUrls)
                .values({
                  auditId,
                  originalUrl: item.url,
                  normalizedUrl: item.url,
                  discoverySource: item.source,
                  depth: item.depth,
                  outcome: 'failed',
                  skipReason: `${res.statusSource}: ${res.errorMessage ?? res.networkErrorCode ?? 'transport failure'}`,
                  inSitemap: item.inSitemap,
                })
                .onConflictDoNothing();

              crawledRecords.push({
                url: item.url,
                finalUrl: res.finalUrl,
                httpMethod: res.httpMethod,
                statusCode: 0,
                statusSource: res.statusSource,
                receivedHttpResponse: false,
                networkErrorCode: res.networkErrorCode,
                errorMessage: res.errorMessage,
                resourceType: item.predictedType,
                verificationStatus: 'NETWORK_UNVERIFIED',
                contentType: res.contentType,
                headers: res.headers,
                responseTimeMs: res.responseTimeMs,
                responseBytes: 0,
                depth: item.depth,
                inSitemap: item.inSitemap,
                robotsBlocked: false,
                redirectChain: res.redirectChain,
                hasRedirectLoop: res.hasRedirectLoop,
                rawExtracted: null,
                renderedExtracted: null,
                renderSuccess: false,
                consoleErrors: [],
                failedResources: [],
                rawVsRenderedDiff: null,
              });
              continue;
            }

            fetchedCount++;
            const actualType = classifyResourceType(res.finalUrl, res.contentType);
            const isHtml = actualType === 'HTML_PAGE';
            if (isHtml) {
              htmlFetchedCount++;
              if (res.statusCode === 200) eligibleHtml200Count++;
            }

            if (res.redirectChain.length > 0) {
              redirectedCount++;
              await db.insert(redirectChains).values({
                auditId,
                startUrl: item.url,
                finalUrl: res.finalUrl,
                hopCount: res.redirectChain.length,
                hasLoop: res.hasRedirectLoop,
                hopsJson: res.redirectChain,
              });
            }

            const rawExtracted = isHtml && res.bodyText ? extractHtmlData(res.bodyText, res.finalUrl) : null;

            const [discRow] = await db
              .insert(discoveredUrls)
              .values({
                auditId,
                originalUrl: item.url,
                normalizedUrl: item.url,
                discoverySource: item.source,
                depth: item.depth,
                outcome: res.redirectChain.length > 0 ? 'redirected' : 'fetched',
                inSitemap: item.inSitemap,
              })
              .onConflictDoNothing()
              .returning({ id: discoveredUrls.id });

            if (item.source === 'sitemap_xml' || item.source === 'sitemap_index') sitemapOnlyCount++;
            if (item.source === 'internal_html_link') internalLinkCount++;

            const xRobots = res.headers['x-robots-tag'] ?? null;
            const isIndexable =
              isHtml && res.statusCode === 200 && !isNoindexDirective(rawExtracted?.metaRobots ?? null, xRobots);
            if (isIndexable) indexableHtmlCount++;

            const [pageRow] = await db
              .insert(crawledPages)
              .values({
                auditId,
                discoveredUrlId: discRow?.id ?? null,
                url: item.url,
                finalUrl: res.finalUrl,
                statusCode: res.statusCode,
                contentType: res.contentType,
                responseTimeMs: res.responseTimeMs,
                responseBytes: res.byteSize,
                title: rawExtracted?.title ?? null,
                metaDescription: rawExtracted?.metaDescription ?? null,
                canonicalUrl: rawExtracted?.canonicalUrl ?? null,
                metaRobots: rawExtracted?.metaRobots ?? null,
                xRobotsTag: xRobots,
                h1Text: rawExtracted?.h1Texts[0] ?? null,
                wordCount: rawExtracted?.wordCount ?? 0,
                isIndexable,
                extractedDataJson: (rawExtracted as unknown as Record<string, unknown>) ?? null,
              })
              .onConflictDoNothing()
              .returning({ id: crawledPages.id });

            await db.insert(httpResponses).values({
              auditId,
              crawledPageId: pageRow?.id ?? null,
              requestUrl: item.url,
              finalUrl: res.finalUrl,
              statusCode: res.statusCode,
              headersJson: res.headers,
              responseTimeMs: res.responseTimeMs,
              contentLengthBytes: res.byteSize,
            });

            let rawSnapshotKey: string | undefined;
            if (isHtml && res.bodyBuffer.byteLength > 0 && pageRow?.id) {
              const snapKey = `audits/${auditId}/raw/${pageRow.id}.html`;
              const stored = await storage.putObject(snapKey, res.bodyBuffer, 'text/html; charset=utf-8');
              rawSnapshotKey = stored.key;
              await db.insert(pageSnapshots).values({
                auditId,
                crawledPageId: pageRow.id,
                storageKey: stored.key,
                sha256: stored.sha256,
                byteSize: stored.byteSize,
              });
            }

            // Enqueue internal HTTP links (skipping email obfuscation & out-of-scope URLs)
            if (rawExtracted) {
              for (const link of rawExtracted.links) {
                if (link.isCloudflareEmailProtection || link.linkType === 'email_obfuscation') {
                  emailObfuscationLinksCount++;
                  continue;
                }
                if (link.linkType !== 'internal_http' || !link.resolvedUrl) continue;
                inboundCounts.set(link.resolvedUrl, (inboundCounts.get(link.resolvedUrl) ?? 0) + 1);
                const scope = isUrlInScope(
                  link.resolvedUrl,
                  seedOrigin,
                  config.scopePolicy,
                  config.approvedSubdomains,
                  config.includePatterns,
                  config.excludePatterns,
                );
                if (!scope.allowed) {
                  outOfScopeUrlsCount++;
                  continue;
                }
                enqueueDiscoveredUrl(
                  link.resolvedUrl,
                  item.depth + 1,
                  'internal_html_link',
                  sitemapUrlsSet.has(link.resolvedUrl),
                  item.url,
                  link.anchorText,
                );
              }
            }

            crawledRecords.push({
              url: item.url,
              finalUrl: res.finalUrl,
              httpMethod: res.httpMethod,
              statusCode: res.statusCode,
              statusSource: res.statusSource,
              receivedHttpResponse: res.receivedHttpResponse,
              proxyInfo: res.proxyInfo,
              resourceType: actualType,
              verificationStatus: classifyVerificationStatus(res),
              contentType: res.contentType,
              headers: res.headers,
              responseTimeMs: res.responseTimeMs,
              responseBytes: res.byteSize,
              depth: item.depth,
              inSitemap: item.inSitemap,
              robotsBlocked: false,
              redirectChain: res.redirectChain,
              hasRedirectLoop: res.hasRedirectLoop,
              rawExtracted,
              renderedExtracted: null,
              renderSuccess: false,
              consoleErrors: [],
              failedResources: [],
              rawVsRenderedDiff: null,
              rawSnapshotKey,
            });

            if (htmlFetchedCount % 5 === 0 || htmlFetchedCount === 1 || res.redirectChain.length > 0 || res.statusCode >= 400) {
              const shouldEmitTelemetry = emittedRouteEvents < 180;
              if (shouldEmitTelemetry) emittedRouteEvents++;
              const routeEventType =
                res.statusCode >= 400
                  ? 'crawl_error'
                  : res.redirectChain.length > 0
                    ? 'redirect_detected'
                    : 'url_response_received';
              await emitProgress(
                'crawling',
                `${htmlFetchedCount} of ${Math.min(htmlQueue.length, config.maxPages)} HTML pages fetched (${fetchedCount} total URLs)`,
                {
                  discovered: seenUrls.size,
                  fetched: fetchedCount,
                  htmlFetched: htmlFetchedCount,
                  failed: failedCount,
                  blocked: robotsBlockedCount,
                  totalTarget: Math.min(htmlQueue.length, config.maxPages),
                },
                shouldEmitTelemetry
                  ? {
                      eventType: routeEventType,
                      auditId,
                      urlId: discRow?.id,
                      sourceUrl: item.parentUrl ?? seedNormalized.normalizedUrl,
                      destinationUrl: item.url,
                      timestamp: new Date().toISOString(),
                      httpStatus: res.statusCode,
                      responseDurationMs: res.responseTimeMs,
                      crawlDepth: item.depth,
                      discoveryMethod: item.source,
                      redirectDestination: res.redirectChain.length > 0 ? res.finalUrl : null,
                      referrerUrl: item.parentUrl ?? null,
                      anchorText: item.anchorText ?? null,
                      isInternal: true,
                      attemptNumber: 1,
                      pageType: classifyTelemetryPageType({
                        url: item.url,
                        seedOrigin,
                        statusCode: res.statusCode,
                        hasRedirect: res.redirectChain.length > 0,
                        processed: true,
                        depth: item.depth,
                      }),
                      title: rawExtracted?.title ?? null,
                    }
                  : undefined,
              );
            }
          } catch (err) {
            failedCount++;
            unverifiedRequestsCount++;
            await db
              .insert(discoveredUrls)
              .values({
                auditId,
                originalUrl: item.url,
                normalizedUrl: item.url,
                discoverySource: item.source,
                depth: item.depth,
                outcome: 'failed',
                skipReason: (err as Error).message,
                inSitemap: item.inSitemap,
              })
              .onConflictDoNothing();

            crawledRecords.push({
              url: item.url,
              finalUrl: item.url,
              httpMethod: 'GET',
              statusCode: 0,
              statusSource: 'CLIENT_SYNTHETIC_ERROR',
              receivedHttpResponse: false,
              errorMessage: (err as Error).message,
              resourceType: item.predictedType,
              verificationStatus: 'NETWORK_UNVERIFIED',
              contentType: '',
              headers: {},
              responseTimeMs: 0,
              responseBytes: 0,
              depth: item.depth,
              inSitemap: item.inSitemap,
              robotsBlocked: false,
              redirectChain: [],
              hasRedirectLoop: false,
              rawExtracted: null,
              renderedExtracted: null,
              renderSuccess: false,
              renderError: (err as Error).message,
              consoleErrors: [],
              failedResources: [],
              rawVsRenderedDiff: null,
            });
          }
        } finally {
          inFlight--;
        }
      }
    };

    const workers = Array.from({ length: Math.min(config.concurrency, 12) }, () => activeBatch());
    await Promise.all(workers);

    // STAGE 2B: LINKED DOCUMENTS & ASSETS HEAD-FIRST VERIFICATION (does not consume HTML maxPages!)
    let checkedDocumentsCount = 0;
    let checkedAssetsCount = 0;
    const maxAssetsToCheck = Math.min(assetQueue.length, 300);
    let assetIdx = 0;
    const assetWorker = async () => {
      while (assetIdx < maxAssetsToCheck) {
        const idx = assetIdx++;
        const item = assetQueue[idx];
        if (!item) break;
        await assertNotCancelled();
        fetchAttempts++;
        try {
          const { fetchResult, verificationStatus } = await verifyDestinationHeadFirst(item.url, {
            userAgent,
            timeoutMs: Math.min(config.requestTimeoutMs, 10000),
            ssrfOptions,
          });
          if (fetchResult.receivedHttpResponse) fetchedCount++;
          else {
            failedCount++;
            unverifiedRequestsCount++;
          }

          const finalType = classifyResourceType(fetchResult.finalUrl, fetchResult.contentType);
          if (finalType === 'PDF_DOCUMENT' || finalType === 'OFFICE_DOCUMENT') checkedDocumentsCount++;
          else checkedAssetsCount++;

          crawledRecords.push({
            url: item.url,
            finalUrl: fetchResult.finalUrl,
            httpMethod: fetchResult.httpMethod,
            statusCode: fetchResult.statusCode,
            statusSource: fetchResult.statusSource,
            receivedHttpResponse: fetchResult.receivedHttpResponse,
            networkErrorCode: fetchResult.networkErrorCode,
            errorMessage: fetchResult.errorMessage,
            proxyInfo: fetchResult.proxyInfo,
            resourceType: finalType,
            verificationStatus,
            contentType: fetchResult.contentType,
            headers: fetchResult.headers,
            responseTimeMs: fetchResult.responseTimeMs,
            responseBytes: fetchResult.byteSize,
            depth: item.depth,
            inSitemap: item.inSitemap,
            robotsBlocked: false,
            redirectChain: fetchResult.redirectChain,
            hasRedirectLoop: fetchResult.hasRedirectLoop,
            rawExtracted: null,
            renderedExtracted: null,
            renderSuccess: false,
            consoleErrors: [],
            failedResources: [],
            rawVsRenderedDiff: null,
          });
        } catch {
          failedCount++;
          unverifiedRequestsCount++;
        }
      }
    };
    if (maxAssetsToCheck > 0) {
      await Promise.all(Array.from({ length: Math.min(config.concurrency, 8) }, () => assetWorker()));
    }

    // STAGE 3: PLAYWRIGHT JAVASCRIPT RENDERING & COMPARISON (selective targeted rendering)
    let renderedCount = 0;
    let renderFailedCount = 0;
    const rawRenderCandidates = crawledRecords.filter(
      (p) => isEligibleHtmlRecord(p) && p.statusCode === 200 && !p.robotsBlocked && p.rawExtracted !== null,
    );
    const renderReasonByUrl = new Map<string, 'homepage' | 'incomplete_raw_html' | 'template_sample' | 'crawl_sample'>();
    const seenTemplatePrefixes = new Set<string>();
    const renderTargets = [...rawRenderCandidates].sort((a, b) => {
      const score = (rec: CrawledPageRecord): number => {
        if (rec.depth === 0) {
          renderReasonByUrl.set(rec.url, 'homepage');
          return 0;
        }
        const ext = rec.rawExtracted;
        const suspiciousRaw =
          !ext ||
          ext.wordCount < 40 ||
          ext.h1Texts.length === 0 ||
          ext.links.length < 3;
        if (suspiciousRaw) {
          renderReasonByUrl.set(rec.url, 'incomplete_raw_html');
          return 1;
        }
        let prefix = '/';
        try {
          prefix = new URL(rec.url).pathname.split('/').filter(Boolean)[0] ?? '/';
        } catch {
          prefix = '/';
        }
        if (!seenTemplatePrefixes.has(prefix)) {
          seenTemplatePrefixes.add(prefix);
          renderReasonByUrl.set(rec.url, 'template_sample');
          return 2;
        }
        renderReasonByUrl.set(rec.url, 'crawl_sample');
        return 3;
      };
      return score(a) - score(b);
    });
    const renderCap = config.maxRenderPages ?? deps.maxRenderPages ?? 15;
    let maxRender = Math.min(renderTargets.length, renderCap);
    let renderIdx = 0;
    const renderedUrlsSet = new Set<string>();

    const renderPageTarget = async (pageRec: CrawledPageRecord, captureShot: boolean, renderer: PlaywrightRenderer) => {
      renderedUrlsSet.add(pageRec.url);
      try {
        const rRes = await renderer.renderPage(pageRec.finalUrl, {
          deviceProfile: config.deviceProfile,
          timeoutMs: config.renderTimeoutMs,
          captureScreenshot: captureShot,
          ssrfOptions,
        });

        pageRec.renderSuccess = rRes.success;
        pageRec.renderError = rRes.errorMessage;
        pageRec.consoleErrors = rRes.consoleErrors;
        pageRec.failedResources = rRes.failedResources;
        pageRec.renderedExtracted = rRes.extracted;

        if (rRes.success && rRes.extracted && pageRec.rawExtracted) {
          renderedCount++;
          pageRec.rawVsRenderedDiff = compareRawVsRendered(pageRec.rawExtracted, rRes.extracted);

          const rawLinkSet = new Set(
            pageRec.rawExtracted.links
              .filter((l) => l.linkType === 'internal_http' && l.resolvedUrl)
              .map((l) => l.resolvedUrl!),
          );
          const renderedInternalByUrl = new Map<string, string>();
          for (const link of rRes.extracted.links) {
            if (link.isCloudflareEmailProtection || link.linkType === 'email_obfuscation') {
              if (!rawLinkSet.has(link.resolvedUrl ?? link.rawHref)) {
                emailObfuscationLinksCount++;
              }
              continue;
            }
            if (link.linkType !== 'internal_http' || !link.resolvedUrl) continue;
            if (!rawLinkSet.has(link.resolvedUrl)) {
              inboundCounts.set(link.resolvedUrl, (inboundCounts.get(link.resolvedUrl) ?? 0) + 1);
            }
            if (!renderedInternalByUrl.has(link.resolvedUrl)) {
              renderedInternalByUrl.set(link.resolvedUrl, link.anchorText);
            }
          }

          for (const jsLink of pageRec.rawVsRenderedDiff.jsOnlyInternalLinks) {
            const scope = isUrlInScope(
              jsLink,
              seedOrigin,
              config.scopePolicy,
              config.approvedSubdomains,
              config.includePatterns,
              config.excludePatterns,
            );
            if (!scope.allowed) {
              outOfScopeUrlsCount++;
              continue;
            }
            const wasSeen = seenUrls.has(jsLink);
            enqueueDiscoveredUrl(
              jsLink,
              pageRec.depth + 1,
              'js_rendered_link',
              sitemapUrlsSet.has(jsLink),
              pageRec.url,
              renderedInternalByUrl.get(jsLink),
            );
            if (!wasSeen && seenUrls.has(jsLink)) {
              jsDiscoveredCount++;
            }
          }

          const [dbPage] = await db
            .select({ id: crawledPages.id })
            .from(crawledPages)
            .where(and(eq(crawledPages.auditId, auditId), eq(crawledPages.url, pageRec.url)));

          if (dbPage) {
            const domStored = await storage.putObject(
              `audits/${auditId}/rendered/${dbPage.id}.html`,
              rRes.renderedHtml,
              'text/html; charset=utf-8',
            );
            pageRec.renderedSnapshotKey = domStored.key;

            let shotKey: string | undefined;
            if (rRes.screenshotBuffer) {
              const shotStored = await storage.putObject(
                `audits/${auditId}/screenshots/${dbPage.id}.png`,
                rRes.screenshotBuffer,
                'image/png',
              );
              shotKey = shotStored.key;
              pageRec.screenshotKey = shotKey;
            }

            await db.insert(renderSnapshots).values({
              auditId,
              crawledPageId: dbPage.id,
              domStorageKey: domStored.key,
              screenshotStorageKey: shotKey ?? null,
              deviceProfile: config.deviceProfile,
              consoleErrorsJson: rRes.consoleErrors,
              failedResourcesJson: rRes.failedResources,
              renderTimeMs: rRes.renderTimeMs,
            });

            await db
              .update(crawledPages)
              .set({
                title: rRes.extracted.title,
                metaDescription: rRes.extracted.metaDescription,
                canonicalUrl: rRes.extracted.canonicalUrl,
                metaRobots: rRes.extracted.metaRobots,
                h1Text: rRes.extracted.h1Texts[0] ?? null,
                wordCount: rRes.extracted.wordCount,
                extractedDataJson: rRes.extracted as unknown as Record<string, unknown>,
                renderedSuccessfully: true,
                renderTimeMs: rRes.renderTimeMs,
                jsDiffSummaryJson: pageRec.rawVsRenderedDiff as unknown as Record<string, unknown>,
              })
              .where(eq(crawledPages.id, dbPage.id));
          }
        } else {
          renderFailedCount++;
        }
      } catch (err) {
        renderFailedCount++;
        pageRec.renderSuccess = false;
        pageRec.renderError = (err as Error).message;
      }
    };

    if (config.enableRendering && maxRender > 0) {
      await emitProgress('rendering', `Rendering 0 of ${maxRender} pages in headless Chromium...`, {
        discovered: seenUrls.size,
        fetched: fetchedCount,
        rendered: 0,
        totalTarget: maxRender,
      });

      const renderer = deps.renderer ?? (ownRenderer = new PlaywrightRenderer());
      while (renderIdx < maxRender) {
        await assertNotCancelled();
        const currentIdx = renderIdx++;
        const pageRec = renderTargets[currentIdx]!;
        await renderPageTarget(pageRec, currentIdx === 0, renderer);

        await emitProgress('rendering', `${currentIdx + 1} of ${maxRender} HTML pages rendered`, {
          discovered: seenUrls.size,
          fetched: fetchedCount,
          htmlFetched: htmlFetchedCount,
          rendered: renderedCount,
          totalTarget: maxRender,
        });
      }

      // Bounded follow-up crawl & render for JS-discovered internal SPA routes (up to maxPages & maxRender)
      const initialRenderedSample = renderTargets.slice(0, maxRender).filter((p) => p.renderSuccess);
      const isPureCsrSite =
        initialRenderedSample.length > 0 &&
        initialRenderedSample.every(
          (p) => (p.rawExtracted?.wordCount ?? 0) < 15 && Boolean(p.rawVsRenderedDiff?.hasMeaningfulDifference),
        );
      if (isPureCsrSite) {
        const remainingRenderSlots = Math.max(0, renderCap - renderTargets.length);
        htmlFetchBudget = Math.min(config.maxPages, htmlFetchedCount + remainingRenderSlots);
      }

      if (queueIdx < htmlQueue.length && htmlFetchedCount < htmlFetchBudget) {
        await emitProgress('crawling', `Discovering ${htmlQueue.length - queueIdx} JS-rendered internal routes...`, {
          discovered: seenUrls.size,
          fetched: fetchedCount,
          htmlFetched: htmlFetchedCount,
          rendered: renderedCount,
          totalTarget: Math.min(htmlQueue.length, htmlFetchBudget),
        });
        const followUpWorkers = Array.from(
          { length: isPureCsrSite ? 2 : Math.min(config.concurrency, 12) },
          () => activeBatch(),
        );
        await Promise.all(followUpWorkers);

        if (assetIdx < Math.min(assetQueue.length, 300)) {
          await Promise.all(Array.from({ length: Math.min(config.concurrency, 8) }, () => assetWorker()));
        }

        const newRenderTargets = crawledRecords.filter(
          (p) =>
            !renderedUrlsSet.has(p.url) &&
            isEligibleHtmlRecord(p) &&
            p.statusCode === 200 &&
            !p.robotsBlocked &&
            p.rawExtracted !== null,
        );
        for (const t of newRenderTargets) renderTargets.push(t);
        maxRender = Math.min(renderTargets.length, renderCap);

        while (renderIdx < maxRender) {
          await assertNotCancelled();
          const currentIdx = renderIdx++;
          const pageRec = renderTargets[currentIdx]!;
          await renderPageTarget(pageRec, false, renderer);
          await emitProgress('rendering', `${currentIdx + 1} of ${maxRender} HTML pages rendered`, {
            discovered: seenUrls.size,
            fetched: fetchedCount,
            htmlFetched: htmlFetchedCount,
            rendered: renderedCount,
            totalTarget: maxRender,
          });
        }
      }
    }

    const totalDiscovered = seenUrls.size;
    const unreachedRemaining = Math.max(0, totalDiscovered - (fetchedCount + robotsBlockedCount + failedCount + skippedCount));

    // STAGE 4: RUN AUDIT ENGINES
    await emitProgress('analyzing', 'Running Technical SEO, On-Page, Performance, AEO, and Off-Page engines...');
    await assertNotCancelled();

    const techReport = analyzeTechnicalSeo({
      seedOrigin,
      robotsFetchOutcome: robotsOutcome,
      robotsStatusCode,
      sitemapCount: processedSitemaps.size,
      sitemapErrors,
      sitemapUrls: sitemapUrlsSet,
      pages: crawledRecords,
    });
    const onPageReport = analyzeOnPageSeo(crawledRecords);

    const discoveredDocs = assetQueue.filter(
      (a) => a.predictedType === 'PDF_DOCUMENT' || a.predictedType === 'OFFICE_DOCUMENT',
    ).length;
    const discoveredAssetsOnly = assetQueue.length - discoveredDocs;

    const detailedMetrics: DetailedCrawlMetrics = {
      discovery: {
        discoveredUniqueUrls: totalDiscovered,
        inScopeUrls: totalDiscovered,
        outOfScopeUrls: outOfScopeUrlsCount,
        normalizedUrls: totalDiscovered,
      },
      fetching: {
        fetchAttempts,
        uniqueUrlsFetched: fetchedCount,
        successfulHttpResponses: fetchedCount,
        failedRequests: failedCount,
        redirects: redirectedCount,
        unverifiedRequests: unverifiedRequestsCount,
      },
      htmlAnalysis: {
        fetchedHtmlResponses: htmlFetchedCount,
        eligibleHtml200Pages: eligibleHtml200Count,
        indexableHtmlPages: indexableHtmlCount,
        analyzedHtmlPages: onPageReport.summary.pagesAnalyzed,
        skippedHtmlPages: Math.max(0, eligibleHtml200Count - onPageReport.summary.pagesAnalyzed),
      },
      rendering: {
        eligibleRenderingCandidates: renderTargets.length,
        renderingAttempts: config.enableRendering ? maxRender : 0,
        successfulRenders: renderedCount,
        failedRenders: renderFailedCount,
        renderingCapExcludedPages: Math.max(0, renderTargets.length - (config.enableRendering ? maxRender : 0)),
        renderingCoveragePercentage:
          renderTargets.length > 0 ? Math.round((renderedCount / renderTargets.length) * 1000) / 10 : 0,
      },
      documentsAndAssets: {
        discoveredDocuments: discoveredDocs,
        checkedDocuments: checkedDocumentsCount,
        discoveredAssets: discoveredAssetsOnly,
        checkedAssets: checkedAssetsCount,
        emailObfuscationLinks: emailObfuscationLinksCount,
      },
      invariantsPassed: true,
      invariantViolations: [],
    };
    detailedMetrics.invariantViolations = validateCrawlInvariants(detailedMetrics);
    detailedMetrics.invariantsPassed = detailedMetrics.invariantViolations.length === 0;

    const coverageSummary: CrawlCoverageSummary = {
      totalDiscovered,
      fetchedCount,
      renderedCount,
      robotsBlockedCount,
      failedCount,
      skippedCount: skippedCount + unreachedRemaining,
      redirectedCount,
      coveragePercentage:
        htmlQueue.length > 0
          ? Math.round((htmlFetchedCount / htmlQueue.length) * 1000) / 10
          : 0,
      isPartial: unreachedRemaining > 0 || skippedCount > 0 || htmlFetchedCount >= config.maxPages,
      sitemapOnlyCount,
      internalLinkCount,
      jsDiscoveredCount,
      unlinkedOrUnlistedCandidatesCount: techReport.summary.unlinkedSitemapUrls.length,
      detailed: detailedMetrics,
    };

    await db
      .update(crawlSessions)
      .set({
        status: 'completed',
        totalDiscovered,
        fetchedCount,
        renderedCount,
        robotsBlockedCount,
        failedCount,
        skippedCount: coverageSummary.skippedCount,
        redirectedCount,
        coverageJson: coverageSummary as unknown as Record<string, unknown>,
        completedAt: new Date(),
      })
      .where(eq(crawlSessions.auditId, auditId));

    const speedReport = await runSpeedAnalysis({
      seedUrl: seedNormalized.normalizedUrl,
      pages: crawledRecords,
      sampleSize: config.pageSpeedSampleSize,
      apiKey: decryptedCreds.pagespeed?.apiKey ?? process.env.PAGESPEED_API_KEY,
      enabled: config.enablePageSpeed,
      fetchImpl: deps.fetchImpl,
    });

    const llmsTxt = await inspectLlmsTxt(seedOrigin, ssrfOptions);
    const aeoReport = analyzeAeoReadiness({
      seedOrigin,
      crawlerAccess,
      llmsTxt,
      pages: crawledRecords,
    });

    const backlinkProvider =
      Object.keys(decryptedCreds).find((k) => ['moz', 'ahrefs', 'semrush'].includes(k)) ??
      process.env.BACKLINK_PROVIDER;
    const backlinkApiKey =
      (backlinkProvider ? decryptedCreds[backlinkProvider]?.apiKey : undefined) ??
      process.env.BACKLINK_PROVIDER_API_KEY;

    const backlinkReport = await runBacklinkAnalysis({
      targetOrigin: seedOrigin,
      provider: backlinkProvider,
      apiKey: backlinkApiKey,
      competitorUrls: config.competitorUrls,
      fetchImpl: deps.fetchImpl,
    });

    if (backlinkReport.available && backlinkReport.profile) {
      await db.insert(providerResponses).values({
        auditId,
        provider: backlinkReport.profile.provider,
        endpoint: 'backlink_profile',
        httpStatus: 200,
        rawPayloadJson: backlinkReport.profile as unknown as Record<string, unknown>,
      });
    }

    const aiVisibility = await fetchAiVisibilityReport({
      targetOrigin: seedOrigin,
      provider: decryptedCreds.ai_visibility ? 'configured' : process.env.AI_VISIBILITY_PROVIDER,
      apiKey: decryptedCreds.ai_visibility?.apiKey ?? process.env.AI_VISIBILITY_API_KEY,
      fetchImpl: deps.fetchImpl,
    });

    const allFindings: NormalizedFinding[] = [
      ...techReport.findings,
      ...onPageReport.findings,
      ...speedReport.findings,
      ...aeoReport.findings,
      ...backlinkReport.findings,
    ];

    // Persist findings & evidence
    for (const f of allFindings) {
      await db.insert(auditFindings).values({
        id: f.id,
        auditId,
        ruleId: f.ruleId,
        ruleVersion: f.ruleVersion,
        issueFamily: f.issueFamily,
        category: f.category,
        title: f.title,
        description: f.description,
        severity: f.severity,
        confidence: f.confidence,
        confidenceExplanation: f.confidenceExplanation,
        detectionMethod: f.detectionMethod,
        source: f.source,
        isHeuristic: f.isHeuristic,
        affectedUrl: f.affectedUrl,
        remediationGuidance: f.remediationGuidance,
      });

      await db.insert(findingEvidence).values({
        findingId: f.id,
        auditId,
        url: f.evidence.url,
        detectedValue: f.evidence.detectedValue,
        expectedCondition: f.evidence.expectedCondition,
        htmlElement: f.evidence.htmlElement ?? null,
        responseHeadersJson: f.evidence.responseHeaders ?? null,
        apiSource: f.evidence.apiSource ?? null,
        screenshotKey: f.evidence.screenshotKey ?? null,
        rawSnapshotKey: f.evidence.rawSnapshotKey ?? null,
        renderedSnapshotKey: f.evidence.renderedSnapshotKey ?? null,
      });
    }

    // STAGE 5: DETERMINISTIC SCORING & PROJECTION
    await emitProgress(
      'scoring',
      'Calculating deterministic pillar scores, coverage, and projections...',
      undefined,
      {
        eventType: 'crawl_completed',
        auditId,
        sourceUrl: seedNormalized.normalizedUrl,
        destinationUrl: seedNormalized.normalizedUrl,
        timestamp: new Date().toISOString(),
        crawlDepth: 0,
        discoveryMethod: 'crawl_session',
        isInternal: true,
      },
    );
    const pillarAvailability: PillarAvailabilityMap = {
      technical: { available: fetchedCount > 0, reason: fetchedCount === 0 ? 'No pages fetched.' : undefined },
      onpage: {
        available: onPageReport.summary.pagesAnalyzed > 0,
        reason: onPageReport.summary.pagesAnalyzed === 0 ? 'No indexable HTML pages analyzed.' : undefined,
      },
      speed: { available: speedReport.available, reason: speedReport.unavailableReason },
      offpage: { available: backlinkReport.available, reason: backlinkReport.unavailableMessage },
    };

    const scoringInput = {
      totalPagesEvaluated: Math.max(1, htmlFetchedCount || crawledRecords.length),
      totalDiscoveredPages: Math.max(htmlQueue.length, htmlFetchedCount),
      findings: allFindings,
      pillarAvailability,
      aeoScoreBreakdown: aeoReport.scoreBreakdown,
      rubric: CURRENT_RUBRIC,
    };

    const scores = calculateOverallScores(scoringInput);

    // Auto-verify fix states from prior completed audit on same website
    const priorAudits = await db
      .select()
      .from(audits)
      .where(and(eq(audits.websiteId, auditRow.websiteId), eq(audits.status, 'completed')))
      .orderBy(desc(audits.completedAt))
      .limit(1);

    const detectedFamilies = new Set(allFindings.map((f) => f.issueFamily));
    if (priorAudits[0]) {
      const priorFixes = await db
        .select()
        .from(fixStates)
        .where(eq(fixStates.auditId, priorAudits[0].id));

      for (const pf of priorFixes) {
        if (!detectedFamilies.has(pf.issueFamily)) {
          await db
            .update(fixStates)
            .set({ status: 'verified_resolved', verifiedByAuditId: auditId, updatedAt: new Date() })
            .where(eq(fixStates.id, pf.id));
        }
      }
    }

    const recs = generatePrioritizedRecommendations(scoringInput);
    const topFamilies = recs.slice(0, 5).map((r) => r.issueFamily);
    const projection = simulateScoreProjection(scoringInput, topFamilies, false);

    for (const p of scores.pillarScores) {
      await db.insert(pillarScores).values({
        auditId,
        pillar: p.pillar,
        label: p.label,
        weight: p.weight,
        available: p.available,
        unavailableReason: p.unavailableReason ?? null,
        score: p.score,
        deductionsApplied: p.deductionsApplied,
        findingCount: p.findingCount,
        confidence: p.confidence,
        detailsJson: {
          criticalCount: p.criticalCount,
          highCount: p.highCount,
          methodologyNote: p.methodologyNote,
        },
      });
    }

    await db.insert(overallScores).values({
      auditId,
      rubricVersion: scores.rubricVersion,
      seoHealthScore: scores.seoHealthScore,
      measurementCoverage: scores.measurementCoverage,
      status: scores.status,
      suppressedReason: scores.suppressedReason ?? null,
      aeoReadinessScore: scores.aeoReadinessScore.score,
      aeoBreakdownJson: {
        ...scores.aeoReadinessScore,
        llmsTxt: aeoReport.llmsTxt,
        crawlerAccessSummary: aeoReport.crawlerAccessSummary,
      } as unknown as Record<string, unknown>,
      scoringInputsJson: {
        totalPagesEvaluated: crawledRecords.length,
        technicalSummary: techReport.summary,
        onPageSummary: onPageReport.summary,
        projection,
      } as unknown as Record<string, unknown>,
      aiVisibilityJson: aiVisibility as unknown as Record<string, unknown>,
      speedMetricsJson: speedReport as unknown as Record<string, unknown>,
      offPageSummaryJson: backlinkReport as unknown as Record<string, unknown>,
    });

    for (const rec of recs) {
      await db.insert(recommendations).values({
        id: rec.id,
        auditId,
        rank: rec.rank,
        issueFamily: rec.issueFamily,
        ruleId: rec.ruleId,
        category: rec.category,
        title: rec.title,
        affectedPagesCount: rec.affectedPagesCount,
        sampleUrlsJson: rec.sampleAffectedUrls,
        evidenceSummary: rec.evidenceSummary,
        whyItMatters: rec.whyItMatters,
        recommendedFix: rec.recommendedFix,
        expectedScoreImpact: rec.expectedScoreImpact,
        confidence: rec.confidence,
        difficulty: rec.difficulty,
        verificationMethod: rec.verificationMethod,
        dependenciesJson: rec.dependencies,
      });
    }

    // STAGE 6: GENERATE PDF REPORT FROM PERSISTED RESULTS
    await emitProgress('generating_report', 'Generating downloadable PDF audit report...');
    const missingDataNotes: string[] = [];
    if (!speedReport.available) missingDataNotes.push(`Performance: ${speedReport.unavailableReason}`);
    if (!speedReport.summary.cruxAvailable) {
      missingDataNotes.push('CrUX real-user field metrics unavailable (insufficient real-user traffic sample).');
    }
    if (!backlinkReport.available) missingDataNotes.push(backlinkReport.unavailableMessage ?? 'Backlink analysis unavailable.');
    if (!aiVisibility.measured) missingDataNotes.push(aiVisibility.message);

    const providerNotes = [
      `Crawler identity: ${userAgent}`,
      `PageSpeed API: ${speedReport.available ? 'Connected' : 'Unavailable'}`,
      `Backlink Provider: ${backlinkReport.available && backlinkReport.profile ? backlinkReport.profile.providerDisplayName : 'Not configured'}`,
      `AI Visibility Provider: ${aiVisibility.measured ? aiVisibility.provider : 'Not configured'}`,
    ];

    const pdfBuffer = await generateAuditPdfBuffer({
      auditId,
      targetUrl: auditRow.targetUrl,
      auditDateIso: new Date().toISOString(),
      config,
      coverage: coverageSummary,
      scores,
      projection,
      recommendations: recs,
      findings: allFindings,
      aiVisibilityMessage: aiVisibility.message,
      missingDataNotes,
      providerNotes,
    });

    const pdfStored = await storage.putObject(
      `audits/${auditId}/report.pdf`,
      pdfBuffer,
      'application/pdf',
    );
    await db.insert(reportArtifacts).values({
      auditId,
      artifactType: 'pdf_report',
      storageProvider: pdfStored.provider,
      storageKey: pdfStored.key,
      mimeType: pdfStored.mimeType,
      byteSize: pdfStored.byteSize,
      sha256: pdfStored.sha256,
    });

    await db
      .update(audits)
      .set({
        status: 'completed',
        currentStage: 'completed',
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(audits.id, auditId));

    await emitProgress(
      'completed',
      'Audit completed with verified evidence and downloadable PDF report.',
      {
        discovered: totalDiscovered,
        fetched: fetchedCount,
        rendered: renderedCount,
        failed: failedCount,
        blocked: robotsBlockedCount,
        enginesCompleted: 5,
        totalEngines: 5,
      },
      {
        eventType: 'audit_score_calculated',
        auditId,
        sourceUrl: seedNormalized.normalizedUrl,
        destinationUrl: seedNormalized.normalizedUrl,
        timestamp: new Date().toISOString(),
        isInternal: true,
        overallScore: scores.seoHealthScore,
      },
    );
  } catch (err) {
    if (err instanceof AuditCancelledError) {
      await emitProgress('cancelled', 'Audit cancelled.');
      return;
    }
    const message = (err as Error).message || 'Unexpected worker failure';
    await db
      .update(audits)
      .set({
        status: 'failed',
        currentStage: 'failed',
        errorMessage: message,
        updatedAt: new Date(),
      })
      .where(eq(audits.id, auditId));
    await emitProgress('failed', `Audit failed: ${message}`);
    throw err;
  } finally {
    if (ownRenderer) {
      await ownRenderer.close().catch(() => undefined);
    }
  }
}
