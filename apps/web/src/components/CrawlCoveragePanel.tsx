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

  const stats = [
    { label: 'Discovered URLs', value: coverage.totalDiscovered, color: 'text-white' },
    { label: 'Fetched (HTTP)', value: coverage.fetchedCount, color: 'text-[#00F0FF]' },
    { label: 'Rendered (Chromium)', value: coverage.renderedCount, color: 'text-[#39FF14]' },
    { label: 'Robots-Blocked', value: coverage.robotsBlockedCount, color: 'text-amber-300' },
    { label: 'Failed', value: coverage.failedCount, color: 'text-[#FF00E5]' },
    { label: 'Skipped', value: coverage.skippedCount, color: 'text-slate-400' },
  ];

  return (
    <div className="glass-card rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-semibold text-white">Crawl Coverage & Completeness</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            {coverage.coveragePercentage}% of discovered URLs processed
            {coverage.isPartial ? ' — Partial crawl (bounded by configured crawl limit/depth).' : ' — Complete within scope.'}
          </p>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
            coverage.isPartial
              ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
              : 'bg-[#39FF14]/15 text-[#39FF14] border border-[#39FF14]/30'
          }`}
        >
          {coverage.coveragePercentage}% Coverage
        </span>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="text-[11px] text-slate-400">{s.label}</div>
            <div className={`mt-1 font-display text-xl font-bold ${s.color}`}>{s.value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
