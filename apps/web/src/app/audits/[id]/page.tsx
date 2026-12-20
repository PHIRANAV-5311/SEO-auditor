'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  Activity,
  Bot,
  CheckCircle2,
  Download,
  Gauge,
  GitCompareArrows,
  Globe,
  Home,
  Link2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Wrench,
  XCircle,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type {
  AuditProgressEvent,
  AuditTelemetryResponse,
  CrawlCoverageSummary,
  CrawlerTopologyRoute,
  ScoreProjectionResult,
} from '@seo-auditor/shared';
import { API_BASE_URL, apiFetch } from '@/lib/api';
import { createEmptyTopology, mergeTelemetryEvent } from '@/lib/telemetry';
import { useTheme } from '@/components/Providers';
import { ScoreReveal } from '@/components/ScoreReveal';
import { DashboardHeroSection, type PersistedSeveritySummary, type PillarRow } from '@/components/DashboardHeroSection';
import { CrawlCoveragePanel } from '@/components/CrawlCoveragePanel';
import { TelemetryCommandCenter } from '@/components/TelemetryCommandCenter';
import { CriticalIssueSpotlight } from '@/components/CriticalIssueSpotlight';
import { AuditReportPreview } from '@/components/AuditReportPreview';
import { RecommendationsPanel, type RecommendationRow } from '@/components/RecommendationsPanel';
import { EvidenceViewer, type FindingWithEvidence, type GroupedFindingSummary } from '@/components/EvidenceViewer';
import { ProjectionPanel } from '@/components/ProjectionPanel';
import {
  HistoryComparisonPanel,
  type HistoryComparison,
  type HistoryEntry,
} from '@/components/HistoryComparisonPanel';

interface AuditResultsResponse {
  audit: {
    id: string;
    targetUrl: string;
    status: string;
    currentStage: string;
    rubricVersion: string;
    createdAt: string;
    completedAt: string | null;
    errorMessage: string | null;
    configJson?: {
      maxPages?: number;
      deviceProfile?: string;
      scopePolicy?: string;
    };
  };
  crawlSession: {
    coverageJson: CrawlCoverageSummary | null;
  } | null;
  overallScore: {
    rubricVersion: string;
    seoHealthScore: number | null;
    measurementCoverage: number;
    status: string;
    suppressedReason: string | null;
    aeoReadinessScore: number;
    aeoBreakdownJson: {
      score: number;
      confidence: string;
      disclaimer: string;
      subscores: Array<{
        key: string;
        label: string;
        score: number;
        maxScore: number;
        confidence: string;
        isHeuristic: boolean;
        details: string[];
      }>;
      llmsTxt?: {
        url: string;
        exists: boolean;
        statusCode: number | null;
        note: string;
      };
      crawlerAccessSummary?: {
        searchIndexingAllowed: string[];
        searchIndexingBlocked: string[];
        trainingAllowed: string[];
        trainingBlocked: string[];
        userTriggeredAllowed: string[];
        userTriggeredBlocked: string[];
      };
    };
    scoringInputsJson: {
      projection?: ScoreProjectionResult;
    };
    aiVisibilityJson: {
      measured: boolean;
      message: string;
      sampleSize: number;
      observedCitationsCount: number;
      brandMentionsCount: number;
    };
    speedMetricsJson?: {
      available: boolean;
      unavailableReason?: string;
      thresholdsVersion: string;
      samples: Array<{
        url: string;
        strategy: string;
        lab: {
          lighthouseScore: number | null;
          lcpMs: number | null;
          cls: number | null;
          fcpMs: number | null;
          ttfbMs: number | null;
          tbtMs: number | null;
        } | null;
        field: {
          available: boolean;
          level: string;
          lcpP75Ms: number | null;
          inpP75Ms: number | null;
          clsP75: number | null;
          note: string;
        };
        bottlenecks: Array<{ id: string; title: string; description: string }>;
      }>;
    };
    offPageSummaryJson?: {
      available: boolean;
      unavailableMessage?: string;
      profile?: {
        providerDisplayName: string;
        totalBacklinks: number | null;
        referringDomains: number | null;
        followBacklinks: number | null;
        nofollowBacklinks: number | null;
        authorityMetricName?: string | null;
        authorityMetricValue?: number | null;
        disclaimer?: string;
      };
      competitors?: Array<{
        domain: string;
        totalBacklinks: number | null;
        referringDomains: number | null;
        authorityMetricValue?: number | null;
      }>;
    };
  } | null;
  pillarScores: PillarRow[];
  recommendations: RecommendationRow[];
  pdfAvailable: boolean;
}

