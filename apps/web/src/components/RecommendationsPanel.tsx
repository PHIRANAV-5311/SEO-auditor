'use client';

import { useState } from 'react';
import { CheckCircle2, Clock, ShieldAlert } from 'lucide-react';
import { apiFetch } from '@/lib/api';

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
    <div className="glass-card rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="font-display text-base font-semibold text-white">Top 5 Prioritized Recommendations</h3>
          <p className="text-xs text-slate-400">
            Ranked by severity, affected page prevalence, confidence, and modeled score impact. Marking a fix completed does not alter measured scores until verified by a fresh re-crawl.
          </p>
        </div>
      </div>

      {top5.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 text-center text-sm text-slate-300">
          No open recommendations detected in this audit.
        </div>
      ) : (
        <div className="space-y-3">
          {top5.map((rec) => {
            const badge =
              rec.fixStatus === 'verified_resolved'
                ? { text: 'Verified Resolved', cls: 'bg-[#39FF14]/15 text-[#39FF14] border-[#39FF14]/30', Icon: CheckCircle2 }
                : rec.fixStatus === 'marked_completed_unverified'
                  ? { text: 'Marked Completed (Unverified)', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30', Icon: Clock }
                  : { text: 'Open Issue', cls: 'bg-[#FF00E5]/15 text-[#FF00E5] border-[#FF00E5]/30', Icon: ShieldAlert };

            return (
              <div key={rec.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs text-[#00F0FF]">#{rec.rank}</span>
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-slate-300">
                        {rec.category}
                      </span>
                      <h4 className="text-sm font-semibold text-white">{rec.title}</h4>
                    </div>
                    <p className="mt-1 text-xs text-slate-300">{rec.whyItMatters}</p>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="rounded-lg border border-[#39FF14]/30 bg-[#39FF14]/10 px-2.5 py-1 text-xs font-semibold text-[#39FF14]">
                      +{rec.expectedScoreImpact} pts est.
                    </span>
                    <button
                      disabled={busyFamily === rec.issueFamily || rec.fixStatus === 'verified_resolved'}
                      onClick={() => toggleFix(rec)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${badge.cls} disabled:opacity-60`}
                    >
                      <badge.Icon className="h-3.5 w-3.5" />
                      {badge.text}
                    </button>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-xs text-slate-400 md:grid-cols-2">
                  <div className="min-w-0 break-words">
                    <span className="text-slate-300 font-medium">Evidence: </span>
                    {rec.evidenceSummary}
                  </div>
                  <div className="min-w-0 break-words">
                    <span className="text-slate-300 font-medium">Recommended Fix: </span>
                    {rec.recommendedFix}
                  </div>
                  <div className="min-w-0 break-words">
                    <span className="text-slate-300 font-medium">Affected Pages: </span>
                    {rec.affectedPagesCount} ({rec.sampleUrlsJson.slice(0, 2).join(', ')})
                  </div>
                  <div className="min-w-0 break-words">
                    <span className="text-slate-300 font-medium">Verification: </span>
                    {rec.verificationMethod} ({rec.confidence} confidence · {rec.difficulty} effort)
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
