'use client';

import { Line, LineChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useTheme } from '@/components/Providers';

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
  const { palette } = useTheme();
  const completed = [...history].filter((h) => h.status === 'completed').reverse();
  const chartData = completed.map((h) => ({
    date: new Date(h.createdAt).toLocaleDateString(),
    seo: h.seoHealthScore ?? 0,
    aeo: h.aeoReadinessScore ?? 0,
  }));

  return (
    <div className="seonexa-card seonexa-card-interactive rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            Historical Audit Comparison
          </h3>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            Track score deltas, resolved findings, and new regressions across compatible audits.
          </p>
        </div>
        {comparison && (
          <span
            className="rounded-full px-2.5 py-0.5 text-xs border"
            style={{
              borderColor: comparison.compatible ? palette.green : palette.orange,
              color: comparison.compatible ? palette.green : palette.orange,
            }}
          >
            {comparison.compatible ? 'Compatible Rubric' : 'Rubric Version Diff'}
          </span>
        )}
      </div>

      {comparison && (
        <div className="seonexa-subcard rounded-xl p-3 text-xs space-y-1">
          <div style={{ color: 'var(--text-secondary)' }}>{comparison.compatibilityNote}</div>
          <div className="flex flex-wrap gap-4 font-mono" style={{ color: 'var(--text-primary)' }}>
            <span>SEO Delta: <strong>{comparison.scoreDelta !== null ? `${comparison.scoreDelta >= 0 ? '+' : ''}${comparison.scoreDelta}` : '—'}</strong></span>
            <span>AEO Delta: <strong>{comparison.aeoDelta !== null ? `${comparison.aeoDelta >= 0 ? '+' : ''}${comparison.aeoDelta}` : '—'}</strong></span>
            <span style={{ color: palette.green }}>Resolved: {comparison.resolvedFindings.length}</span>
            <span style={{ color: palette.red }}>New: {comparison.newFindings.length}</span>
          </div>
        </div>
      )}

      {chartData.length > 0 && (
        <div className="h-44 seonexa-subcard rounded-xl p-3">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke={palette.border} strokeOpacity={0.4} />
              <XAxis dataKey="date" stroke={palette.textSecondary} tick={{ fill: palette.textSecondary, fontSize: 10 }} />
              <YAxis domain={[0, 100]} stroke={palette.textSecondary} tick={{ fill: palette.textSecondary, fontSize: 10 }} />
              <Tooltip contentStyle={{ backgroundColor: palette.surface, borderColor: palette.border, color: palette.textPrimary, borderRadius: '10px' }} />
              <Line type="monotone" dataKey="seo" name="SEO Health" stroke={palette.green} strokeWidth={2.5} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="aeo" name="AEO Readiness" stroke={palette.violet} strokeWidth={2.5} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
