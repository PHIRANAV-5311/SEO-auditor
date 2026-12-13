'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  Activity,
  Bot,
  Download,
  FileText,
  Gauge,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type {
  AuditProgressEvent,
  AuditTelemetryResponse,
  CrawlCoverageSummary,
  CrawlerTopologyRoute,
  ScoreProjectionResult,
} from '@seo-auditor/shared';
import { API_BASE_URL, apiFetch } from '@/lib/api';
import { createEmptyTopology, mergeTelemetryEvent } from '@/lib/telemetry';
import { ScoreGauge } from '@/components/ScoreGauge';
import { ScoreReveal } from '@/components/ScoreReveal';
import { PillarCards, type PillarRow } from '@/components/PillarCards';
import { CrawlCoveragePanel } from '@/components/CrawlCoveragePanel';
import { EarthRadar } from '@/components/EarthRadar';
import { CrawlerNetwork } from '@/components/CrawlerNetwork';
import { RouteTelemetry } from '@/components/RouteTelemetry';
import { RecommendationsPanel, type RecommendationRow } from '@/components/RecommendationsPanel';
import { EvidenceViewer, type FindingWithEvidence } from '@/components/EvidenceViewer';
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
  } | null;
  pillarScores: PillarRow[];
  recommendations: RecommendationRow[];
  pdfAvailable: boolean;
}

