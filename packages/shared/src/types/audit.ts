export type ConfidenceLevel = 'HIGH' | 'MEDIUM' | 'ESTIMATED' | 'UNAVAILABLE';

export type FindingSeverity = 'Critical' | 'High' | 'Medium' | 'Low' | 'Informational';

export type PillarKey = 'technical' | 'onpage' | 'speed' | 'offpage';

export type AuditStatus =
  | 'queued'
  | 'initializing'
  | 'discovering'
  | 'crawling'
  | 'rendering'
  | 'analyzing'
  | 'scoring'
  | 'generating_report'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type FixStatus =
  | 'open'
  | 'marked_completed_unverified'
  | 'verified_resolved';

export type CrawlScopePolicy =
  | 'same_origin'
  | 'same_registrable_domain'
  | 'approved_subdomains';

export type DeviceProfile = 'desktop' | 'mobile';

export type CrawlPageLimit = 100 | 500 | 2000 | 10000;

export type StatusSource =
  | 'ORIGIN_HTTP_RESPONSE'
  | 'PROXY_HTTP_RESPONSE'
  | 'CLIENT_SYNTHETIC_ERROR'
  | 'TRANSPORT_FAILURE'
  | 'DNS_FAILURE'
  | 'CONNECTION_TIMEOUT'
  | 'TLS_FAILURE'
  | 'UNKNOWN_RESPONSE_SOURCE';

export type ResourceType =
  | 'HTML_PAGE'
  | 'PDF_DOCUMENT'
  | 'OFFICE_DOCUMENT'
  | 'IMAGE'
  | 'CSS'
  | 'JAVASCRIPT'
  | 'FONT'
  | 'VIDEO'
  | 'AUDIO'
  | 'ARCHIVE'
  | 'EMAIL_OBFUSCATION'
  | 'OTHER_BINARY'
  | 'UNKNOWN';

export type LinkType =
  | 'internal_http'
  | 'external_http'
  | 'mailto'
  | 'tel'
  | 'javascript'
  | 'fragment'
  | 'empty'
  | 'button_action'
  | 'email_obfuscation'
  | 'special_app';

export type LinkVerificationStatus =
  | 'CONFIRMED_BROKEN_404'
  | 'CONFIRMED_GONE_410'
  | 'CONFIRMED_SERVER_FAILURE'
  | 'ACCESS_RESTRICTED'
  | 'RATE_LIMITED'
  | 'NETWORK_UNVERIFIED'
  | 'REDIRECTED_VALID'
  | 'VALID_DESTINATION'
  | 'SPECIAL_LINK'
  | 'UNKNOWN';

export type EvidenceProvenance =
  | 'directly_observed'
  | 'provider_reported'
  | 'inferred'
  | 'estimated';

export interface AuditConfig {
  maxPages: CrawlPageLimit;
  maxDepth: number;
  requestTimeoutMs: number;
  renderTimeoutMs: number;
  concurrency: number;
  scopePolicy: CrawlScopePolicy;
  approvedSubdomains: string[];
  includePatterns: string[];
  excludePatterns: string[];
  deviceProfile: DeviceProfile;
  enableRendering: boolean;
  maxRenderPages?: number;
  enablePageSpeed: boolean;
  pageSpeedSampleSize: number;
  competitorUrls: string[];
}

export const DEFAULT_AUDIT_CONFIG: AuditConfig = {
  maxPages: 100,
  maxDepth: 5,
  requestTimeoutMs: 15000,
  renderTimeoutMs: 25000,
  concurrency: 4,
  scopePolicy: 'same_origin',
  approvedSubdomains: [],
  includePatterns: [],
  excludePatterns: [],
  deviceProfile: 'mobile',
  enableRendering: true,
  enablePageSpeed: true,
  pageSpeedSampleSize: 5,
  competitorUrls: [],
};

export type DiscoverySource =
  | 'seed'
  | 'sitemap_xml'
  | 'sitemap_index'
  | 'robots_sitemap'
  | 'internal_html_link'
  | 'js_rendered_link';

export type UrlCrawlOutcome =
  | 'discovered'
  | 'fetched'
  | 'rendered'
  | 'robots_blocked'
  | 'failed'
  | 'skipped'
  | 'redirected';

export interface DetailedCrawlMetrics {
  discovery: {
    discoveredUniqueUrls: number;
    inScopeUrls: number;
    outOfScopeUrls: number;
    normalizedUrls: number;
  };
  fetching: {
    fetchAttempts: number;
    uniqueUrlsFetched: number;
    successfulHttpResponses: number;
    failedRequests: number;
    redirects: number;
    unverifiedRequests: number;
  };
  htmlAnalysis: {
    fetchedHtmlResponses: number;
    eligibleHtml200Pages: number;
    indexableHtmlPages: number;
    analyzedHtmlPages: number;
    skippedHtmlPages: number;
  };
  rendering: {
    eligibleRenderingCandidates: number;
    renderingAttempts: number;
    successfulRenders: number;
    failedRenders: number;
    renderingCapExcludedPages: number;
    renderingCoveragePercentage: number;
  };
  documentsAndAssets: {
    discoveredDocuments: number;
    checkedDocuments: number;
    discoveredAssets: number;
    checkedAssets: number;
    emailObfuscationLinks: number;
  };
  invariantsPassed: boolean;
  invariantViolations: string[];
}

