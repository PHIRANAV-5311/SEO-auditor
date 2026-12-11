'use client';

import { Line, LineChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export interface HistoryEntry {
  auditId: string;
  status: string;
  rubricVersion: string;
  createdAt: string;
  seoHealthScore: number | null;
  measurementCoverage: number | null;
  aeoReadinessScore: number | null;
}

export interface HistoryComparison {
  previousAuditId: string;
  compatible: boolean;
  compatibilityNote: string;
  scoreDelta: number | null;
  aeoDelta: number | null;
  resolvedFindings: string[];
  newFindings: string[];
}

export function HistoryComparisonPanel({
  history,
  comparison,
}: {
  history: HistoryEntry[];
  comparison: HistoryComparison | null;
}) {
  const completed = [...history].filter((h) => h.status === 'completed').reverse();
  const chartData = completed.map((h) => ({
    date: new Date(h.createdAt).toLocaleDateString(),
    seo: h.seoHealthScore ?? 0,
    aeo: h.aeoReadinessScore ?? 0,
  }));

  return (
    <div className="glass-card rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-semibold text-white">Historical Audit Comparison</h3>
          <p className="text-xs text-slate-400">
            Track score changes, resolved findings, and new regressions across compatible audits.
          </p>
        </div>
        {comparison && (
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs border ${
              comparison.compatible
                ? 'border-[#39FF14]/30 bg-[#39FF14]/10 text-[#39FF14]'
                : 'border-amber-400/30 bg-amber-400/10 text-amber-300'
            }`}
          >
            {comparison.compatibilityNote}
          </span>
        )}
      </div>

      {comparison && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="text-[11px] text-slate-400">SEO Score Delta</div>
            <div className="mt-1 font-display text-xl font-bold text-[#00F0FF]">
              {comparison.scoreDelta !== null ? `${comparison.scoreDelta >= 0 ? '+' : ''}${comparison.scoreDelta}` : 'N/A'}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="text-[11px] text-slate-400">AEO Score Delta</div>
            <div className="mt-1 font-display text-xl font-bold text-white">
              {comparison.aeoDelta !== null ? `${comparison.aeoDelta >= 0 ? '+' : ''}${comparison.aeoDelta}` : 'N/A'}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="text-[11px] text-slate-400">Resolved Findings</div>
            <div className="mt-1 font-display text-xl font-bold text-[#39FF14]">
              {comparison.resolvedFindings.length}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="text-[11px] text-slate-400">New Findings</div>
            <div className="mt-1 font-display text-xl font-bold text-[#FF00E5]">
              {comparison.newFindings.length}
            </div>
          </div>
        </div>
      )}

      {chartData.length > 1 ? (
        <div className="h-52 w-full rounded-xl border border-white/10 bg-black/30 p-3">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
              <XAxis dataKey="date" stroke="#94a3b8" fontSize={12} />
              <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={12} />
              <Tooltip contentStyle={{ backgroundColor: '#111318', borderColor: 'rgba(255,255,255,0.15)' }} />
              <Line type="monotone" dataKey="seo" name="SEO Health" stroke="#00F0FF" strokeWidth={2} />
              <Line type="monotone" dataKey="aeo" name="AEO Readiness" stroke="#39FF14" strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 text-xs text-slate-400">
          Run a Re-Run Audit after making fixes to compare historical trends and automatically verify resolved issues.
        </div>
      )}
    </div>
  );
}
