'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  Bot,
  CheckCircle2,
  Download,
  ExternalLink,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { API_BASE_URL, apiFetch } from '@/lib/api';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { TableSkeleton } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { useToast } from '@/components/ui/ToastProvider';

interface AuditListRow {
  id: string;
  targetUrl: string;
  status: string;
  createdAt: string;
  seoHealthScore: number | null;
  aeoReadinessScore: number | null;
  measurementCoverage: number | null;
}

type StatusFilter = 'all' | 'completed' | 'running' | 'failed';

export default function DashboardPage() {
  const { pushToast } = useToast();
  const [audits, setAudits] = useState<AuditListRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const load = async (notify = false) => {
    setLoading(true);
    try {
      const res = await apiFetch<{ audits: AuditListRow[] }>('/api/audits');
      setAudits(res.audits);
      setError(null);
      if (notify) pushToast('Workspace audits refreshed.', 'success');
    } catch (err) {
      const msg = (err as Error).message;
      setError(msg);
      if (notify) pushToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stats = useMemo(() => {
    const completed = audits.filter((a) => a.status === 'completed');
    const seoScores = completed.map((a) => a.seoHealthScore).filter((s): s is number => s !== null);
    const aeoScores = completed.map((a) => a.aeoReadinessScore).filter((s): s is number => s !== null);
    const avgSeo = seoScores.length > 0 ? Math.round(seoScores.reduce((a, b) => a + b, 0) / seoScores.length) : null;
    const avgAeo = aeoScores.length > 0 ? Math.round(aeoScores.reduce((a, b) => a + b, 0) / aeoScores.length) : null;
    return { total: audits.length, completed: completed.length, avgSeo, avgAeo };
  }, [audits]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return audits.filter((a) => {
      const matchesQuery = !q || a.targetUrl.toLowerCase().includes(q) || a.status.toLowerCase().includes(q);
      if (!matchesQuery) return false;
      if (statusFilter === 'completed') return a.status === 'completed';
      if (statusFilter === 'failed') return a.status === 'failed' || a.status === 'cancelled';
      if (statusFilter === 'running') return a.status !== 'completed' && a.status !== 'failed' && a.status !== 'cancelled';
      return true;
    });
  }, [audits, query, statusFilter]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Workspace Intelligence Hub
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            Persistent audit history, coverage scores, and downloadable PDF reports.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)' }}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh
          </button>
          <Link href="/" className="seonexa-cta-gradient inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold">
            <Plus className="h-4 w-4" aria-hidden="true" /> New Audit
          </Link>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: 'Workspace Audits', val: stats.total, suffix: '', icon: Activity },
          { label: 'Completed Audits', val: stats.completed, suffix: '', icon: CheckCircle2 },
          { label: 'Avg SEO Health', val: stats.avgSeo, suffix: '/100', icon: ShieldCheck },
          { label: 'Avg AEO Readiness', val: stats.avgAeo, suffix: '/100', icon: Bot },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="seonexa-card seonexa-card-interactive rounded-xl p-4">
              <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-secondary)' }}>
                <span>{kpi.label}</span>
                <Icon className="h-4 w-4" style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
              </div>
              <div
                className="mt-2 font-display text-2xl font-bold tabular-nums"
                style={{ color: kpi.val !== null ? 'var(--text-primary)' : 'var(--text-muted)' }}
              >
                {kpi.val !== null ? `${kpi.val}${kpi.suffix}` : '—'}
              </div>
            </div>
          );
        })}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border p-4 text-xs"
          style={{
            borderColor: 'var(--status-danger-border)',
            backgroundColor: 'var(--status-danger-bg)',
            color: 'var(--status-danger-fg)',
          }}
        >
          {error}
        </div>
      )}

      {/* Audit History & Reports Table */}
      <div id="reports" className="seonexa-card rounded-xl overflow-hidden">
        <div
          className="border-b px-5 py-4 flex flex-wrap items-center justify-between gap-3"
          style={{ borderColor: 'var(--border-default)' }}
        >
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Audit History &amp; Reports
            </h2>
            <div className="flex items-center gap-1 rounded-lg border p-0.5 text-[11px]" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-elevated)' }}>
              {(
                [
                  ['all', 'All'],
                  ['completed', 'Completed'],
                  ['running', 'In Progress'],
                  ['failed', 'Failed'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className="rounded-md px-2.5 py-1 font-medium transition"
                  style={
                    statusFilter === key
                      ? { backgroundColor: 'var(--accent-primary-soft)', color: 'var(--accent-primary)' }
                      : { color: 'var(--text-secondary)' }
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter domain or status..."
              aria-label="Filter audits"
              className="rounded-lg border pl-8 pr-3 py-1.5 text-xs w-56 transition"
              style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead
              className="border-b"
              style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
            >
              <tr>
                <th className="px-4 py-3 font-semibold">Target URL</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">SEO Score</th>
                <th className="px-4 py-3 font-semibold">AEO Score</th>
                <th className="px-4 py-3 font-semibold">Coverage</th>
                <th className="px-4 py-3 font-semibold">Created</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            {loading && audits.length === 0 ? (
              <TableSkeleton rows={5} cols={7} />
            ) : (
              <tbody className="divide-y" style={{ borderColor: 'var(--border-default)' }}>
                {filtered.map((a) => (
                  <tr key={a.id} className="transition-colors hover:bg-[var(--bg-hover)]">
                    <td className="px-4 py-3 font-mono max-w-xs truncate" style={{ color: 'var(--accent-primary)' }}>
                      {a.targetUrl}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={a.status} />
                    </td>
                    <td className="px-4 py-3 font-display font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                      {a.seoHealthScore ?? '—'}
                    </td>
                    <td className="px-4 py-3 font-display font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                      {a.aeoReadinessScore ?? '—'}
                    </td>
                    <td className="px-4 py-3 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                      {a.measurementCoverage !== null ? `${a.measurementCoverage}%` : '—'}
                    </td>
                    <td className="px-4 py-3 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                      {new Date(a.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <Link
                        href={`/audits/${a.id}`}
                        className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-medium transition hover:bg-[var(--bg-hover)]"
                        style={{ borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
                      >
                        Open <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </Link>
                      {a.status === 'completed' && (
                        <a
                          href={`${API_BASE_URL}/api/audits/${a.id}/report`}
                          className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-medium transition hover:bg-[var(--bg-hover)]"
                          style={{ borderColor: 'var(--status-success-border)', color: 'var(--status-success-fg)' }}
                        >
                          <Download className="h-3 w-3" aria-hidden="true" /> PDF
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7}>
                      <EmptyState
                        icon={Activity}
                        title="No audits match your filter"
                        description={
                          audits.length === 0
                            ? 'Launch your first website audit to populate SEO, AEO, and performance telemetry.'
                            : 'Try clearing your search query or switching the status filter.'
                        }
                        action={
                          audits.length === 0 ? (
                            <Link href="/" className="seonexa-cta-gradient inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold">
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Run First Audit
                            </Link>
                          ) : undefined
                        }
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
