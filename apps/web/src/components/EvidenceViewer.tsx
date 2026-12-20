'use client';

import { useMemo, useState } from 'react';
import { AlertOctagon, AlertTriangle, ChevronDown, ChevronRight, FileSearch, Info, Search } from 'lucide-react';
import { useTheme } from '@/components/Providers';

export interface FindingWithEvidence {
  id: string;
  ruleId: string;
  category: string;
  title: string;
  severity: string;
  confidence: string;
  confidenceExplanation: string;
  detectionMethod: string;
  isHeuristic: boolean;
  affectedUrl: string;
  remediationGuidance: string;
  evidence: {
    url: string;
    targetUrl?: string | null;
    httpMethod?: string | null;
    statusCode?: number | null;
    statusSource?: string | null;
    detectedValue: string;
    expectedCondition: string;
    htmlElement?: string | null;
    responseHeadersJson?: Record<string, string> | null;
    apiSource?: string | null;
    uniqueSourcePagesCount?: number | null;
    rawOccurrencesCount?: number | null;
  } | null;
}

export interface GroupedFindingSummary {
  ruleId: string;
  category: string;
  severity: string;
  title: string;
  affectedPagesCount: number;
  rawOccurrencesCount: number;
  persistedRecordsCount: number;
  sampleUrl: string;
}

