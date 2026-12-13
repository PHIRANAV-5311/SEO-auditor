'use client';

import type { CrawlCoverageSummary } from '@seo-auditor/shared';

export function CrawlCoveragePanel({ coverage }: { coverage: CrawlCoverageSummary | null }) {
  if (!coverage) {
    return (
      <div className="glass-card rounded-2xl p-5 text-sm text-slate-400">
        Crawl coverage telemetry is awaiting worker completion.
      </div>
    );
  }

  const d = coverage.detailed;
  const stats = [
    { label: 'Discovered URLs', value: coverage.totalDiscovered, color: 'text-white' },
    {
      label: d ? 'HTML Pages Fetched' : 'Fetched (HTTP)',
      value: d ? d.htmlAnalysis.fetchedHtmlResponses : coverage.fetchedCount,
      color: 'text-[#00F0FF]',
    },
    {
      label: d ? `Rendered (${d.rendering.renderingCoveragePercentage}% HTML)` : 'Rendered (Chromium)',
      value: coverage.renderedCount,
      color: 'text-[#39FF14]',
    },
    { label: 'Robots-Blocked', value: coverage.robotsBlockedCount, color: 'text-amber-300' },
    { label: 'Failed / Unverified', value: coverage.failedCount, color: 'text-[#FF00E5]' },
    { label: 'Skipped', value: coverage.skippedCount, color: 'text-slate-400' },
  ];

  return (
    <div className="glass-card rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-semibold text-white">Crawl Coverage & Completeness</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            {coverage.coveragePercentage}% of candidate HTML pages processed
            {coverage.isPartial ? ' — Partial crawl (bounded by configured crawl limit/depth).' : ' — Complete within scope.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {d && (
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium border ${
                d.invariantsPassed
                  ? 'border-[#39FF14]/30 bg-[#39FF14]/10 text-[#39FF14]'
                  : 'border-[#FF00E5]/40 bg-[#FF00E5]/10 text-[#FF00E5]'
              }`}
            >
              {d.invariantsPassed ? 'Accounting Invariants OK' : 'Invariant Warning'}
            </span>
          )}
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
              coverage.isPartial
                ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                : 'bg-[#39FF14]/15 text-[#39FF14] border border-[#39FF14]/30'
            }`}
          >
            {coverage.coveragePercentage}% HTML Coverage
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="text-[11px] text-slate-400">{s.label}</div>
            <div className={`mt-1 font-display text-xl font-bold ${s.color}`}>{s.value}</div>
          </div>
        ))}
      </div>

      {d && (
        <div className="grid grid-cols-1 gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs text-slate-300 sm:grid-cols-3">
          <div>
            <span className="text-slate-400">HTML Analysis: </span>
            {d.htmlAnalysis.analyzedHtmlPages} analyzed / {d.htmlAnalysis.eligibleHtml200Pages} eligible 200 HTML
          </div>
          <div>
            <span className="text-slate-400">Rendering Coverage: </span>
            {d.rendering.successfulRenders} / {d.rendering.eligibleRenderingCandidates} eligible HTML ({d.rendering.renderingCapExcludedPages} cap-excluded)
          </div>
          <div>
            <span className="text-slate-400">Docs & Assets: </span>
            {d.documentsAndAssets.checkedDocuments} docs · {d.documentsAndAssets.checkedAssets} assets · {d.documentsAndAssets.emailObfuscationLinks} CF email-protected
          </div>
        </div>
      )}
    </div>
  );
}
