'use client';

import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { ScoreProjectionResult } from '@seo-auditor/shared';
import { apiFetch } from '@/lib/api';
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
    { name: 'Current Measured', score: projection.currentScore ?? 0 },
    { name: 'Projected Scenario', score: projection.projectedScore ?? 0 },
  ];

  return (
    <div className="glass-card rounded-2xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="font-display text-base font-semibold text-white">Scenario-Based Score Projection</h3>
          <p className="text-xs text-[#00F0FF] mt-0.5">{projection.label}</p>
          <p className="text-xs text-slate-400 mt-1 max-w-2xl">{projection.disclaimer}</p>
        </div>
        <div className="text-right">
          <div className="text-xs text-slate-400">Expected Improvement</div>
          <div className="font-display text-2xl font-bold text-[#39FF14]">
            +{projection.expectedImprovement} pts
          </div>
          <div className="text-[11px] text-slate-400">
            {loading ? 'Recalculating rubric...' : `${projection.remainingIssueCount} issue families remaining`}
          </div>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="h-56 w-full rounded-xl border border-white/10 bg-black/30 p-3">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
              <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} />
              <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={12} />
              <Tooltip
                contentStyle={{ backgroundColor: '#111318', borderColor: 'rgba(255,255,255,0.15)', color: '#fff' }}
              />
              <Bar dataKey="score" fill="#00F0FF" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
          <div className="text-xs font-medium text-slate-300 mb-1">
            Select fixes to simulate in the v4.0.0 scoring rubric:
          </div>
          {recommendations.slice(0, 10).map((rec) => {
            const checked = selectedFamilies.includes(rec.issueFamily);
            return (
              <label
                key={rec.issueFamily}
                className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2 text-xs cursor-pointer hover:bg-white/[0.04]"
              >
                <span className="flex items-center gap-2 text-slate-200">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleFamily(rec.issueFamily)}
                    className="accent-[#00F0FF]"
                  />
                  {rec.title}
                </span>
                <span className="text-[#39FF14] font-mono shrink-0">+{rec.expectedScoreImpact}</span>
              </label>
            );
          })}
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-xs text-slate-400">
        <strong className="text-slate-300">Ranking Projection Status: </strong>
        {projection.rankingProjectionNote}
      </div>
    </div>
  );
}
