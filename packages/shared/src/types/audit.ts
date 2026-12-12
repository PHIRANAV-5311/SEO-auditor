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
}

export interface AuditProgressEvent {
  id: string;
  auditId: string;
  stage: AuditStatus;
  message: string;
  metrics?: {
    discovered?: number;
    fetched?: number;
    rendered?: number;
    failed?: number;
    blocked?: number;
    totalTarget?: number;
    enginesCompleted?: number;
    totalEngines?: number;
  };
  timestamp: string;
}
