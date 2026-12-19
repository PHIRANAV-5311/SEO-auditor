'use client';

import { useMemo } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Lightbulb, Unlink } from 'lucide-react';
import { useTheme } from '@/components/Providers';
import type { FindingWithEvidence } from '@/components/EvidenceViewer';

export function CriticalIssueSpotlight({
  findings,
  onInspectEvidence,
}: {
  findings: FindingWithEvidence[];
  onInspectEvidence: () => void;
}) {
  const { palette, theme } = useTheme();

  const spotlight = useMemo(() => {
    const rank = { Critical: 0, High: 1, Medium: 2, Low: 3, Informational: 4 };
    const sorted = [...findings].sort(
      (a, b) => (rank[a.severity as keyof typeof rank] ?? 9) - (rank[b.severity as keyof typeof rank] ?? 9),
    );
    return sorted[0] ?? null;
  }, [findings]);

  const { affectedCount, occurrences } = useMemo(() => {
    if (!spotlight) return { affectedCount: 0, occurrences: 0 };
    if (spotlight.evidence?.uniqueSourcePagesCount != null) {
      return {
        affectedCount: spotlight.evidence.uniqueSourcePagesCount,
        occurrences: spotlight.evidence.rawOccurrencesCount ?? spotlight.evidence.uniqueSourcePagesCount,
      };
    }
    const peers = findings.filter((f) => f.ruleId === spotlight.ruleId);
    const uniqueUrls = new Set(peers.map((f) => f.affectedUrl));
    const totalOcc = peers.reduce((sum, f) => sum + (f.evidence?.rawOccurrencesCount ?? 1), 0);
    return {
      affectedCount: uniqueUrls.size || 1,
      occurrences: totalOcc || 1,
    };
  }, [findings, spotlight]);

  if (!spotlight) {
    return (
      <div className="seonexa-card rounded-2xl p-5 flex items-center gap-3">
        <CheckCircle2 className="h-6 w-6 shrink-0" style={{ color: palette.green }} aria-hidden="true" />
        <div>
          <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            No Critical Issues Detected
          </h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            Deterministic checks found zero severe errors in crawled pages.
          </p>
        </div>
      </div>
    );
  }

  const sevColor =
    spotlight.severity === 'Critical'
      ? palette.red
      : spotlight.severity === 'High'
        ? palette.orange
        : palette.cyan;
  const statusDisplay = spotlight.evidence?.statusCode ? `${spotlight.evidence.statusCode}` : spotlight.ruleId;
  const statusLabel =
    spotlight.evidence?.statusCode === 404
      ? 'Page Not Found'
      : spotlight.evidence?.statusCode
        ? `HTTP ${spotlight.evidence.statusCode}`
        : spotlight.category;

  return (
    <div
      className="seonexa-card seonexa-card-interactive relative overflow-hidden rounded-2xl p-5 flex flex-col justify-between space-y-4"
      style={{
        background:
          theme === 'dark' && spotlight.severity === 'Critical'
            ? 'radial-gradient(ellipse at 18% 0%, rgba(255, 77, 101, 0.14) 0%, var(--bg-surface) 58%)'
            : undefined,
      }}
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-12 items-start">
        <div className="md:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-[11px] font-semibold"
              style={{ borderColor: sevColor, color: sevColor, backgroundColor: 'rgba(255, 77, 101, 0.12)' }}
            >
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              {spotlight.severity} Issue
            </span>
            <span
              className="rounded-full border px-2.5 py-0.5 text-[11px] font-mono"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
            >
              {spotlight.category}
            </span>
          </div>

          <div>
            <h3 className="font-display text-lg font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              {spotlight.title}
            </h3>
            <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {spotlight.evidence?.detectedValue || spotlight.affectedUrl}
            </p>
          </div>

          <button
            type="button"
            onClick={onInspectEvidence}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition hover:border-[var(--accent-cyan)]"
            style={{
              borderColor: 'var(--border-strong)',
              backgroundColor: 'var(--bg-elevated)',
              color: palette.cyan,
            }}
          >
            View Examples <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Light Miniature Diagnostic Browser Frame (Panel 5 Reference) */}
        <div
          className="md:col-span-5 rounded-xl border overflow-hidden shadow-md"
          style={{ borderColor: 'var(--border-strong)', backgroundColor: '#F8FAFC', color: '#0F172A' }}
        >
          <div className="flex items-center gap-1.5 border-b border-slate-200 bg-slate-100 px-3 py-1.5">
            <span className="h-2 w-2 rounded-full bg-rose-500" />
            <span className="h-2 w-2 rounded-full bg-amber-400" />
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span className="ml-2 truncate font-mono text-[10px] text-slate-600">
              {spotlight.evidence?.targetUrl ?? spotlight.affectedUrl}
            </span>
          </div>
          <div className="p-4 flex flex-col items-center justify-center text-center space-y-1 min-h-[118px] bg-gradient-to-b from-white to-slate-50">
            <Unlink className="h-6 w-6 text-rose-500" aria-hidden="true" />
            <div
              className={`font-display font-extrabold text-rose-500 leading-tight break-all max-w-full ${
                statusDisplay.length > 8 ? 'text-xs font-mono' : 'text-2xl'
              }`}
            >
              {statusDisplay}
            </div>
            <div className="text-[11px] font-semibold text-slate-800">{statusLabel}</div>
            <div className="text-[10px] font-mono truncate max-w-full text-slate-500">{spotlight.detectionMethod}</div>
          </div>
        </div>
      </div>

      {/* 3 Metrics Footer + Recommended Action Box */}
      <div className="space-y-3 border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
        <div className="grid grid-cols-3 gap-3 text-xs">
          <div>
            <div className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>Affected Pages</div>
            <div className="mt-0.5 inline-flex items-center gap-1 font-display font-bold tabular-nums" style={{ color: sevColor }}>
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              {affectedCount}
            </div>
          </div>
          <div>
            <div className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>Occurrences</div>
            <div className="mt-0.5 font-display font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {occurrences}
            </div>
          </div>
          <div>
            <div className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>Confidence</div>
            <div className="mt-0.5 font-mono font-semibold" style={{ color: palette.cyan }}>
              {spotlight.confidence}
            </div>
          </div>
        </div>

        <div
          className="rounded-xl border p-3.5 flex items-start gap-2.5 text-xs"
          style={{
            borderColor: 'rgba(255, 170, 53, 0.28)',
            backgroundColor: theme === 'dark' ? 'rgba(255, 170, 53, 0.06)' : 'rgba(194, 109, 0, 0.06)',
          }}
        >
          <div
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border"
            style={{ borderColor: 'rgba(255, 170, 53, 0.38)', backgroundColor: 'rgba(255, 170, 53, 0.14)' }}
          >
            <Lightbulb className="h-4 w-4" style={{ color: palette.orange }} aria-hidden="true" />
          </div>
          <div>
            <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>Recommended Action</div>
            <p className="mt-0.5 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {spotlight.remediationGuidance}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
