'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight, FileSearch } from 'lucide-react';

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

export function EvidenceViewer({ findings }: { findings: FindingWithEvidence[] }) {
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [expandedId, setExpandedId] = useState<string | null>(findings[0]?.id ?? null);

  const filtered = findings.filter((f) => {
    if (categoryFilter !== 'all' && f.category !== categoryFilter) return false;
    if (severityFilter !== 'all' && f.severity !== severityFilter) return false;
    return true;
  });

  return (
    <div className="glass-card rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <FileSearch className="h-4 w-4 text-[#00F0FF]" />
          <h3 className="font-display text-base font-semibold text-white">
            Evidence Viewer ({filtered.length} findings)
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter findings by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-white/10 bg-[#111318] px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="all">All Categories</option>
            <option value="technical">Technical SEO</option>
            <option value="onpage">On-Page SEO</option>
            <option value="speed">Performance</option>
            <option value="aeo">AEO</option>
            <option value="offpage">Off-Page</option>
          </select>
          <select
            aria-label="Filter findings by severity"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="rounded-lg border border-white/10 bg-[#111318] px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="all">All Severities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
            <option value="Informational">Informational</option>
          </select>
        </div>
      </div>

      <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-white/10 p-6 text-center text-xs text-slate-400">
            No findings match the selected filters.
          </div>
        ) : (
          filtered.slice(0, 100).map((f) => {
            const isOpen = expandedId === f.id;
            const sevColor =
              f.severity === 'Critical'
                ? 'text-[#FF00E5] border-[#FF00E5]/40 bg-[#FF00E5]/10'
                : f.severity === 'High'
                  ? 'text-amber-300 border-amber-400/40 bg-amber-400/10'
                  : 'text-[#00F0FF] border-[#00F0FF]/30 bg-[#00F0FF]/10';

            return (
              <div key={f.id} className="rounded-xl border border-white/10 bg-white/[0.02] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : f.id)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-white/[0.03] transition"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {isOpen ? <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" /> : <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />}
                    <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${sevColor}`}>
                      {f.severity}
                    </span>
                    <span className="truncate text-sm font-medium text-white">{f.title}</span>
                    {f.isHeuristic && (
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-300">Heuristic</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[11px] text-slate-400">
                    <span className="hidden sm:inline max-w-[240px] truncate font-mono">{f.affectedUrl}</span>
                    <span className="rounded bg-white/5 px-1.5 py-0.5">{f.confidence}</span>
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t border-white/10 bg-black/30 p-4 text-xs space-y-2.5">
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                      <div>
                        <span className="text-slate-400">URL: </span>
                        <span className="font-mono text-[#00F0FF] break-all">{f.evidence?.url ?? f.affectedUrl}</span>
                      </div>
                      <div>
                        <span className="text-slate-400">Detection Method: </span>
                        <span className="text-slate-200">{f.detectionMethod} ({f.ruleId})</span>
                      </div>
                      {f.evidence?.targetUrl && (
                        <div>
                          <span className="text-slate-400">Target URL: </span>
                          <span className="font-mono text-[#00F0FF] break-all">{f.evidence.targetUrl}</span>
                        </div>
                      )}
                      {(f.evidence?.httpMethod || f.evidence?.statusCode !== undefined || f.evidence?.statusSource) && (
                        <div>
                          <span className="text-slate-400">HTTP Provenance: </span>
                          <span className="font-mono text-slate-200">
                            {f.evidence.httpMethod ?? 'GET'} · {f.evidence.statusCode ?? 'N/A'} · {f.evidence.statusSource ?? 'UNKNOWN'}
                          </span>
                        </div>
                      )}
                      {typeof f.evidence?.uniqueSourcePagesCount === 'number' && typeof f.evidence?.rawOccurrencesCount === 'number' && (
                        <div>
                          <span className="text-slate-400">Root-Cause Scope: </span>
                          <span className="text-slate-200">
                            {f.evidence.uniqueSourcePagesCount} pages · {f.evidence.rawOccurrencesCount} occurrences
                          </span>
                        </div>
                      )}
                      <div>
                        <span className="text-slate-400">Detected Value: </span>
                        <span className="text-rose-300 break-all">{f.evidence?.detectedValue ?? 'N/A'}</span>
                      </div>
                      <div>
                        <span className="text-slate-400">Expected Condition: </span>
                        <span className="text-[#39FF14]">{f.evidence?.expectedCondition ?? 'N/A'}</span>
                      </div>
                    </div>

                    {f.evidence?.htmlElement && (
                      <div>
                        <div className="text-slate-400 mb-1">HTML Element Snapshot:</div>
                        <pre className="overflow-x-auto rounded-lg border border-white/10 bg-[#0A0A0A] p-2.5 font-mono text-[11px] text-slate-200">
                          {f.evidence.htmlElement}
                        </pre>
                      </div>
                    )}

                    {f.evidence?.responseHeadersJson && Object.keys(f.evidence.responseHeadersJson).length > 0 && (
                      <div>
                        <div className="text-slate-400 mb-1">Response Headers:</div>
                        <pre className="overflow-x-auto rounded-lg border border-white/10 bg-[#0A0A0A] p-2.5 font-mono text-[11px] text-slate-300">
                          {JSON.stringify(f.evidence.responseHeadersJson, null, 2)}
                        </pre>
                      </div>
                    )}

                    <div className="text-slate-300">
                      <span className="text-slate-400">Confidence Rationale: </span>
                      {f.confidenceExplanation}
                    </div>
                    <div className="text-slate-200">
                      <span className="text-slate-400">Remediation: </span>
                      {f.remediationGuidance}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
