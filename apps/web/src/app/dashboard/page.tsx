'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  Bot,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { API_BASE_URL, apiFetch } from '@/lib/api';
import { useTheme } from '@/components/Providers';

interface AuditListRow {
  id: string;
  targetUrl: string;
  status: string;
  createdAt: string;
  seoHealthScore: number | null;
  aeoReadinessScore: number | null;
  measurementCoverage: number | null;
}

export default function DashboardPage() {
  const { palette } = useTheme();
  const [audits, setAudits] = useState<AuditListRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ audits: AuditListRow[] }>('/api/audits');
      setAudits(res.audits);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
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
    if (!q) return audits;
    return audits.filter((a) => a.targetUrl.toLowerCase().includes(q) || a.status.toLowerCase().includes(q));
  }, [audits, query]);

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
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <Link href="/" className="seonexa-cta-gradient inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold">
            <Plus className="h-4 w-4" /> New Audit
          </Link>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: 'Workspace Audits', val: stats.total, suffix: '', icon: Activity, color: palette.cyan },
          { label: 'Completed Audits', val: stats.completed, suffix: '', icon: CheckCircle2, color: palette.green },
          { label: 'Avg SEO Health', val: stats.avgSeo, suffix: '/100', icon: ShieldCheck, color: palette.blue },
          { label: 'Avg AEO Readiness', val: stats.avgAeo, suffix: '/100', icon: Bot, color: palette.violet },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="seonexa-card seonexa-card-interactive rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-secondary)' }}>
                <span>{kpi.label}</span>
                <Icon className="h-4 w-4" style={{ color: kpi.color }} />
              </div>
              <div className="mt-2 font-display text-2xl font-bold tabular-nums" style={{ color: kpi.val !== null ? kpi.color : 'var(--text-secondary)' }}>
                {kpi.val !== null ? `${kpi.val}${kpi.suffix}` : '—'}
              </div>
            </div>
          );
        })}
      </div>

      {error && (
        <div role="alert" className="seonexa-card rounded-xl p-4 text-xs" style={{ borderColor: palette.red, color: palette.red }}>
          {error}
        </div>
      )}

      {/* Audit History & Reports Table */}
      <div id="reports" className="seonexa-card rounded-2xl overflow-hidden">
        <div className="border-b px-5 py-4 flex flex-wrap items-center justify-between gap-3" style={{ borderColor: 'var(--border-subtle)' }}>
          <h2 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            Audit History &amp; Reports
          </h2>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter domain or status..."
              aria-label="Filter audits"
              className="rounded-lg border pl-8 pr-3 py-1.5 text-xs w-56"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}>
              <tr>
                <th className="px-4 py-3">Target URL</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">SEO Score</th>
                <th className="px-4 py-3">AEO Score</th>
                <th className="px-4 py-3">Coverage</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {filtered.map((a) => {
                const statusColor = a.status === 'completed' ? palette.green : a.status === 'failed' || a.status === 'cancelled' ? palette.red : palette.cyan;
                const StatusIcon = a.status === 'completed' ? CheckCircle2 : a.status === 'failed' || a.status === 'cancelled' ? XCircle : Clock;
                return (
                  <tr key={a.id} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3 font-mono max-w-xs truncate" style={{ color: palette.cyan }}>{a.targetUrl}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 font-medium uppercase text-[11px]" style={{ color: statusColor }}>
                        <StatusIcon className="h-3.5 w-3.5" /> {a.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-display font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                      {a.seoHealthScore ?? '—'}
                    </td>
                    <td className="px-4 py-3 font-display font-bold tabular-nums" style={{ color: palette.violet }}>
                      {a.aeoReadinessScore ?? '—'}
                    </td>
                    <td className="px-4 py-3 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                      {a.measurementCoverage !== null ? `${a.measurementCoverage}%` : '—'}
                    </td>
                    <td className="px-4 py-3" style={{ color: 'var(--text-secondary)' }}>
                      {new Date(a.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <Link href={`/audits/${a.id}`} className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 hover:border-[var(--accent-cyan)]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}>
                        Open <ExternalLink className="h-3 w-3" />
                      </Link>
                      {a.status === 'completed' && (
                        <a href={`${API_BASE_URL}/api/audits/${a.id}/report`} className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 hover:border-[var(--accent-green)]" style={{ borderColor: 'var(--border-subtle)', color: palette.green }}>
                          <Download className="h-3 w-3" /> PDF
                        </a>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center" style={{ color: 'var(--text-secondary)' }}>
                    No workspace audits yet. Launch your first website audit from the home page.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
