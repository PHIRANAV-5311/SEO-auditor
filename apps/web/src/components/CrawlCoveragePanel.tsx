'use client';

import type { CrawlCoverageSummary } from '@seo-auditor/shared';
import { AlertTriangle, CheckCircle2, Globe2, Layers } from 'lucide-react';
import { useTheme } from '@/components/Providers';

export function CrawlCoveragePanel({ coverage }: { coverage: CrawlCoverageSummary | null }) {
  const { palette } = useTheme();

  if (!coverage) {
    return (
      <div className="seonexa-card rounded-2xl p-5 text-xs" style={{ color: 'var(--text-secondary)' }}>
        Crawl coverage counters will appear once discovery begins.
      </div>
    );
  }

  return (
    <div className="seonexa-card rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Globe2 className="h-4 w-4" style={{ color: palette.cyan }} aria-hidden="true" />
          <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            Crawl Coverage &amp; Resource Accounting
          </h3>
        </div>
        <span
          className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold"
          style={{
            borderColor: coverage.isPartial ? palette.orange : palette.green,
            color: coverage.isPartial ? palette.orange : palette.green,
          }}
        >
          {coverage.isPartial ? (
            <>
              <AlertTriangle className="h-3 w-3" /> Partial Sample ({coverage.coveragePercentage}%)
            </>
          ) : (
            <>
              <CheckCircle2 className="h-3 w-3" /> Complete Coverage ({coverage.coveragePercentage}%)
            </>
          )}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
        {[
          { label: 'Discovered URLs', val: coverage.totalDiscovered, col: palette.textPrimary },
          { label: 'Fetched URLs', val: coverage.fetchedCount, col: palette.cyan },
          { label: 'Chromium Rendered', val: coverage.renderedCount, col: palette.violet },
          { label: 'Redirects (3xx)', val: coverage.redirectedCount, col: palette.orange },
          { label: 'Robots Blocked', val: coverage.robotsBlockedCount, col: palette.blue },
          { label: 'Failed URLs', val: coverage.failedCount, col: palette.red },
        ].map((item) => (
          <div key={item.label} className="seonexa-subcard rounded-xl p-3">
            <div className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>{item.label}</div>
            <div className="mt-1 font-display text-lg font-bold tabular-nums" style={{ color: item.col }}>
              {item.val.toLocaleString()}
            </div>
          </div>
        ))}
      </div>

      {coverage.detailed && (
        <div className="flex flex-wrap items-center gap-4 border-t pt-3 text-[11px]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
          <span className="inline-flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5" style={{ color: palette.cyan }} />
            Eligible 200 HTML: <strong style={{ color: 'var(--text-primary)' }}>{coverage.detailed.htmlAnalysis.eligibleHtml200Pages}</strong>
          </span>
          <span>On-Page Analyzed: <strong style={{ color: 'var(--text-primary)' }}>{coverage.detailed.htmlAnalysis.analyzedHtmlPages}</strong></span>
          <span>Documents Excluded from HTML Cap: <strong style={{ color: 'var(--text-primary)' }}>{coverage.detailed.documentsAndAssets.discoveredDocuments}</strong></span>
          <span>Render Coverage: <strong style={{ color: palette.violet }}>{coverage.detailed.rendering.renderingCoveragePercentage}%</strong></span>
        </div>
      )}
    </div>
  );
}
