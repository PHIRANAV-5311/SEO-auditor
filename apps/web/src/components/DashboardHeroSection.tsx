'use client';

import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Bot, Gauge, Globe, Link2, Monitor, ShieldCheck, ShieldPlus, Smartphone, Wrench } from 'lucide-react';
import { useTheme } from '@/components/Providers';
import { ScoreGauge } from '@/components/ScoreGauge';

export interface PillarRow {
  pillar: string;
  label: string;
  score: number | null;
  weight: number;
  available: boolean;
  findingCount: number;
}

export interface FindingSummaryItem {
  id: string;
  severity: string;
  category: string;
}

export interface HistoryPoint {
  auditId: string;
  status: string;
  createdAt: string;
  seoHealthScore: number | null;
  aeoReadinessScore: number | null;
}

export interface PersistedSeveritySummary {
  Critical: number;
  High: number;
  Medium: number;
  Low: number;
  Informational?: number;
}

export function DashboardHeroSection({
  domainUrl,
  auditStatus,
  completedAt,
  createdAt,
  deviceProfile,
  seoHealthScore,
  aeoReadinessScore,
  measurementCoverage,
  scoreStatus,
  pillars,
  findings,
  severitySummary,
  history,
  scoreDelta,
  aeoDelta,
}: {
  domainUrl?: string;
  auditStatus?: string;
  completedAt?: string | null;
  createdAt?: string | null;
  deviceProfile?: string;
  seoHealthScore: number | null;
  aeoReadinessScore: number;
  measurementCoverage: number;
  scoreStatus: string;
  pillars: PillarRow[];
  findings: FindingSummaryItem[];
  severitySummary?: PersistedSeveritySummary | null;
  history: HistoryPoint[];
  scoreDelta?: number | null;
  aeoDelta?: number | null;
}) {
  const { palette, theme } = useTheme();

  const severityCounts = useMemo(() => {
    if (severitySummary) {
      const critical = severitySummary.Critical;
      const high = severitySummary.High;
      const medium = severitySummary.Medium;
      const low = severitySummary.Low + (severitySummary.Informational ?? 0);
      return { critical, high, medium, low, total: critical + high + medium + low };
    }
    let critical = 0;
    let high = 0;
    let medium = 0;
    let low = 0;
    for (const f of findings) {
      if (f.severity === 'Critical') critical++;
      else if (f.severity === 'High') high++;
      else if (f.severity === 'Medium') medium++;
      else low++;
    }
    return { critical, high, medium, low, total: findings.length };
  }, [findings, severitySummary]);

  const donutData = [
    { name: 'Critical', value: severityCounts.critical, color: palette.red },
    { name: 'High', value: severityCounts.high, color: palette.orange },
    { name: 'Medium', value: severityCounts.medium, color: palette.green },
    { name: 'Low', value: severityCounts.low, color: palette.blue },
  ].filter((d) => d.value > 0);

  const trendData = useMemo(() => {
    const completed = [...history].filter((h) => h.status === 'completed').reverse().slice(-6);
    if (completed.length > 0) {
      return completed.map((h, i) => ({
        label: h.createdAt ? new Date(h.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : `Audit ${i + 1}`,
        score: Math.round(h.seoHealthScore ?? 0),
      }));
    }
    return seoHealthScore !== null ? [{ label: 'Current', score: Math.round(seoHealthScore) }] : [];
  }, [history, seoHealthScore]);

  const latestTrendScore = trendData.length > 0 ? trendData[trendData.length - 1]?.score : null;

  const fiveEngines = useMemo(() => {
    const aeoCount = findings.filter((f) => f.category === 'aeo').length;
    const rows = pillars.map((p) => ({
      key: p.pillar,
      label: p.label,
      score: p.score,
      available: p.available,
      status: p.available ? (p.score !== null && p.score >= 80 ? 'Healthy' : 'Needs Review') : 'Unavailable',
      findingsCount: p.findingCount,
      delta: null as number | null,
      icon: p.pillar === 'onpage' ? Globe : p.pillar === 'speed' ? Gauge : p.pillar === 'offpage' ? Link2 : Wrench,
    }));
    rows.splice(3, 0, {
      key: 'aeo',
      label: 'AEO & AI Search Readiness',
      score: Math.round(aeoReadinessScore),
      available: true,
      status: aeoReadinessScore >= 80 ? 'Ready' : 'Review',
      findingsCount: aeoCount,
      delta: aeoDelta ?? null,
      icon: Bot,
    });
    return rows;
  }, [pillars, findings, aeoReadinessScore, aeoDelta]);

  const confidenceLabel =
    scoreStatus === 'verified' ? '95%+' : scoreStatus === 'provisional' ? `${Math.round(measurementCoverage)}%` : 'LOW';

  const timestampStr = completedAt
    ? new Date(completedAt).toLocaleString()
    : createdAt
      ? new Date(createdAt).toLocaleString()
      : null;

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12 items-stretch">
      {/* Left 8 Cols: Domain Banner + 4 Scorecards + 5 Intelligence Engine Cards (Panel 3 Reference) */}
      <div className="xl:col-span-8 flex flex-col gap-4 justify-between">
        {domainUrl && (
          <div className="seonexa-card rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              {/* Enterprise Target Domain Badge */}
              <div
                className="hidden sm:flex h-10 w-10 items-center justify-center rounded-lg border shrink-0"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-elevated)',
                  color: palette.cyan,
                }}
                aria-hidden="true"
              >
                <Globe className="h-5 w-5" />
              </div>

              <div className="min-w-0">
                <div className="truncate font-display text-sm sm:text-base font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                  {domainUrl}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  <span
                    className="inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[10px] font-mono uppercase"
                    style={{
                      borderColor: auditStatus === 'completed' ? palette.green : palette.cyan,
                      color: auditStatus === 'completed' ? palette.green : palette.cyan,
                      backgroundColor: auditStatus === 'completed' ? 'rgba(16, 185, 129, 0.10)' : 'rgba(56, 189, 248, 0.10)',
                    }}
                  >
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: auditStatus === 'completed' ? palette.green : palette.cyan }} />
                    {auditStatus === 'completed' ? 'Completed' : auditStatus}
                  </span>
                  {timestampStr && <span className="font-mono text-[11px]">{timestampStr}</span>}
                </div>
              </div>
            </div>

            <div
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium capitalize shrink-0"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
            >
              {deviceProfile === 'mobile' ? (
                <Smartphone className="h-3.5 w-3.5" style={{ color: palette.cyan }} aria-hidden="true" />
              ) : (
                <Monitor className="h-3.5 w-3.5" style={{ color: palette.cyan }} aria-hidden="true" />
              )}
              {deviceProfile ?? 'mobile'}
            </div>
          </div>
        )}

        {/* 4 Overall Scorecards */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="seonexa-card seonexa-card-interactive rounded-2xl p-4 flex flex-col items-center justify-center">
            <ScoreGauge
              score={seoHealthScore}
              label="SEO Score"
              subtitle={
                scoreDelta !== null && scoreDelta !== undefined
                  ? `${scoreDelta >= 0 ? '+' : ''}${scoreDelta}% vs prev`
                  : scoreStatus
              }
              accentColor={palette.green}
              size={112}
            />
          </div>

          <div className="seonexa-card seonexa-card-interactive rounded-2xl p-4 flex flex-col items-center justify-center text-center">
            <div
              className="flex h-12 w-12 items-center justify-center rounded-full border mb-2"
              style={{ borderColor: palette.violet, backgroundColor: 'rgba(134, 87, 255, 0.14)', color: palette.violet }}
            >
              <Bot className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>AEO Readiness</div>
            <div className="mt-1 font-display text-2xl font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {Math.round(aeoReadinessScore)}
              <span className="text-xs font-normal" style={{ color: 'var(--text-secondary)' }}>/100</span>
            </div>
          </div>

          <div className="seonexa-card seonexa-card-interactive rounded-2xl p-4 flex flex-col items-center justify-center text-center">
            <div
              className="flex h-12 w-12 items-center justify-center rounded-full border mb-2"
              style={{ borderColor: palette.green, backgroundColor: 'rgba(22, 230, 160, 0.14)', color: palette.green }}
            >
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Coverage</div>
            <div className="mt-1 font-display text-2xl font-bold tabular-nums" style={{ color: palette.green }}>
              {measurementCoverage.toFixed(1)}%
            </div>
          </div>

          <div className="seonexa-card seonexa-card-interactive rounded-2xl p-4 flex flex-col items-center justify-center text-center">
            <div
              className="flex h-12 w-12 items-center justify-center rounded-full border mb-2"
              style={{ borderColor: palette.cyan, backgroundColor: 'rgba(0, 217, 255, 0.14)', color: palette.cyan }}
            >
              <ShieldPlus className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Confidence</div>
            <div className="mt-1 font-display text-xl font-bold uppercase" style={{ color: palette.cyan }}>
              {confidenceLabel}
            </div>
            <div className="text-[10px] font-mono uppercase" style={{ color: 'var(--text-secondary)' }}>
              {scoreStatus}
            </div>
          </div>
        </div>

        {/* Five Intelligence Engine Cards (Part 6 Requirement) */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
          {fiveEngines.map((eng) => {
            const Icon = eng.icon;
            const col = !eng.available
              ? palette.orange
              : (eng.score ?? 0) >= 80
                ? palette.green
                : (eng.score ?? 0) >= 55
                  ? palette.cyan
                  : palette.red;
            return (
              <div
                key={eng.key}
                className="seonexa-card seonexa-card-interactive relative overflow-hidden rounded-xl p-3.5 space-y-2.5 flex flex-col justify-between min-w-0"
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-[2px]"
                  style={{ backgroundColor: col, opacity: 0.8 }}
                />
                <div className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                  <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: col }} aria-hidden="true" />
                  <span className="truncate" title={eng.label}>{eng.label}</span>
                </div>

                <div>
                  {eng.available && eng.score !== null ? (
                    <div className="font-display text-xl font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                      {eng.score}
                      <span className="text-[11px] font-normal" style={{ color: 'var(--text-secondary)' }}>/100</span>
                    </div>
                  ) : (
                    <div className="text-xs font-semibold" style={{ color: palette.orange }}>Unavailable</div>
                  )}

                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--gauge-track)' }}>
                    <div
                      className="h-full rounded-full transition-all duration-700"
                      style={{ width: `${eng.available && eng.score !== null ? Math.min(100, eng.score) : 0}%`, backgroundColor: col }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                  <span className="truncate" style={{ color: col }}>{eng.status}</span>
                  {eng.delta !== null ? (
                    <span className="shrink-0" style={{ color: eng.delta >= 0 ? palette.green : palette.red }}>
                      {eng.delta >= 0 ? '+' : ''}{eng.delta}%
                    </span>
                  ) : (
                    <span className="shrink-0" style={{ color: 'var(--text-secondary)' }}>
                      {eng.findingsCount} {eng.findingsCount === 1 ? 'issue' : 'issues'}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right 4 Cols: Issue Distribution Donut + Performance Trend AreaChart (Panel 3 Reference) */}
      <div className="xl:col-span-4 flex flex-col gap-4 justify-between">
        <div className="seonexa-card seonexa-card-interactive rounded-2xl p-5 flex-1 flex flex-col justify-center">
          <div className="text-xs font-semibold mb-3" style={{ color: 'var(--text-primary)' }}>
            Issue Distribution
          </div>
          <div className="grid grid-cols-2 items-center gap-3">
            <div className="relative h-40">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donutData.length > 0 ? donutData : [{ name: 'Clean', value: 1, color: palette.green }]}
                    dataKey="value"
                    innerRadius={42}
                    outerRadius={60}
                    paddingAngle={3}
                    cornerRadius={4}
                    stroke="none"
                  >
                    {(donutData.length > 0 ? donutData : [{ name: 'Clean', value: 1, color: palette.green }]).map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: palette.surface,
                      borderColor: palette.border,
                      color: palette.textPrimary,
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-display text-xl font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                  {severityCounts.total}
                </span>
                <span className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>Issues</span>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              {[
                { label: 'Critical', val: severityCounts.critical, color: palette.red },
                { label: 'High', val: severityCounts.high, color: palette.orange },
                { label: 'Medium', val: severityCounts.medium, color: palette.green },
                { label: 'Low', val: severityCounts.low, color: palette.blue },
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                    {item.label}
                  </span>
                  <span className="font-mono font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                    {item.val}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="seonexa-card seonexa-card-interactive rounded-2xl p-5 flex-1 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              Performance Trend
            </span>
            <div className="flex items-center gap-2">
              {latestTrendScore !== null && (
                <span className="rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold" style={{ backgroundColor: palette.cyan, color: '#04101E' }}>
                  {latestTrendScore}
                </span>
              )}
              <span className="rounded-md border px-2 py-0.5 font-mono text-[10px]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
                Last {trendData.length} Audit(s)
              </span>
            </div>
          </div>
          <div className="h-32 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                <defs>
                  <linearGradient id="snxTrendFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={palette.cyan} stopOpacity={theme === 'dark' ? 0.38 : 0.25} />
                    <stop offset="95%" stopColor={palette.cyan} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={palette.border} strokeOpacity={0.4} />
                <XAxis dataKey="label" tick={{ fill: palette.textSecondary, fontSize: 10 }} stroke={palette.border} />
                <YAxis domain={[0, 100]} tick={{ fill: palette.textSecondary, fontSize: 10 }} stroke={palette.border} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: palette.surface,
                    borderColor: palette.border,
                    color: palette.textPrimary,
                    borderRadius: '10px',
                    fontSize: '11px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="score"
                  stroke={palette.cyan}
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: palette.cyan, strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: '#FFFFFF', stroke: palette.cyan, strokeWidth: 2 }}
                  fill="url(#snxTrendFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
