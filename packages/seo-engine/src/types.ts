import type { ExtractedHtmlData } from '@seo-auditor/crawler';
import type { RawVsRenderedDiff } from '@seo-auditor/renderer';

export interface CrawledPageRecord {
  url: string;
  finalUrl: string;
  statusCode: number;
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
