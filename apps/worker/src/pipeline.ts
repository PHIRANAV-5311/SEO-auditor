import { randomUUID } from 'node:crypto';
import {
  CURRENT_RUBRIC,
  DEFAULT_AUDIT_CONFIG,
  isUrlInScope,
  normalizeUrlPreserveParams,
  type AuditConfig,
  type AuditProgressEvent,
  type AuditStatus,
  type CrawlCoverageSummary,
  type DiscoverySource,
  type NormalizedFinding,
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
  decodeSitemapBuffer,
  evaluateCrawlerRegistryAccess,
  evaluateRobotsUrl,
  extractHtmlData,
  MAX_SITEMAP_INDEX_DEPTH,
  parseRobotsTxt,
  parseSitemapXml,
  safeHttpFetch,
  type ParsedRobotsTxt,
  type RobotsFetchOutcome,
  type SsrfValidationOptions,
} from '@seo-auditor/crawler';
import { compareRawVsRendered, PlaywrightRenderer } from '@seo-auditor/renderer';
import {
  analyzeOnPageSeo,
  analyzeTechnicalSeo,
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
  const userAgent =
    process.env.CRAWLER_USER_AGENT ?? 'SEONEXABot/1.0 (+https://seonexa.example.com/crawler)';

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
  ) => {
    await db
      .update(audits)
      .set({ status: stage, currentStage: stage, updatedAt: new Date() })
      .where(eq(audits.id, auditId));

    const eventId = randomUUID();
    const now = new Date();
    await db.insert(auditEvents).values({
      id: eventId,
      auditId,
      stage,
      message,
      metricsJson: metrics ?? null,
      createdAt: now,
    });

    if (deps.publishProgress) {
      await deps.publishProgress({
        id: eventId,
        auditId,
        stage,
        message,
        metrics,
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
      .set({ startedAt: new Date(), status: 'initializing', currentStage: 'initializing' })
      .where(eq(audits.id, auditId));

    await db
      .insert(crawlSessions)
      .values({ auditId, status: 'running' })
      .onConflictDoNothing();

    await emitProgress('initializing', `Initializing audit for ${auditRow.targetUrl}`);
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
    const seedNormalized = normalizeUrlPreserveParams(auditRow.targetUrl);
    const seedOrigin = seedNormalized.origin;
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
      if (robotsRes.statusCode >= 200 && robotsRes.statusCode < 300) {
        parsedRobots = parseRobotsTxt(robotsRes.bodyText);
        robotsOutcome = 'parsed';
      } else if (robotsRes.statusCode >= 400 && robotsRes.statusCode < 500) {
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
    const queue: Array<{ url: string; depth: number; source: DiscoverySource; inSitemap: boolean }> = [
      { url: seedNormalized.normalizedUrl, depth: 0, source: 'seed', inSitemap: false },
    ];
    const seenUrls = new Map<string, { depth: number; source: DiscoverySource; inSitemap: boolean }>();
    seenUrls.set(seedNormalized.normalizedUrl, { depth: 0, source: 'seed', inSitemap: false });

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
        if (res.statusCode < 200 || res.statusCode >= 300) {
          await db.insert(sitemapRecords).values({
            auditId,
            sitemapUrl,
            isIndex: false,
            statusCode: res.statusCode,
            urlCount: 0,
            errorCount: 1,
            errorsJson: [`HTTP ${res.statusCode}`],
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
          if (entry.crossHost && config.scopePolicy === 'same_origin') continue;
          sitemapUrlsSet.add(entry.normalizedUrl);
          const scope = isUrlInScope(
            entry.normalizedUrl,
            seedOrigin,
            config.scopePolicy,
            config.approvedSubdomains,
            config.includePatterns,
            config.excludePatterns,
          );
          if (!scope.allowed) continue;

          if (!seenUrls.has(entry.normalizedUrl)) {
            seenUrls.set(entry.normalizedUrl, {
              depth: 1,
              source: parsed.isIndex ? 'sitemap_index' : 'sitemap_xml',
              inSitemap: true,
            });
            queue.push({
              url: entry.normalizedUrl,
              depth: 1,
              source: parsed.isIndex ? 'sitemap_index' : 'sitemap_xml',
              inSitemap: true,
            });
          } else {
            seenUrls.get(entry.normalizedUrl)!.inSitemap = true;
          }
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

    // STAGE 2: RAW HTTP CRAWLING (BFS with bounded concurrency)
    const crawledRecords: CrawledPageRecord[] = [];
    const inboundCounts = new Map<string, number>();
    let fetchedCount = 0;
    let robotsBlockedCount = 0;
    let failedCount = 0;
    let skippedCount = 0;
    let redirectedCount = 0;
    let sitemapOnlyCount = 0;
    let internalLinkCount = 0;
    let jsDiscoveredCount = 0;

    let queueIdx = 0;
    let inFlight = 0;
    const activeBatch = async () => {
      while (crawledRecords.length + inFlight < config.maxPages) {
        const item = queueIdx < queue.length ? queue[queueIdx++] : undefined;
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
            statusCode: 0,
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

        try {
          const res = await safeHttpFetch(item.url, {
            userAgent,
            timeoutMs: config.requestTimeoutMs,
            ssrfOptions,
          });
          fetchedCount++;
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

          const isHtml = /text\/html|application\/xhtml\+xml/i.test(res.contentType);
          const rawExtracted = isHtml && res.bodyText ? extractHtmlData(res.bodyText, res.finalUrl) : null;

          // Persist discovered URL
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
            res.statusCode === 200 && !isNoindexDirective(rawExtracted?.metaRobots ?? null, xRobots);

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

          // Enqueue internal links discovered in raw HTML
          if (rawExtracted) {
            for (const link of rawExtracted.links) {
              if (!link.isInternal || !link.resolvedUrl) continue;
              inboundCounts.set(link.resolvedUrl, (inboundCounts.get(link.resolvedUrl) ?? 0) + 1);
              const scope = isUrlInScope(
                link.resolvedUrl,
                seedOrigin,
                config.scopePolicy,
                config.approvedSubdomains,
                config.includePatterns,
                config.excludePatterns,
              );
              if (!scope.allowed) continue;
              if (!seenUrls.has(link.resolvedUrl) && seenUrls.size < config.maxPages * 2) {
                seenUrls.set(link.resolvedUrl, {
                  depth: item.depth + 1,
                  source: 'internal_html_link',
                  inSitemap: sitemapUrlsSet.has(link.resolvedUrl),
                });
                queue.push({
                  url: link.resolvedUrl,
                  depth: item.depth + 1,
                  source: 'internal_html_link',
                  inSitemap: sitemapUrlsSet.has(link.resolvedUrl),
                });
              }
            }
          }

          crawledRecords.push({
            url: item.url,
            finalUrl: res.finalUrl,
            statusCode: res.statusCode,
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

          if (fetchedCount % 5 === 0 || fetchedCount === 1) {
            await emitProgress(
              'crawling',
              `${fetchedCount} of ${Math.min(seenUrls.size, config.maxPages)} pages fetched`,
              {
                discovered: seenUrls.size,
                fetched: fetchedCount,
                failed: failedCount,
                blocked: robotsBlockedCount,
                totalTarget: Math.min(seenUrls.size, config.maxPages),
              },
            );
          }
        } catch (err) {
          failedCount++;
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
            statusCode: 599,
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

    const workers = Array.from({ length: Math.min(config.concurrency, 6) }, () => activeBatch());
    await Promise.all(workers);

    // STAGE 3: PLAYWRIGHT JAVASCRIPT RENDERING & COMPARISON
    let renderedCount = 0;
    const renderTargets = crawledRecords.filter(
      (p) => p.statusCode === 200 && !p.robotsBlocked && p.rawExtracted !== null,
    );
    const maxRender = Math.min(renderTargets.length, config.maxRenderPages ?? deps.maxRenderPages ?? 15);

    if (config.enableRendering && maxRender > 0) {
      await emitProgress('rendering', `Rendering 0 of ${maxRender} pages in headless Chromium...`, {
        discovered: seenUrls.size,
        fetched: fetchedCount,
        rendered: 0,
        totalTarget: maxRender,
      });

      const renderer = deps.renderer ?? (ownRenderer = new PlaywrightRenderer());
      for (let i = 0; i < maxRender; i++) {
        await assertNotCancelled();
        const pageRec = renderTargets[i]!;
        try {
          const rRes = await renderer.renderPage(pageRec.finalUrl, {
            deviceProfile: config.deviceProfile,
            timeoutMs: config.renderTimeoutMs,
            captureScreenshot: i === 0, // Capture screenshot for primary page (and evidence)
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

            for (const jsLink of pageRec.rawVsRenderedDiff.jsOnlyInternalLinks) {
              if (!seenUrls.has(jsLink)) {
                jsDiscoveredCount++;
                seenUrls.set(jsLink, {
                  depth: pageRec.depth + 1,
                  source: 'js_rendered_link',
                  inSitemap: sitemapUrlsSet.has(jsLink),
                });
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
                  renderedSuccessfully: true,
                  renderTimeMs: rRes.renderTimeMs,
                  jsDiffSummaryJson: pageRec.rawVsRenderedDiff as unknown as Record<string, unknown>,
                })
                .where(eq(crawledPages.id, dbPage.id));
            }
          }
        } catch (err) {
          pageRec.renderSuccess = false;
          pageRec.renderError = (err as Error).message;
        }

        await emitProgress('rendering', `${i + 1} of ${maxRender} pages rendered`, {
          discovered: seenUrls.size,
          fetched: fetchedCount,
          rendered: renderedCount,
          totalTarget: maxRender,
        });
      }
    }

    // Coverage metrics
    const totalDiscovered = seenUrls.size;
    const unreachedRemaining = Math.max(0, totalDiscovered - (fetchedCount + robotsBlockedCount + failedCount + skippedCount));
    const coverageSummary: CrawlCoverageSummary = {
      totalDiscovered,
      fetchedCount,
      renderedCount,
      robotsBlockedCount,
      failedCount,
      skippedCount: skippedCount + unreachedRemaining,
      redirectedCount,
      coveragePercentage:
        totalDiscovered > 0 ? Math.round(((fetchedCount + robotsBlockedCount) / totalDiscovered) * 1000) / 10 : 0,
      isPartial: unreachedRemaining > 0 || skippedCount > 0 || fetchedCount >= config.maxPages,
      sitemapOnlyCount,
      internalLinkCount,
      jsDiscoveredCount,
      unlinkedOrUnlistedCandidatesCount: 0,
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
    coverageSummary.unlinkedOrUnlistedCandidatesCount = techReport.summary.unlinkedSitemapUrls.length;

    const onPageReport = analyzeOnPageSeo(crawledRecords);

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
    await emitProgress('scoring', 'Calculating deterministic pillar scores, coverage, and projections...');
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
      totalPagesEvaluated: Math.max(1, crawledRecords.length),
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

    await emitProgress('completed', 'Audit completed with verified evidence and downloadable PDF report.', {
      discovered: totalDiscovered,
      fetched: fetchedCount,
      rendered: renderedCount,
      failed: failedCount,
      blocked: robotsBlockedCount,
      enginesCompleted: 5,
      totalEngines: 5,
    });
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
