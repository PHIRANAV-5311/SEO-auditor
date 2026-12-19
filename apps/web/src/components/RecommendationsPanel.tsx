'use client';

import { useState } from 'react';
import { CheckCircle2, Clock, ShieldAlert } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useTheme } from '@/components/Providers';

export interface RecommendationRow {
  id: string;
  rank: number;
  issueFamily: string;
  category: string;
  title: string;
  affectedPagesCount: number;
  sampleUrlsJson: string[];
  evidenceSummary: string;
  whyItMatters: string;
  recommendedFix: string;
  expectedScoreImpact: number;
  confidence: string;
  difficulty: string;
  verificationMethod: string;
  fixStatus: 'open' | 'marked_completed_unverified' | 'verified_resolved';
}

export function RecommendationsPanel({
  auditId,
  recommendations,
  onUpdated,
}: {
  auditId: string;
  recommendations: RecommendationRow[];
  onUpdated: () => void;
}) {
  const { palette } = useTheme();
  const [busyFamily, setBusyFamily] = useState<string | null>(null);

  const toggleFix = async (rec: RecommendationRow) => {
    if (rec.fixStatus === 'verified_resolved') return;
    setBusyFamily(rec.issueFamily);
    try {
      const nextStatus = rec.fixStatus === 'open' ? 'marked_completed_unverified' : 'open';
      await apiFetch(`/api/audits/${auditId}/fixes`, {
        method: 'POST',
        body: JSON.stringify({ issueFamily: rec.issueFamily, status: nextStatus }),
      });
      onUpdated();
    } finally {
      setBusyFamily(null);
    }
  };

  const top5 = recommendations.slice(0, 5);

  return (
    <div className="seonexa-card rounded-2xl p-5 space-y-4">
      <div>
        <h3 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
          Top Prioritized Recommendations
        </h3>
        <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
          Ranked by severity, affected page prevalence, and expected rubric impact. Marking completed does not raise measured scores until verified by a fresh re-crawl.
        </p>
      </div>

      {top5.length === 0 ? (
        <div className="seonexa-subcard rounded-xl p-5 text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
          No prioritized remediation recommendations generated for this audit.
        </div>
      ) : (
        <div className="space-y-3">
          {top5.map((rec) => {
            const statusCol =
              rec.fixStatus === 'verified_resolved'
                ? palette.green
                : rec.fixStatus === 'marked_completed_unverified'
                  ? palette.orange
                  : palette.cyan;
            return (
              <div key={rec.id} className="seonexa-subcard rounded-xl p-4 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold" style={{ color: palette.cyan }}>#{rec.rank}</span>
                      <span className="font-display text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{rec.title}</span>
                      <span className="rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
                        {rec.category}
                      </span>
                    </div>
                    <p className="mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{rec.recommendedFix}</p>
                  </div>

                  <button
                    type="button"
                    disabled={busyFamily === rec.issueFamily || rec.fixStatus === 'verified_resolved'}
                    onClick={() => toggleFix(rec)}
                    className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium shrink-0 disabled:opacity-60"
                    style={{ borderColor: statusCol, color: statusCol, backgroundColor: 'var(--bg-primary)' }}
                  >
                    {rec.fixStatus === 'verified_resolved' ? (
                      <><CheckCircle2 className="h-3.5 w-3.5" /> Verified Resolved</>
                    ) : rec.fixStatus === 'marked_completed_unverified' ? (
                      <><Clock className="h-3.5 w-3.5" /> Completed — Unverified</>
                    ) : (
                      <><ShieldAlert className="h-3.5 w-3.5" /> Mark Completed</>
                    )}
                  </button>
                </div>

                <div className="flex flex-wrap gap-4 text-[11px] font-mono" style={{ color: 'var(--text-secondary)' }}>
                  <span>Affected: <strong style={{ color: 'var(--text-primary)' }}>{rec.affectedPagesCount} pages</strong></span>
                  <span>Est. Impact: <strong style={{ color: palette.green }}>+{rec.expectedScoreImpact} pts</strong></span>
                  <span>Confidence: {rec.confidence}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