export default function AuditDashboardPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const detailsSectionRef = useRef<HTMLDivElement | null>(null);
  const [results, setResults] = useState<AuditResultsResponse | null>(null);
  const [findings, setFindings] = useState<FindingWithEvidence[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [comparison, setComparison] = useState<HistoryComparison | null>(null);
  const [telemetry, setTelemetry] = useState<AuditTelemetryResponse | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [selectedNodeUrl, setSelectedNodeUrl] = useState<string | null>(null);
  const [recentArrivalId, setRecentArrivalId] = useState<string | null>(null);
  const [events, setEvents] = useState<AuditProgressEvent[]>([]);
  const [activeTab, setActiveTab] = useState<'overview' | 'evidence' | 'aeo' | 'speed'>('overview');
  const [error, setError] = useState<string | null>(null);
  const [rerunning, setRerunning] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const res = await apiFetch<AuditResultsResponse>(`/api/audits/${id}/results`);
      setResults(res);

      if (res.audit.status === 'completed') {
        const fRes = await apiFetch<{ findings: FindingWithEvidence[] }>(`/api/audits/${id}/findings?limit=200`);
        setFindings(fRes.findings);
        const hRes = await apiFetch<{ history: HistoryEntry[]; comparison: HistoryComparison | null }>(`/api/audits/${id}/history`);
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

  // Resilient periodic sync while audit is actively running
  useEffect(() => {
    const status = results?.audit.status;
    if (!status || ['completed', 'failed', 'cancelled'].includes(status)) return;
    const timer = setInterval(() => {
      loadData();
    }, 2500);
    return () => clearInterval(timer);
  }, [results?.audit.status, loadData]);

  // Real-time SSE connection with automatic replay and state sync
  useEffect(() => {
    if (!id) return;
    const es = new EventSource(`${API_BASE_URL}/api/audits/${id}/progress`, { withCredentials: true });

    es.addEventListener('progress', (e) => {
      try {
        const parsed = JSON.parse((e as MessageEvent).data) as AuditProgressEvent;
        setEvents((prev) => {
          if (prev.some((p) => p.id === parsed.id)) return prev;
          return [...prev, parsed];
        });
        setTelemetry((prev) => {
          const base =
            prev ??
            createEmptyTopology(
              parsed.auditId,
              parsed.telemetry?.sourceUrl ?? 'https://localhost',
              parsed.stage,
            );
          const merged = mergeTelemetryEvent(base, parsed);
          if (merged.addedRouteId) {
            setRecentArrivalId(merged.addedRouteId);
          }
          return merged.next;
        });
        if (['completed', 'failed', 'cancelled'].includes(parsed.stage)) {
          loadData();
        }
      } catch {
        // ignore parse error
      }
    });

    es.addEventListener('done', () => {
      loadData();
      es.close();
    });

    return () => es.close();
  }, [id, loadData]);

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
      // keep raw string fallback
    }
    return createEmptyTopology(
      results?.audit.id ?? id,
      origin,
      results?.audit.status ?? 'initializing',
    );
  }, [telemetry, results?.audit.id, results?.audit.targetUrl, results?.audit.status, id]);

  const issueCounts = useMemo(() => {
    let critical = 0;
    let high = 0;
    let medium = 0;
    for (const f of findings) {
      if (f.severity === 'Critical') critical++;
      else if (f.severity === 'High') high++;
      else if (f.severity === 'Medium') medium++;
    }
    return {
      critical,
      high,
      medium,
      passedChecks: results?.crawlSession?.coverageJson?.detailed?.htmlAnalysis.analyzedHtmlPages ?? 0,
    };
  }, [findings, results?.crawlSession]);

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
        <div className="glass-card rounded-2xl p-6 border-[#FF00E5]/40 text-center">
          <ShieldAlert className="mx-auto h-8 w-8 text-[#FF00E5]" />
          <h1 className="mt-3 font-display text-lg font-semibold text-white">Unable to Load Audit</h1>
          <p className="mt-1 text-sm text-slate-300">{error}</p>
        </div>
      </div>
    );
  }

  if (!results) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 text-sm text-slate-400">
        Connecting to audit session...
      </div>
    );
  }

  const { audit, overallScore, pillarScores, recommendations, crawlSession, pdfAvailable } = results;
  const isRunning = !['completed', 'failed', 'cancelled'].includes(audit.status);
  const projection = overallScore?.scoringInputsJson?.projection ?? null;
  const latestEvent = events[events.length - 1];

  return (
    <div className="mx-auto max-w-7xl overflow-x-hidden px-4 py-8 sm:px-6 space-y-6">
      {/* Header */}
      <div className="glass-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-display text-xl font-bold text-white break-all">{audit.targetUrl}</h1>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium uppercase tracking-wider border ${
                audit.status === 'completed'
                  ? 'border-[#39FF14]/40 bg-[#39FF14]/15 text-[#39FF14]'
                  : audit.status === 'failed' || audit.status === 'cancelled'
                    ? 'border-[#FF00E5]/40 bg-[#FF00E5]/15 text-[#FF00E5]'
                    : 'border-[#00F0FF]/40 bg-[#00F0FF]/15 text-[#00F0FF]'
              }`}
            >
              {audit.status}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Audit ID: <span className="font-mono">{audit.id}</span> · Started {new Date(audit.createdAt).toLocaleString()} · Rubric v{audit.rubricVersion}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isRunning && (
            <button
              onClick={handleCancel}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#FF00E5]/40 bg-[#FF00E5]/10 px-3.5 py-2 text-xs font-medium text-[#FF00E5] hover:bg-[#FF00E5]/20 transition"
            >
              <XCircle className="h-4 w-4" />
              Cancel
            </button>
          )}
          <button
            onClick={handleRerun}
            disabled={rerunning || isRunning}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/10 disabled:opacity-50 transition"
          >
            <RefreshCw className={`h-4 w-4 ${rerunning ? 'animate-spin' : ''}`} />
            Re-run Audit
          </button>
          {pdfAvailable && (
            <a
              href={`${API_BASE_URL}/api/audits/${audit.id}/report`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#00F0FF] px-4 py-2 text-xs font-semibold text-[#0A0A0A] hover:bg-[#00F0FF]/90 transition"
            >
              <Download className="h-4 w-4" />
              Export PDF
            </a>
          )}
        </div>
      </div>

      {/* Live Progress / Activity Feed */}
      {(isRunning || events.length > 0) && (
        <div className="glass-card rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <Activity className={`h-4 w-4 text-[#00F0FF] ${isRunning ? 'animate-pulse' : ''}`} />
              <h2 className="font-display text-sm font-semibold text-white">
                {isRunning ? `Live Progress — ${latestEvent?.message ?? 'Processing backend job...'}` : 'Backend Audit Execution Log'}
              </h2>
            </div>
            {latestEvent?.metrics && (
              <span className="text-xs font-mono text-slate-300">
                Discovered: {latestEvent.metrics.discovered ?? 0} · Fetched: {latestEvent.metrics.fetched ?? 0} · Rendered: {latestEvent.metrics.rendered ?? 0}
              </span>
            )}
          </div>
          <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1 text-xs">
            {[...events].reverse().map((ev) => (
              <div key={ev.id} className="flex items-start justify-between gap-3 rounded-lg bg-white/[0.02] px-3 py-1.5">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] uppercase text-[#00F0FF]">{ev.stage}</span>
                  <span className="text-slate-200">{ev.message}</span>
                </div>
                <span className="text-[11px] text-slate-500 shrink-0">
                  {new Date(ev.timestamp).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {audit.status === 'failed' && (
        <div className="glass-card rounded-2xl p-5 border-[#FF00E5]/40 text-sm text-[#FF00E5]">
          Audit failed: {audit.errorMessage || 'Worker encountered an unexpected error.'}
        </div>
      )}

      {/* Results View once completed */}
      {overallScore && (
        <>
          {/* Cinematic SEONEXA Intelligence Core Score Reveal */}
          <ScoreReveal
            auditStatus={audit.status}
            seoHealthScore={overallScore.seoHealthScore}
            measurementCoverage={overallScore.measurementCoverage}
            scoreStatus={overallScore.status}
            suppressedReason={overallScore.suppressedReason}
            rubricVersion={overallScore.rubricVersion}
            aeoScore={overallScore.aeoReadinessScore}
            pillars={pillarScores}
            coverage={crawlSession?.coverageJson ?? null}
            issueCounts={issueCounts}
            onViewDetails={() => {
              detailsSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
            }}
          />

          {/* Secondary Score Gauges + AI Visibility */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="glass-card rounded-2xl p-6 flex flex-wrap items-center justify-around gap-4 lg:col-span-2">
              <ScoreGauge
                score={projection?.projectedScore ?? null}
                label="Projected Score"
                subtitle={
                  projection
                    ? `+${projection.expectedImprovement} pts modeled improvement`
                    : 'Run scenario projection'
                }
                accentColor="#32E5A0"
              />
              <ScoreGauge
                score={overallScore.aeoReadinessScore}
                label="AEO Readiness"
                subtitle="Independent AI Search Rubric"
                accentColor="#A77AFF"
              />
            </div>

            <div className="glass-card rounded-2xl p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-[#00E6FF]">
                  <Bot className="h-4 w-4" aria-hidden="true" />
                  AI Citation Visibility
                </div>
                <p className="mt-2 text-sm font-medium text-white">
                  {overallScore.aiVisibilityJson.message}
                </p>
                {overallScore.aiVisibilityJson.measured && (
                  <p className="mt-1 text-xs text-slate-300">
                    Citations: {overallScore.aiVisibilityJson.observedCitationsCount} · Mentions: {overallScore.aiVisibilityJson.brandMentionsCount} · Sample: {overallScore.aiVisibilityJson.sampleSize}
                  </p>
                )}
              </div>

              <div className="mt-4 border-t border-white/10 pt-3 text-[11px] text-slate-400">
                <div>
                  <strong className="text-slate-300">Measurement Coverage: </strong>
                  {overallScore.measurementCoverage}% ({overallScore.status})
                </div>
                {overallScore.suppressedReason && (
                  <div className="mt-1 text-amber-300">{overallScore.suppressedReason}</div>
                )}
                <div className="mt-1">
                  SEO Health Score is an internal v{overallScore.rubricVersion} rubric, not an official Google metric.
                </div>
              </div>
            </div>
          </div>

          {/* 5 Pillar Cards */}
          <PillarCards
            pillars={pillarScores}
            aeoScore={overallScore.aeoReadinessScore}
            aeoConfidence={overallScore.aeoBreakdownJson.confidence}
          />

          {/* Crawl Coverage */}
          <CrawlCoveragePanel coverage={crawlSession?.coverageJson ?? null} />
        </>
      )}

      {/* Visual Intelligence Command Center: Earth Radar, Crawler Network, and Route Telemetry */}
      <div className="space-y-6">
        <EarthRadar
          telemetry={activeTopology}
          isRunning={isRunning}
          selectedRouteId={selectedRouteId}
          onSelectRoute={handleSelectRoute}
          highlightedRouteIds={highlightedRouteIds}
        />

        <CrawlerNetwork
          telemetry={activeTopology}
          selectedNodeUrl={selectedNodeUrl}
          onSelectNodeUrl={(url) => setSelectedNodeUrl(url)}
          onSelectRoute={handleSelectRoute}
          isRunning={isRunning}
        />

        <RouteTelemetry
          telemetry={activeTopology}
          selectedRouteId={selectedRouteId}
          onSelectRoute={handleSelectRoute}
          recentArrivalId={recentArrivalId}
        />
      </div>

      {overallScore && (
        <div ref={detailsSectionRef} className="space-y-6">
          {/* Section Navigation Tabs */}
          <div className="flex flex-wrap gap-2 border-b border-white/10 pb-2">
            {[
              { key: 'overview', label: 'Overview & Recommendations', icon: Activity },
              { key: 'evidence', label: `Evidence Viewer (${findings.length})`, icon: FileText },
              { key: 'aeo', label: 'AEO & Crawler Access', icon: Bot },
              { key: 'speed', label: 'Speed & Core Web Vitals', icon: Gauge },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key as typeof activeTab)}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                    active
                      ? 'bg-[#00F0FF] text-[#0A0A0A]'
                      : 'border border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {activeTab === 'overview' && (
            <div className="space-y-6">
              <RecommendationsPanel
                auditId={audit.id}
                recommendations={recommendations}
                onUpdated={loadData}
              />
              <ProjectionPanel
                auditId={audit.id}
                initialProjection={projection}
                recommendations={recommendations}
              />
              <HistoryComparisonPanel history={history} comparison={comparison} />
            </div>
          )}

          {activeTab === 'evidence' && <EvidenceViewer findings={findings} />}

          {activeTab === 'aeo' && (
            <div className="space-y-4">
              <div className="glass-card rounded-2xl p-5">
                <h3 className="font-display text-base font-semibold text-white">
                  AEO Readiness Breakdown ({overallScore.aeoReadinessScore}/100)
                </h3>
                <p className="text-xs text-slate-400 mt-1">{overallScore.aeoBreakdownJson.disclaimer}</p>
                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                  {overallScore.aeoBreakdownJson.subscores.map((sub) => (
                    <div key={sub.key} className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-white">{sub.label}</span>
                        <span className="font-mono text-sm text-[#00F0FF]">
                          {sub.score}/{sub.maxScore}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-400">
                        Confidence: {sub.confidence} {sub.isHeuristic ? '· Heuristic Signal' : '· Measured'}
                      </div>
                      <ul className="mt-2 space-y-1 text-xs text-slate-300 list-disc pl-4">
                        {sub.details.map((d, idx) => (
                          <li key={idx}>{d}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>

              {overallScore.aeoBreakdownJson.llmsTxt && (
                <div className="glass-card rounded-2xl p-5 text-xs space-y-1.5">
                  <div className="font-display text-sm font-semibold text-white">/llms.txt Readiness Check</div>
                  <div className="text-slate-300">
                    URL: <span className="font-mono text-[#00F0FF]">{overallScore.aeoBreakdownJson.llmsTxt.url}</span> · Exists:{' '}
                    {overallScore.aeoBreakdownJson.llmsTxt.exists ? 'Yes' : 'No'} (HTTP{' '}
                    {overallScore.aeoBreakdownJson.llmsTxt.statusCode ?? 'N/A'})
                  </div>
                  <div className="text-slate-400">{overallScore.aeoBreakdownJson.llmsTxt.note}</div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'speed' && (
            <div className="glass-card rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-semibold text-white">
                    Website Speed & Core Web Vitals
                  </h3>
                  <p className="text-xs text-slate-400">
                    Lab Lighthouse metrics and CrUX real-user 75th percentile field measurements are reported strictly separately.
                  </p>
                </div>
                {overallScore.speedMetricsJson?.thresholdsVersion && (
                  <span className="rounded border border-white/10 px-2 py-0.5 text-[11px] text-slate-400">
                    Thresholds: {overallScore.speedMetricsJson.thresholdsVersion}
                  </span>
                )}
              </div>

              {!overallScore.speedMetricsJson?.available ? (
                <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-xs text-amber-200">
                  {overallScore.speedMetricsJson?.unavailableReason ||
                    'Performance data unavailable. Configure PAGESPEED_API_KEY in server or integration settings.'}
                </div>
              ) : (
                <div className="space-y-3">
                  {overallScore.speedMetricsJson.samples.map((s, idx) => (
                    <div key={`${s.url}-${s.strategy}-${idx}`} className="rounded-xl border border-white/10 bg-white/[0.02] p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[#00F0FF]">{s.url}</span>
                        <span className="uppercase rounded bg-white/10 px-2 py-0.5 text-[10px] text-slate-200">
                          {s.strategy}
                        </span>
                      </div>
                      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div className="rounded-lg bg-black/30 p-3">
                          <div className="font-semibold text-slate-200 mb-1">Lighthouse Laboratory</div>
                          {s.lab ? (
                            <div className="text-slate-300 space-y-0.5">
                              <div>Score: {s.lab.lighthouseScore ?? 'N/A'}/100</div>
                              <div>LCP: {s.lab.lcpMs ?? 'N/A'} ms · CLS: {s.lab.cls ?? 'N/A'} · TBT: {s.lab.tbtMs ?? 'N/A'} ms · TTFB: {s.lab.ttfbMs ?? 'N/A'} ms</div>
                            </div>
                          ) : (
                            <div className="text-slate-400">Lab run unavailable</div>
                          )}
                        </div>
                        <div className="rounded-lg bg-black/30 p-3">
                          <div className="font-semibold text-slate-200 mb-1">CrUX Real-User Field (p75)</div>
                          {s.field.available ? (
                            <div className="text-slate-300 space-y-0.5">
                              <div>Scope: {s.field.level}-level</div>
                              <div>LCP: {s.field.lcpP75Ms ?? 'N/A'} ms · INP: {s.field.inpP75Ms ?? 'N/A'} ms · CLS: {s.field.clsP75 ?? 'N/A'}</div>
                            </div>
                          ) : (
                            <div className="text-slate-400">{s.field.note}</div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