type EngineTab = 'overview' | 'technical' | 'onpage' | 'speed' | 'aeo' | 'offpage';

export default function AuditDashboardPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { palette } = useTheme();
  const detailsSectionRef = useRef<HTMLDivElement | null>(null);

  const [results, setResults] = useState<AuditResultsResponse | null>(null);
  const [findings, setFindings] = useState<FindingWithEvidence[]>([]);
  const [findingsTotalCount, setFindingsTotalCount] = useState<number>(0);
  const [findingsSeveritySummary, setFindingsSeveritySummary] = useState<PersistedSeveritySummary | null>(null);
  const [findingsGroupedSummary, setFindingsGroupedSummary] = useState<GroupedFindingSummary[]>([]);
  const [findingsPage, setFindingsPage] = useState<number>(1);
  const [loadingMoreFindings, setLoadingMoreFindings] = useState<boolean>(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [comparison, setComparison] = useState<HistoryComparison | null>(null);
  const [telemetry, setTelemetry] = useState<AuditTelemetryResponse | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [selectedNodeUrl, setSelectedNodeUrl] = useState<string | null>(null);
  const [recentArrivalId, setRecentArrivalId] = useState<string | null>(null);
  const [events, setEvents] = useState<AuditProgressEvent[]>([]);
  const [activeTab, setActiveTab] = useState<EngineTab>('overview');
  const [error, setError] = useState<string | null>(null);
  const [rerunning, setRerunning] = useState(false);
  const [pdfDownloading, setPdfDownloading] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const res = await apiFetch<AuditResultsResponse>(`/api/audits/${id}/results`);
      setResults(res);

      if (res.audit.status === 'completed') {
        const fRes = await apiFetch<{
          totalCount: number;
          severitySummary?: PersistedSeveritySummary;
          groupedSummary?: GroupedFindingSummary[];
          findings: FindingWithEvidence[];
        }>(`/api/audits/${id}/findings?limit=250&page=1`);
        setFindings(fRes.findings);
        setFindingsTotalCount(fRes.totalCount ?? fRes.findings.length);
        setFindingsSeveritySummary(fRes.severitySummary ?? null);
        setFindingsGroupedSummary(fRes.groupedSummary ?? []);
        setFindingsPage(1);

        const hRes = await apiFetch<{ history: HistoryEntry[]; comparison: HistoryComparison | null }>(
          `/api/audits/${id}/history`,
        );
        setHistory(hRes.history);
        setComparison(hRes.comparison);
      }

      const telRes = await apiFetch<AuditTelemetryResponse>(`/api/audits/${id}/telemetry`).catch(() => null);
      if (telRes && (telRes.routes.length > 0 || telRes.nodes.length > 0)) {
        setTelemetry(telRes);
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const status = results?.audit.status;
    if (!status || ['completed', 'failed', 'cancelled'].includes(status)) return;
    const timer = setInterval(() => loadData(), 2500);
    return () => clearInterval(timer);
  }, [results?.audit.status, loadData]);

  useEffect(() => {
    if (!id) return;
    const es = new EventSource(`${API_BASE_URL}/api/audits/${id}/progress`, { withCredentials: true });

    es.addEventListener('progress', (e) => {
      try {
        const parsed = JSON.parse((e as MessageEvent).data) as AuditProgressEvent;
        setEvents((prev) => (prev.some((p) => p.id === parsed.id) ? prev : [...prev, parsed]));
        setTelemetry((prev) => {
          const base =
            prev ??
            createEmptyTopology(
              parsed.auditId,
              parsed.telemetry?.sourceUrl ?? 'https://localhost',
              parsed.stage,
            );
          const merged = mergeTelemetryEvent(base, parsed);
          if (merged.addedRouteId) setRecentArrivalId(merged.addedRouteId);
          return merged.next;
        });
        if (['completed', 'failed', 'cancelled'].includes(parsed.stage)) {
          loadData();
        }
      } catch {
        // ignore parse errors
      }
    });

    es.addEventListener('done', () => {
      loadData();
      es.close();
    });

    return () => es.close();
  }, [id, loadData]);

  const handleLoadMoreFindings = async () => {
    if (loadingMoreFindings) return;
    setLoadingMoreFindings(true);
    try {
      const nextPage = findingsPage + 1;
      const fRes = await apiFetch<{ findings: FindingWithEvidence[] }>(
        `/api/audits/${id}/findings?limit=250&page=${nextPage}`,
      );
      setFindings((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        const extra = fRes.findings.filter((x) => !seen.has(x.id));
        return [...prev, ...extra];
      });
      setFindingsPage(nextPage);
    } finally {
      setLoadingMoreFindings(false);
    }
  };

  const handleRerun = async () => {
    setRerunning(true);
    try {
      const res = await apiFetch<{ audit: { id: string } }>(`/api/audits/${id}/rerun`, { method: 'POST' });
      router.push(`/audits/${res.audit.id}`);
    } catch (err) {
      setError((err as Error).message);
      setRerunning(false);
    }
  };

  const handleCancel = async () => {
    await apiFetch(`/api/audits/${id}/cancel`, { method: 'POST' });
    loadData();
  };

  const activeTopology: AuditTelemetryResponse = useMemo(() => {
    if (telemetry) return telemetry;
    const targetUrl = results?.audit.targetUrl ?? '';
    let origin = targetUrl;
    try {
      if (targetUrl) origin = new URL(targetUrl).origin;
    } catch {
      // raw string fallback
    }
    return createEmptyTopology(results?.audit.id ?? id, origin, results?.audit.status ?? 'initializing');
  }, [telemetry, results?.audit.id, results?.audit.targetUrl, results?.audit.status, id]);

  const handleSelectRoute = useCallback((route: CrawlerTopologyRoute, focusUrl?: string) => {
    setSelectedRouteId(route.id);
    setSelectedNodeUrl(focusUrl ?? route.destinationUrl);
  }, []);

  const highlightedRouteIds = useMemo(() => {
    if (!selectedNodeUrl) return undefined;
    const set = new Set<string>();
    for (const r of activeTopology.routes) {
      if (r.sourceUrl === selectedNodeUrl || r.destinationUrl === selectedNodeUrl) {
        set.add(r.id);
      }
    }
    return set;
  }, [activeTopology.routes, selectedNodeUrl]);

  if (error) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16">
        <div className="seonexa-card rounded-2xl p-6 text-center space-y-2" style={{ borderColor: palette.red }}>
          <ShieldAlert className="mx-auto h-8 w-8" style={{ color: palette.red }} />
          <h1 className="font-display text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
            Unable to Load Audit
          </h1>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>{error}</p>
        </div>
      </div>
    );
  }

  if (!results) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <div className="seonexa-card rounded-2xl p-8 text-center text-sm" style={{ color: palette.cyan }}>
          Connecting to SEONEXA Audit Session...
        </div>
      </div>
    );
  }

  const { audit, overallScore, pillarScores, recommendations, crawlSession, pdfAvailable } = results;
  const isRunning = !['completed', 'failed', 'cancelled'].includes(audit.status);
  const projection = overallScore?.scoringInputsJson?.projection ?? null;
  const latestEvent = events[events.length - 1];

  return (
    <div className="mx-auto max-w-7xl overflow-x-hidden px-4 py-6 sm:px-6 space-y-6">
      {/* Top Breadcrumb & Action Bar (Panel 3 Header) */}
      <div className="seonexa-card rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Link href="/dashboard" className="inline-flex items-center gap-1.5 font-medium hover:opacity-80" style={{ color: 'var(--text-secondary)' }}>
            <Home className="h-3.5 w-3.5" style={{ color: palette.cyan }} aria-hidden="true" />
            Dashboard
          </Link>
          <span style={{ color: 'var(--border-strong)' }}>/</span>
          <span className="font-mono truncate max-w-[260px]" style={{ color: 'var(--text-primary)' }}>
            {audit.targetUrl}
          </span>
          <span
            className="rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase border"
            style={{
              borderColor:
                audit.status === 'completed'
                  ? palette.green
                  : audit.status === 'failed' || audit.status === 'cancelled'
                    ? palette.red
                    : palette.cyan,
              color:
                audit.status === 'completed'
                  ? palette.green
                  : audit.status === 'failed' || audit.status === 'cancelled'
                    ? palette.red
                    : palette.cyan,
            }}
          >
            {audit.status}
          </span>
          <span className="hidden md:inline font-mono text-[10px]" style={{ color: 'var(--text-secondary)' }}>
            · ID {audit.id.slice(0, 8)} · Rubric v{audit.rubricVersion}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isRunning && (
            <button
              type="button"
              onClick={handleCancel}
              className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium"
              style={{ borderColor: palette.red, color: palette.red }}
            >
              <XCircle className="h-3.5 w-3.5" /> Cancel
            </button>
          )}
          <button
            type="button"
            onClick={handleRerun}
            disabled={rerunning || isRunning}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium disabled:opacity-50"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${rerunning ? 'animate-spin' : ''}`} />
            Re-run Audit
          </button>
          {pdfAvailable && (
            <a
              href={`${API_BASE_URL}/api/audits/${audit.id}/report`}
              onClick={() => {
                setPdfDownloading(true);
                setTimeout(() => setPdfDownloading(false), 1800);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-semibold hover:border-[var(--accent-cyan)]"
              style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
            >
              {pdfDownloading ? <CheckCircle2 className="h-3.5 w-3.5" style={{ color: palette.green }} /> : <Download className="h-3.5 w-3.5" style={{ color: palette.cyan }} />}
              {pdfDownloading ? 'Downloading...' : 'Export PDF'}
            </a>
          )}
          {overallScore && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('overview');
                setTimeout(() => document.getElementById('history-comparison')?.scrollIntoView({ behavior: 'smooth' }), 60);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-medium"
              style={{ borderColor: 'rgba(22, 139, 255, 0.4)', backgroundColor: 'rgba(22, 139, 255, 0.12)', color: palette.cyan }}
            >
              <GitCompareArrows className="h-3.5 w-3.5" />
              Compare with Previous
            </button>
          )}
        </div>
      </div>

      {/* PANEL 2: Cinematic 5-Stage Score Reveal */}
      <ScoreReveal
        auditStatus={audit.status}
        currentStage={audit.currentStage}
        seoHealthScore={overallScore?.seoHealthScore ?? null}
        measurementCoverage={overallScore?.measurementCoverage ?? 0}
        scoreStatus={overallScore?.status ?? (isRunning ? 'processing' : 'unavailable')}
        suppressedReason={overallScore?.suppressedReason ?? null}
        rubricVersion={overallScore?.rubricVersion ?? audit.rubricVersion}
        coverage={crawlSession?.coverageJson ?? null}
        liveDiscovered={latestEvent?.metrics?.discovered}
        liveFetched={latestEvent?.metrics?.fetched}
        onViewDetails={() => detailsSectionRef.current?.scrollIntoView({ behavior: 'smooth' })}
      />

      {/* Live SSE Log */}
      {(isRunning || events.length > 0) && (
        <div className="seonexa-card rounded-2xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className={`h-4 w-4 ${isRunning ? 'animate-pulse' : ''}`} style={{ color: palette.cyan }} />
              <h2 className="font-display text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
                {isRunning ? `Live Stream — ${latestEvent?.message ?? 'Processing audit pipeline...'}` : 'Backend Execution Log'}
              </h2>
            </div>
            {latestEvent?.metrics && (
              <span className="font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Discovered: {latestEvent.metrics.discovered ?? 0} · Fetched: {latestEvent.metrics.fetched ?? 0} · Rendered: {latestEvent.metrics.rendered ?? 0}
              </span>
            )}
          </div>
          <div className="max-h-28 overflow-y-auto space-y-1 pr-1 text-xs">
            {[...events].reverse().map((ev) => (
              <div key={ev.id} className="seonexa-subcard flex items-start justify-between gap-3 rounded-lg px-3 py-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] uppercase" style={{ color: palette.cyan }}>{ev.stage}</span>
                  <span style={{ color: 'var(--text-primary)' }}>{ev.message}</span>
                </div>
                <span className="text-[11px] shrink-0" style={{ color: 'var(--text-secondary)' }}>
                  {new Date(ev.timestamp).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {audit.status === 'failed' && (
        <div className="seonexa-card rounded-2xl p-5 text-sm" style={{ borderColor: palette.red, color: palette.red }}>
          Audit failed: {audit.errorMessage || 'Worker encountered an unexpected error.'}
        </div>
      )}

      {/* PANEL 3: Analytics Dashboard + 5 Engine Cards + Donut + Trend */}
      {overallScore && (
        <>
          <DashboardHeroSection
            domainUrl={audit.targetUrl}
            auditStatus={audit.status}
            completedAt={audit.completedAt}
            createdAt={audit.createdAt}
            deviceProfile={audit.configJson?.deviceProfile}
            seoHealthScore={overallScore.seoHealthScore}
            aeoReadinessScore={overallScore.aeoReadinessScore}
            measurementCoverage={overallScore.measurementCoverage}
            scoreStatus={overallScore.status}
            pillars={pillarScores}
            findings={findings}
            severitySummary={findingsSeveritySummary}
            history={history}
            scoreDelta={comparison?.scoreDelta}
            aeoDelta={comparison?.aeoDelta}
          />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-4 seonexa-card rounded-2xl p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium" style={{ color: palette.cyan }}>
                  <Bot className="h-4 w-4" aria-hidden="true" />
                  AI Citation Visibility
                </div>
                <p className="mt-2 text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                  {overallScore.aiVisibilityJson.message}
                </p>
                {overallScore.aiVisibilityJson.measured && (
                  <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Citations: {overallScore.aiVisibilityJson.observedCitationsCount} · Mentions: {overallScore.aiVisibilityJson.brandMentionsCount} · Sample: {overallScore.aiVisibilityJson.sampleSize}
                  </p>
                )}
              </div>
              <div className="mt-4 border-t pt-3 text-[11px]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
                <div>
                  <strong style={{ color: 'var(--text-primary)' }}>Measurement Coverage: </strong>
                  {overallScore.measurementCoverage}% ({overallScore.status})
                </div>
                {overallScore.suppressedReason && (
                  <div className="mt-1" style={{ color: palette.orange }}>{overallScore.suppressedReason}</div>
                )}
              </div>
            </div>
            <div className="lg:col-span-8">
              <CrawlCoveragePanel coverage={crawlSession?.coverageJson ?? null} />
            </div>
          </div>
        </>
      )}

      {/* PANEL 4: Synchronized Three.js Earth Radar + SEONEXA ROOT Spider + Route Telemetry */}
      <TelemetryCommandCenter
        telemetry={activeTopology}
        isRunning={isRunning}
        selectedRouteId={selectedRouteId}
        selectedNodeUrl={selectedNodeUrl}
        recentArrivalId={recentArrivalId}
        highlightedRouteIds={highlightedRouteIds}
        onSelectRoute={handleSelectRoute}
        onSelectNodeUrl={(url) => setSelectedNodeUrl(url)}
      />

      {/* PANEL 5: Critical Issue Spotlight + Visual SEO Audit Report */}
      {overallScore && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <CriticalIssueSpotlight
            findings={findings}
            onInspectEvidence={() => {
              setActiveTab('technical');
              detailsSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
            }}
          />
          <AuditReportPreview
            targetUrl={audit.targetUrl}
            createdAt={audit.createdAt}
            rubricVersion={overallScore.rubricVersion}
            measurementCoverage={overallScore.measurementCoverage}
            scoreStatus={overallScore.status}
            suppressedReason={overallScore.suppressedReason}
            seoHealthScore={overallScore.seoHealthScore}
            aeoReadinessScore={overallScore.aeoReadinessScore}
            pillars={pillarScores}
            pdfAvailable={pdfAvailable}
            pdfHref={`${API_BASE_URL}/api/audits/${audit.id}/report`}
            onPreviewClick={() => {
              setActiveTab('overview');
              detailsSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
            }}
          />
        </div>
      )}

      {/* FIVE INTELLIGENCE ENGINE DEEP INTERFACES */}
      {overallScore && (
        <div ref={detailsSectionRef} className="space-y-6">
          <div className="flex flex-wrap gap-2 border-b pb-2.5" style={{ borderColor: 'var(--border-subtle)' }} role="tablist" aria-label="Intelligence Engines">
            {[
              { key: 'overview', label: 'Overview & Projections', icon: Activity },
              {
                key: 'technical',
                label: `Technical SEO (${pillarScores.find((p) => p.pillar === 'technical')?.findingCount ?? findings.filter((f) => f.category === 'technical').length})`,
                icon: Wrench,
              },
              {
                key: 'onpage',
                label: `On-Page SEO (${pillarScores.find((p) => p.pillar === 'onpage')?.findingCount ?? findings.filter((f) => f.category === 'onpage').length})`,
                icon: Globe,
              },
              { key: 'speed', label: 'Website Performance', icon: Gauge },
              { key: 'aeo', label: 'AEO & AI Search Readiness', icon: Bot },
              { key: 'offpage', label: 'Off-Page SEO', icon: Link2 },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.key as EngineTab)}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                    active ? 'seonexa-cta-gradient' : 'border hover:border-[var(--accent-cyan)]'
                  }`}
                  style={active ? undefined : { borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {activeTab === 'overview' && (
            <div className="space-y-6">
              <RecommendationsPanel auditId={audit.id} recommendations={recommendations} onUpdated={loadData} />
              <ProjectionPanel auditId={audit.id} initialProjection={projection} recommendations={recommendations} />
              <div id="history-comparison">
                <HistoryComparisonPanel history={history} comparison={comparison} />
              </div>
              <EvidenceViewer
                findings={findings}
                defaultCategory="all"
                persistedTotalCount={findingsTotalCount}
                groupedSummary={findingsGroupedSummary}
                hasMore={findings.length < findingsTotalCount}
                loadingMore={loadingMoreFindings}
                onLoadMore={handleLoadMoreFindings}
              />
            </div>
          )}

          {activeTab === 'technical' && (
            <EvidenceViewer
              key="ev-technical"
              findings={findings}
              defaultCategory="technical"
              persistedTotalCount={findingsTotalCount}
              groupedSummary={findingsGroupedSummary}
              hasMore={findings.length < findingsTotalCount}
              loadingMore={loadingMoreFindings}
              onLoadMore={handleLoadMoreFindings}
            />
          )}

          {activeTab === 'onpage' && (
            <EvidenceViewer
              key="ev-onpage"
              findings={findings}
              defaultCategory="onpage"
              persistedTotalCount={findingsTotalCount}
              groupedSummary={findingsGroupedSummary}
              hasMore={findings.length < findingsTotalCount}
              loadingMore={loadingMoreFindings}
              onLoadMore={handleLoadMoreFindings}
            />
          )}

          {activeTab === 'speed' && (
            <div className="seonexa-card rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Website Speed &amp; Core Web Vitals
                  </h3>
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Lab Lighthouse metrics and CrUX real-user 75th percentile field measurements are strictly separated.
                  </p>
                </div>
                {overallScore.speedMetricsJson?.thresholdsVersion && (
                  <span className="rounded border px-2 py-0.5 text-[11px] font-mono" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
                    Thresholds: {overallScore.speedMetricsJson.thresholdsVersion}
                  </span>
                )}
              </div>

              {!overallScore.speedMetricsJson?.available ? (
                <div className="rounded-xl border p-4 text-xs" style={{ borderColor: palette.orange, color: palette.orange }}>
                  {overallScore.speedMetricsJson?.unavailableReason ||
                    'Performance data unavailable. Configure PAGESPEED_API_KEY in Integrations or server environment.'}
                </div>
              ) : (
                <div className="space-y-4">
                  {overallScore.speedMetricsJson.samples.some((s) => s.lab) && (
                    <div className="seonexa-subcard rounded-xl p-4 h-52">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={overallScore.speedMetricsJson.samples.filter((s) => s.lab).slice(0, 6).map((s) => ({ label: s.strategy.toUpperCase(), score: s.lab?.lighthouseScore ?? 0 }))}>
                          <CartesianGrid strokeDasharray="3 3" stroke={palette.border} strokeOpacity={0.45} />
                          <XAxis dataKey="label" stroke={palette.textSecondary} tick={{ fill: palette.textSecondary, fontSize: 11 }} />
                          <YAxis domain={[0, 100]} stroke={palette.textSecondary} tick={{ fill: palette.textSecondary, fontSize: 11 }} />
                          <Tooltip contentStyle={{ backgroundColor: palette.surface, borderColor: palette.border, color: palette.textPrimary, borderRadius: '10px' }} />
                          <Bar dataKey="score" name="Lighthouse Lab Score" fill={palette.cyan} radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}

                  <div className="space-y-3">
                    {overallScore.speedMetricsJson.samples.map((s, idx) => (
                      <div key={`${s.url}-${s.strategy}-${idx}`} className="seonexa-subcard rounded-xl p-4 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono break-all" style={{ color: palette.cyan }}>{s.url}</span>
                          <span className="uppercase rounded px-2 py-0.5 font-mono text-[10px]" style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)' }}>{s.strategy}</span>
                        </div>
                        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                          <div className="rounded-lg border p-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-primary)' }}>
                            <div className="font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>Lighthouse Laboratory</div>
                            {s.lab ? (
                              <div className="space-y-0.5" style={{ color: 'var(--text-secondary)' }}>
                                <div>Score: <span className="font-mono font-semibold" style={{ color: palette.cyan }}>{s.lab.lighthouseScore ?? 'N/A'}/100</span></div>
                                <div>LCP: {s.lab.lcpMs ?? 'N/A'} ms · CLS: {s.lab.cls ?? 'N/A'} · FCP: {s.lab.fcpMs ?? 'N/A'} ms · TBT: {s.lab.tbtMs ?? 'N/A'} ms · TTFB: {s.lab.ttfbMs ?? 'N/A'} ms</div>
                              </div>
                            ) : (
                              <div style={{ color: 'var(--text-secondary)' }}>Lab run unavailable</div>
                            )}
                          </div>
                          <div className="rounded-lg border p-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-primary)' }}>
                            <div className="font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>CrUX Real-User Field (p75)</div>
                            {s.field.available ? (
                              <div className="space-y-0.5" style={{ color: 'var(--text-secondary)' }}>
                                <div>Scope: {s.field.level}-level</div>
                                <div>LCP: {s.field.lcpP75Ms ?? 'N/A'} ms · INP: {s.field.inpP75Ms ?? 'N/A'} ms · CLS: {s.field.clsP75 ?? 'N/A'}</div>
                              </div>
                            ) : (
                              <div style={{ color: 'var(--text-secondary)' }}>{s.field.note}</div>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'aeo' && (
            <div className="space-y-4">
              <div className="seonexa-card rounded-2xl p-5 space-y-4" style={{ borderColor: 'rgba(134, 87, 255, 0.36)' }}>
                <div>
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4" style={{ color: palette.violet }} />
                    <h3 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                      AEO &amp; AI Search Readiness Breakdown ({overallScore.aeoReadinessScore}/100)
                    </h3>
                  </div>
                  <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                    {overallScore.aeoBreakdownJson.disclaimer}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {overallScore.aeoBreakdownJson.subscores.map((sub) => {
                    const pct = sub.maxScore > 0 ? Math.round((sub.score / sub.maxScore) * 100) : 0;
                    return (
                      <div key={sub.key} className="seonexa-subcard rounded-xl p-4 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{sub.label}</span>
                          <span className="font-mono text-sm font-bold" style={{ color: palette.violet }}>{sub.score}/{sub.maxScore}</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--gauge-track)' }}>
                          <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: palette.violet }} />
                        </div>
                        <div className="text-[11px] font-mono" style={{ color: 'var(--text-secondary)' }}>
                          Confidence: {sub.confidence} {sub.isHeuristic ? '· Heuristic Signal' : '· Measured'}
                        </div>
                        <ul className="space-y-1 text-xs list-disc pl-4" style={{ color: 'var(--text-secondary)' }}>
                          {sub.details.map((d, idx) => <li key={idx}>{d}</li>)}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              </div>

              {overallScore.aeoBreakdownJson.crawlerAccessSummary && (
                <div className="seonexa-card rounded-2xl p-5 space-y-3 text-xs">
                  <h4 className="font-display text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    AI Crawler &amp; Search Bot Policy Matrix
                  </h4>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    {[
                      {
                        title: 'Search Indexing Bots',
                        allowed: overallScore.aeoBreakdownJson.crawlerAccessSummary.searchIndexingAllowed,
                        blocked: overallScore.aeoBreakdownJson.crawlerAccessSummary.searchIndexingBlocked,
                      },
                      {
                        title: 'AI Model Training Tokens',
                        allowed: overallScore.aeoBreakdownJson.crawlerAccessSummary.trainingAllowed,
                        blocked: overallScore.aeoBreakdownJson.crawlerAccessSummary.trainingBlocked,
                      },
                      {
                        title: 'User-Triggered Assistants',
                        allowed: overallScore.aeoBreakdownJson.crawlerAccessSummary.userTriggeredAllowed,
                        blocked: overallScore.aeoBreakdownJson.crawlerAccessSummary.userTriggeredBlocked,
                      },
                    ].map((group) => (
                      <div key={group.title} className="seonexa-subcard rounded-xl p-3.5 space-y-2">
                        <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>{group.title}</div>
                        <div className="flex flex-wrap gap-1.5">
                          {group.allowed.map((bot) => (
                            <span key={bot} className="rounded-md border px-2 py-0.5 font-mono text-[10px]" style={{ borderColor: palette.green, color: palette.green }}>✓ {bot}</span>
                          ))}
                          {group.blocked.map((bot) => (
                            <span key={bot} className="rounded-md border px-2 py-0.5 font-mono text-[10px]" style={{ borderColor: palette.red, color: palette.red }}>✕ {bot}</span>
                          ))}
                          {group.allowed.length === 0 && group.blocked.length === 0 && (
                            <span style={{ color: 'var(--text-secondary)' }}>No explicit rules matched</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {overallScore.aeoBreakdownJson.llmsTxt && (
                <div className="seonexa-card rounded-2xl p-5 text-xs space-y-1.5">
                  <div className="font-display text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>/llms.txt Inspection</div>
                  <div style={{ color: 'var(--text-secondary)' }}>
                    URL: <span className="font-mono" style={{ color: palette.cyan }}>{overallScore.aeoBreakdownJson.llmsTxt.url}</span> · Exists:{' '}
                    {overallScore.aeoBreakdownJson.llmsTxt.exists ? 'Yes' : 'No'} (HTTP {overallScore.aeoBreakdownJson.llmsTxt.statusCode ?? 'N/A'})
                  </div>
                  <div style={{ color: 'var(--text-secondary)' }}>{overallScore.aeoBreakdownJson.llmsTxt.note}</div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'offpage' && (
            <div className="seonexa-card rounded-2xl p-5 space-y-4">
              <div>
                <h3 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Off-Page Backlink Intelligence
                </h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  Third-party backlink metrics from configured providers (Moz, Ahrefs, or Semrush). Proprietary authority metrics are never presented as official Google scores.
                </p>
              </div>

              {!overallScore.offPageSummaryJson?.available || !overallScore.offPageSummaryJson.profile ? (
                <div className="seonexa-subcard rounded-xl p-5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div style={{ color: palette.orange }}>
                    {overallScore.offPageSummaryJson?.unavailableMessage ??
                      'Backlink analysis unavailable — connect a supported provider in Integrations.'}
                  </div>
                  <Link href="/integrations" className="seonexa-cta-gradient rounded-lg px-3.5 py-2 font-semibold">
                    Configure Provider
                  </Link>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="seonexa-subcard rounded-xl p-3">
                      <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Provider</div>
                      <div className="mt-1 font-display text-base font-bold" style={{ color: palette.cyan }}>
                        {overallScore.offPageSummaryJson.profile.providerDisplayName}
                      </div>
                    </div>
                    <div className="seonexa-subcard rounded-xl p-3">
                      <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Referring Domains</div>
                      <div className="mt-1 font-display text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
                        {overallScore.offPageSummaryJson.profile.referringDomains ?? 'N/A'}
                      </div>
                    </div>
                    <div className="seonexa-subcard rounded-xl p-3">
                      <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Total Backlinks</div>
                      <div className="mt-1 font-display text-xl font-bold" style={{ color: palette.green }}>
                        {overallScore.offPageSummaryJson.profile.totalBacklinks ?? 'N/A'}
                      </div>
                    </div>
                    <div className="seonexa-subcard rounded-xl p-3">
                      <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        {overallScore.offPageSummaryJson.profile.authorityMetricName || 'Authority Estimate'}
                      </div>
                      <div className="mt-1 font-display text-xl font-bold" style={{ color: palette.violet }}>
                        {overallScore.offPageSummaryJson.profile.authorityMetricValue ?? 'N/A'}
                      </div>
                    </div>
                  </div>

                  {overallScore.offPageSummaryJson.competitors && overallScore.offPageSummaryJson.competitors.length > 0 && (
                    <div className="seonexa-subcard rounded-xl p-4 space-y-2 text-xs">
                      <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>Competitor Comparison</div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {overallScore.offPageSummaryJson.competitors.map((comp) => (
                          <div key={comp.domain} className="rounded-lg border p-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
                            <div className="font-mono font-semibold" style={{ color: palette.cyan }}>{comp.domain}</div>
                            <div style={{ color: 'var(--text-secondary)' }}>Ref Domains: {comp.referringDomains ?? '—'} · Backlinks: {comp.totalBacklinks ?? '—'}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