export function EvidenceViewer({
  findings,
  defaultCategory = 'all',
  persistedTotalCount,
  groupedSummary,
  hasMore,
  loadingMore,
  onLoadMore,
}: {
  findings: FindingWithEvidence[];
  defaultCategory?: string;
  persistedTotalCount?: number;
  groupedSummary?: GroupedFindingSummary[];
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
}) {
  const { palette } = useTheme();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>(defaultCategory);
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'all' | 'grouped'>('all');
  const [visibleLimit, setVisibleLimit] = useState(40);
  const [expandedId, setExpandedId] = useState<string | null>(findings[0]?.id ?? null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return findings.filter((f) => {
      if (categoryFilter !== 'all' && f.category !== categoryFilter) return false;
      if (severityFilter !== 'all' && f.severity !== severityFilter) return false;
      if (q) {
        const hay = `${f.title} ${f.ruleId} ${f.affectedUrl} ${f.evidence?.detectedValue ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [findings, categoryFilter, severityFilter, search]);

  const metricsSummary = useMemo(() => {
    if (groupedSummary && groupedSummary.length > 0 && !search.trim()) {
      const relevantGroups = groupedSummary.filter((g) => {
        if (categoryFilter !== 'all' && g.category !== categoryFilter) return false;
        if (severityFilter !== 'all' && g.severity !== severityFilter) return false;
        return true;
      });
      const persistedSum = relevantGroups.reduce((s, g) => s + g.persistedRecordsCount, 0);
      const occSum = relevantGroups.reduce((s, g) => s + g.rawOccurrencesCount, 0);
      const affectedSum = relevantGroups.reduce((s, g) => s + g.affectedPagesCount, 0);
      return {
        issueGroups: relevantGroups.map((g) => ({
          ruleId: g.ruleId,
          title: g.title,
          category: g.category,
          severity: g.severity,
          affectedCount: g.affectedPagesCount,
          occurrences: g.rawOccurrencesCount,
          recordsCount: g.persistedRecordsCount,
          sampleUrl: g.sampleUrl,
          remediation: findings.find((f) => f.ruleId === g.ruleId)?.remediationGuidance ?? '',
        })),
        issueGroupsCount: relevantGroups.length,
        affectedPagesCount: affectedSum,
        rawOccurrencesCount: occSum,
        persistedRecordsCount: persistedSum,
        loadedRecordsCount: filtered.length,
      };
    }

    const groups = new Map<string, { ruleId: string; title: string; category: string; severity: string; urls: Set<string>; occurrences: number; items: FindingWithEvidence[] }>();
    const allUrls = new Set<string>();
    let totalOccurrences = 0;
    for (const f of filtered) {
      allUrls.add(f.affectedUrl);
      const occ = f.evidence?.rawOccurrencesCount ?? 1;
      totalOccurrences += occ;
      const g = groups.get(f.ruleId) ?? {
        ruleId: f.ruleId,
        title: f.title,
        category: f.category,
        severity: f.severity,
        urls: new Set<string>(),
        occurrences: 0,
        items: [],
      };
      g.urls.add(f.affectedUrl);
      g.occurrences += occ;
      g.items.push(f);
      groups.set(f.ruleId, g);
    }
    return {
      issueGroups: Array.from(groups.values()).map((g) => ({
        ruleId: g.ruleId,
        title: g.title,
        category: g.category,
        severity: g.severity,
        affectedCount: g.urls.size,
        occurrences: g.occurrences,
        recordsCount: g.items.length,
        sampleUrl: g.items[0]?.affectedUrl ?? '',
        remediation: g.items[0]?.remediationGuidance ?? '',
      })),
      issueGroupsCount: groups.size,
      affectedPagesCount: allUrls.size,
      rawOccurrencesCount: totalOccurrences,
      persistedRecordsCount: persistedTotalCount ?? filtered.length,
      loadedRecordsCount: filtered.length,
    };
  }, [filtered, groupedSummary, categoryFilter, severityFilter, search, findings, persistedTotalCount]);

  const visibleFindings = useMemo(() => filtered.slice(0, visibleLimit), [filtered, visibleLimit]);

  const sevColor = (sev: string) => {
    if (sev === 'Critical') return palette.red;
    if (sev === 'High') return palette.orange;
    if (sev === 'Medium') return palette.cyan;
    return palette.green;
  };

  return (
    <div className="seonexa-card rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <FileSearch className="h-4 w-4" style={{ color: palette.cyan }} aria-hidden="true" />
          <h3 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            Evidence &amp; Diagnostic Inspector ({filtered.length})
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search rule, URL or evidence..."
              aria-label="Search audit evidence"
              className="rounded-lg border pl-8 pr-2.5 py-1.5 w-52"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
            />
          </div>

          <select
            aria-label="Filter findings by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border px-2.5 py-1.5"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
          >
            <option value="all">All Categories</option>
            <option value="technical">Technical SEO</option>
            <option value="onpage">On-Page SEO</option>
            <option value="speed">Speed &amp; CWV</option>
            <option value="aeo">AEO</option>
            <option value="offpage">Off-Page</option>
          </select>

          <select
            aria-label="Filter findings by severity"
            value={severityFilter}
            onChange={(e) => {
              setSeverityFilter(e.target.value);
              setVisibleLimit(40);
            }}
            className="rounded-lg border px-2.5 py-1.5"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
          >
            <option value="all">All Severities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>

          <button
            type="button"
            onClick={() => setViewMode((v) => (v === 'all' ? 'grouped' : 'all'))}
            className="rounded-lg border px-2.5 py-1.5 font-mono transition"
            style={{
              borderColor: viewMode === 'grouped' ? palette.cyan : 'var(--border-subtle)',
              backgroundColor: viewMode === 'grouped' ? 'rgba(0, 217, 255, 0.12)' : 'var(--bg-elevated)',
              color: viewMode === 'grouped' ? palette.cyan : 'var(--text-primary)',
            }}
          >
            {viewMode === 'grouped' ? 'Grouped View' : 'Evidence List'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 text-[11px] font-mono">
        <div className="seonexa-subcard rounded-lg px-3 py-2 flex items-center justify-between">
          <span style={{ color: 'var(--text-secondary)' }}>Issue Groups</span>
          <strong style={{ color: palette.cyan }}>{metricsSummary.issueGroupsCount}</strong>
        </div>
        <div className="seonexa-subcard rounded-lg px-3 py-2 flex items-center justify-between">
          <span style={{ color: 'var(--text-secondary)' }}>Affected Pages</span>
          <strong style={{ color: 'var(--text-primary)' }}>{metricsSummary.affectedPagesCount}</strong>
        </div>
        <div className="seonexa-subcard rounded-lg px-3 py-2 flex items-center justify-between">
          <span style={{ color: 'var(--text-secondary)' }}>Raw Occurrences</span>
          <strong style={{ color: 'var(--text-primary)' }}>{metricsSummary.rawOccurrencesCount}</strong>
        </div>
        <div className="seonexa-subcard rounded-lg px-3 py-2 flex items-center justify-between">
          <span style={{ color: 'var(--text-secondary)' }}>Persisted</span>
          <strong style={{ color: 'var(--text-primary)' }}>{metricsSummary.persistedRecordsCount}</strong>
        </div>
        <div className="seonexa-subcard rounded-lg px-3 py-2 flex items-center justify-between">
          <span style={{ color: 'var(--text-secondary)' }}>Loaded Records</span>
          <strong style={{ color: palette.green }}>{metricsSummary.loadedRecordsCount}</strong>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="seonexa-subcard rounded-xl p-6 text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
          No findings match the current filter.
        </div>
      ) : viewMode === 'grouped' ? (
        <div className="space-y-2">
          {metricsSummary.issueGroups.map((grp) => {
            const col = sevColor(grp.severity);
            return (
              <div key={grp.ruleId} className="seonexa-subcard rounded-xl p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-xs" style={{ color: 'var(--text-primary)' }}>{grp.title}</div>
                    <div className="font-mono text-[10px] mt-0.5" style={{ color: palette.cyan }}>{grp.ruleId}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono">
                    <span className="rounded-full border px-2 py-0.5 font-semibold" style={{ borderColor: col, color: col }}>{grp.severity}</span>
                    <span>Affected: <strong>{grp.affectedCount}</strong></span>
                    <span>Occurrences: <strong>{grp.occurrences}</strong></span>
                    <span>Records: <strong>{grp.recordsCount}</strong></span>
                  </div>
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Sample: <span className="font-mono" style={{ color: 'var(--text-primary)' }}>{grp.sampleUrl}</span>{grp.remediation ? ` — ${grp.remediation}` : ''}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2">
          {visibleFindings.map((f) => {
            const expanded = expandedId === f.id;
            const col = sevColor(f.severity);
            return (
              <div key={f.id} className="seonexa-subcard rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setExpandedId(expanded ? null : f.id)}
                  className="w-full px-4 py-3 text-left flex flex-wrap items-center justify-between gap-3 hover:bg-white/[0.02]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {expanded ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                    {f.severity === 'Critical' ? (
                      <AlertOctagon className="h-4 w-4 shrink-0" style={{ color: col }} />
                    ) : f.severity === 'High' ? (
                      <AlertTriangle className="h-4 w-4 shrink-0" style={{ color: col }} />
                    ) : (
                      <Info className="h-4 w-4 shrink-0" style={{ color: col }} />
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold text-xs truncate" style={{ color: 'var(--text-primary)' }}>{f.title}</div>
                      <div className="font-mono text-[11px] truncate" style={{ color: palette.cyan }}>{f.affectedUrl}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-[10px] font-mono shrink-0">
                    <span className="rounded-full border px-2 py-0.5 font-semibold" style={{ borderColor: col, color: col }}>{f.severity}</span>
                    <span className="rounded-full border px-2 py-0.5 uppercase" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>{f.category}</span>
                    <span style={{ color: 'var(--text-secondary)' }}>{f.confidence}</span>
                  </div>
                </button>

                {expanded && (
                  <div className="border-t px-4 py-3 space-y-2 text-xs" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-primary)' }}>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <div>
                        <span className="font-semibold" style={{ color: 'var(--text-secondary)' }}>Detected Value: </span>
                        <span className="font-mono break-all" style={{ color: col }}>{f.evidence?.detectedValue ?? 'See affected URL'}</span>
                      </div>
                      <div>
                        <span className="font-semibold" style={{ color: 'var(--text-secondary)' }}>Expected Condition: </span>
                        <span style={{ color: 'var(--text-primary)' }}>{f.evidence?.expectedCondition ?? 'Meets standard criteria'}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-3 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      <span>Rule: <code style={{ color: palette.cyan }}>{f.ruleId}</code></span>
                      <span>Method: {f.detectionMethod}</span>
                      {f.evidence?.statusCode && <span>HTTP Status: <strong>{f.evidence.statusCode}</strong></span>}
                      {f.evidence?.statusSource && <span>Source: <code>{f.evidence.statusSource}</code></span>}
                      {f.evidence?.uniqueSourcePagesCount != null && <span>Affected Pages: <strong>{f.evidence.uniqueSourcePagesCount}</strong></span>}
                      {f.evidence?.rawOccurrencesCount != null && <span>Occurrences: <strong>{f.evidence.rawOccurrencesCount}</strong></span>}
                    </div>

                    {f.evidence?.responseHeadersJson && Object.keys(f.evidence.responseHeadersJson).length > 0 && (
                      <pre className="rounded-lg border p-2.5 text-[10px] font-mono overflow-x-auto" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
                        {JSON.stringify(f.evidence.responseHeadersJson, null, 2)}
                      </pre>
                    )}

                    <div className="pt-1" style={{ color: 'var(--text-primary)' }}>
                      <strong>Recommended Action: </strong>{f.remediationGuidance}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {(filtered.length > visibleLimit || hasMore) && (
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3 text-xs">
              {filtered.length > visibleLimit && (
                <button
                  type="button"
                  onClick={() => setVisibleLimit((n) => n + 40)}
                  className="rounded-lg border px-3.5 py-1.5 font-semibold transition hover:border-[var(--accent-cyan)]"
                  style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-elevated)', color: palette.cyan }}
                >
                  Show 40 more ({filtered.length - visibleLimit} loaded remaining)
                </button>
              )}
              {hasMore && onLoadMore && (
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={onLoadMore}
                  className="rounded-lg border px-3.5 py-1.5 font-semibold transition hover:border-[var(--accent-cyan)] disabled:opacity-60"
                  style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-elevated)', color: palette.green }}
                >
                  {loadingMore ? 'Loading next page...' : 'Load next 250 from API'}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