export interface CrawlCoverageSummary {
  totalDiscovered: number;
  fetchedCount: number;
  renderedCount: number;
  robotsBlockedCount: number;
  failedCount: number;
  skippedCount: number;
  redirectedCount: number;
  coveragePercentage: number;
  isPartial: boolean;
  sitemapOnlyCount: number;
  internalLinkCount: number;
  jsDiscoveredCount: number;
  unlinkedOrUnlistedCandidatesCount: number;
  detailed?: DetailedCrawlMetrics;
}

export type CrawlerTelemetryEventType =
  | 'crawl_started'
  | 'url_discovered'
  | 'url_requested'
  | 'url_response_received'
  | 'redirect_detected'
  | 'crawl_error'
  | 'internal_link_discovered'
  | 'external_link_discovered'
  | 'page_analysis_completed'
  | 'seo_pillar_completed'
  | 'audit_score_calculated'
  | 'crawl_completed';

export type TelemetryNodePageType =
  | 'homepage'
  | 'internal'
  | 'category'
  | 'blog'
  | 'product_service'
  | 'external'
  | 'redirect'
  | 'failed'
  | 'unprocessed';

export interface CrawlerTelemetryEvent {
  eventType: CrawlerTelemetryEventType;
  auditId: string;
  urlId?: string;
  sourceUrl: string;
  destinationUrl: string;
  timestamp: string;
  httpStatus?: number | null;
  responseDurationMs?: number | null;
  crawlDepth?: number;
  discoveryMethod?: string;
  redirectDestination?: string | null;
  referrerUrl?: string | null;
  anchorText?: string | null;
  isInternal?: boolean;
  attemptNumber?: number;
  errorMessage?: string | null;
  pageType?: TelemetryNodePageType;
  title?: string | null;
  pillar?: string;
  pillarScore?: number | null;
  overallScore?: number | null;
}

export interface CrawlerTopologyNode {
  id: string;
  url: string;
  label: string;
  pageType: TelemetryNodePageType;
  statusCode: number | null;
  crawlDepth: number;
  discoveryMethod: string;
  title: string | null;
  responseTimeMs: number | null;
  inboundCount: number;
  outboundCount: number;
  isInternal: boolean;
  redirectDestination: string | null;
  errorMessage: string | null;
}

export interface CrawlerTopologyRoute {
  id: string;
  routeNumber: number;
  sourceUrl: string;
  sourceLabel: string;
  destinationUrl: string;
  destinationLabel: string;
  httpStatus: number | null;
  responseTimeMs: number | null;
  discoveryMethod: string;
  crawlDepth: number;
  redirectDestination: string | null;
  referrerUrl: string | null;
  anchorText: string | null;
  isInternal: boolean;
  timestamp: string;
  attemptNumber: number;
  errorMessage: string | null;
  state: 'success' | 'redirect' | 'error' | 'active' | 'pending';
}

export interface AuditTelemetryResponse {
  auditId: string;
  seedOrigin: string;
  status: string;
  nodes: CrawlerTopologyNode[];
  routes: CrawlerTopologyRoute[];
  summary: {
    totalDiscovered: number;
    crawledCount: number;
    routeCount: number;
    successfulCount: number;
    redirectedCount: number;
    failedCount: number;
    truncated: boolean;
  };
}

export interface AuditProgressEvent {
  id: string;
  auditId: string;
  stage: AuditStatus;
  message: string;
  metrics?: {
    discovered?: number;
    fetched?: number;
    htmlFetched?: number;
    rendered?: number;
    failed?: number;
    blocked?: number;
    totalTarget?: number;
    enginesCompleted?: number;
    totalEngines?: number;
  };
  telemetry?: CrawlerTelemetryEvent;
  timestamp: string;
}

export function validateCrawlInvariants(metrics: DetailedCrawlMetrics): string[] {
  const violations: string[] = [];
  if (metrics.fetching.uniqueUrlsFetched > metrics.fetching.fetchAttempts) {
    violations.push('uniqueUrlsFetched exceeds fetchAttempts');
  }
  if (metrics.rendering.successfulRenders > metrics.rendering.renderingAttempts) {
    violations.push('successfulRenders exceeds renderingAttempts');
  }
  if (metrics.rendering.successfulRenders > metrics.htmlAnalysis.eligibleHtml200Pages) {
    violations.push('successfulRenders exceeds eligibleHtml200Pages');
  }
  if (metrics.htmlAnalysis.analyzedHtmlPages > metrics.htmlAnalysis.eligibleHtml200Pages) {
    violations.push('analyzedHtmlPages exceeds eligibleHtml200Pages');
  }
  return violations;
}
