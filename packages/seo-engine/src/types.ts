import type {
  LinkVerificationStatus,
  ResourceType,
  StatusSource,
} from '@seo-auditor/shared';
import type { ExtractedHtmlData } from '@seo-auditor/crawler';
import type { RawVsRenderedDiff } from '@seo-auditor/renderer';

export interface CrawledPageRecord {
  url: string;
  finalUrl: string;
  httpMethod?: 'GET' | 'HEAD';
  statusCode: number; // 0 if no genuine HTTP response was received
  statusSource?: StatusSource;
  receivedHttpResponse?: boolean;
  networkErrorCode?: string;
  errorMessage?: string;
  proxyInfo?: string;
  resourceType?: ResourceType;
  verificationStatus?: LinkVerificationStatus;
  contentType: string;
  headers: Record<string, string>;
  responseTimeMs: number;
  responseBytes: number;
  depth: number;
  inSitemap: boolean;
  robotsBlocked: boolean;
  robotsMatchedRule?: string | null;
  redirectChain: Array<{ url: string; statusCode: number; location?: string }>;
  hasRedirectLoop: boolean;
  rawExtracted: ExtractedHtmlData | null;
  renderedExtracted: ExtractedHtmlData | null;
  renderSuccess: boolean;
  renderError?: string;
  consoleErrors: string[];
  failedResources: Array<{ url: string; reason: string }>;
  rawVsRenderedDiff: RawVsRenderedDiff | null;
  rawSnapshotKey?: string;
  renderedSnapshotKey?: string;
  screenshotKey?: string;
}

export function getEffectiveExtracted(page: CrawledPageRecord): ExtractedHtmlData | null {
  return page.renderedExtracted ?? page.rawExtracted;
}

export function isEligibleHtmlRecord(page: CrawledPageRecord): boolean {
  const rType = page.resourceType ?? (/html/i.test(page.contentType) ? 'HTML_PAGE' : 'UNKNOWN');
  return rType === 'HTML_PAGE';
}
