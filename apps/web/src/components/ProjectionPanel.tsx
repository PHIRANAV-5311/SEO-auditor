'use client';

import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { ScoreProjectionResult } from '@seo-auditor/shared';
import { apiFetch } from '@/lib/api';
import { useTheme } from '@/components/Providers';
import type { RecommendationRow } from './RecommendationsPanel';

export function ProjectionPanel({
  auditId,
  initialProjection,
  recommendations,
}: {
  auditId: string;
  initialProjection: ScoreProjectionResult | null;
  recommendations: RecommendationRow[];
}) {
  const { palette } = useTheme();
  const [selectedFamilies, setSelectedFamilies] = useState<string[]>(
    initialProjection?.selectedIssueFamilies ?? recommendations.slice(0, 5).map((r) => r.issueFamily),
  );
  const [projection, setProjection] = useState<ScoreProjectionResult | null>(initialProjection);
  const [loading, setLoading] = useState(false);

  const toggleFamily = async (family: string) => {
    const next = selectedFamilies.includes(family)
      ? selectedFamilies.filter((f) => f !== family)
      : [...selectedFamilies, family];
    setSelectedFamilies(next);
    setLoading(true);
    try {
      const res = await apiFetch<{ projection: ScoreProjectionResult }>(
        `/api/audits/${auditId}/projection/simulate`,
        {
          method: 'POST',
          body: JSON.stringify({ resolvedIssueFamilies: next }),
        },
      );
      setProjection(res.projection);
    } finally {
      setLoading(false);
    }
  };

  if (!projection) return null;

  const chartData = [
    { name: 'Current Measured', score: projection.currentScore ?? 0, color: palette.blue },
    { name: 'Projected Scenario', score: projection.projectedScore ?? 0, color: palette.green },
  ];

  return (
    <div className="seonexa-card seonexa-card-interactive rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            Scenario-Based Score Projection
          </h3>
          <p className="text-xs mt-0.5" style={{ color: palette.cyan }}>{projection.label}</p>
          <p className="text-xs mt-1 max-w-2xl" style={{ color: 'var(--text-secondary)' }}>{projection.disclaimer}</p>
        </div>
        <div className="text-right">
          <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>Expected Improvement</div>
          <div className="font-display text-2xl font-bold tabular-nums" style={{ color: palette.green }}>
            {projection.expectedImprovement > 0 ? `+${projection.expectedImprovement} pts` : `${projection.expectedImprovement} pts`}
          </div>
          {loading && <div className="text-[10px]" style={{ color: palette.cyan }}>Recalculating...</div>}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 items-center">
        <div className="h-44 seonexa-subcard rounded-xl p-3">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke={palette.border} strokeOpacity={0.45} />
              <XAxis dataKey="name" stroke={palette.textSecondary} tick={{ fill: palette.textSecondary, fontSize: 11 }} />
              <YAxis domain={[0, 100]} stroke={palette.textSecondary} tick={{ fill: palette.textSecondary, fontSize: 11 }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                  color: palette.textPrimary,
                  borderRadius: '10px',
                }}
              />
              <Bar dataKey="score" radius={[8, 8, 0, 0]}>
                {chartData.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="flex flex-wrap gap-2">
          {recommendations.slice(0, 8).map((r) => {
            const active = selectedFamilies.includes(r.issueFamily);
            return (
              <button
                key={r.issueFamily}
                type="button"
                onClick={() => toggleFamily(r.issueFamily)}
                className="rounded-lg border px-2.5 py-1.5 text-xs transition"
                style={{
                  borderColor: active ? palette.cyan : 'var(--border-subtle)',
                  backgroundColor: active ? 'rgba(0,217,255,0.12)' : 'var(--bg-elevated)',
                  color: active ? palette.cyan : 'var(--text-secondary)',
                }}
              >
                {r.title}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
