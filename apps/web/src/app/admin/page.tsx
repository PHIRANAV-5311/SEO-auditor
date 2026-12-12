'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  Bot,
  Database,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Users,
} from 'lucide-react';
import { API_BASE_URL, apiFetch } from '@/lib/api';

interface AdminOverview {
  system: {
    dbDriver: string;
    storageProvider: string;
    crawlerUserAgent: string;
    counts: {
      users: number;
      organizations: number;
      audits: number;
    };
  };
  users: Array<{
    id: string;
    email: string;
    name: string;
    role: string;
    isGuest: boolean;
    createdAt: string;
  }>;
  audits: Array<{
    id: string;
    targetUrl: string;
    status: string;
    createdAt: string;
    seoHealthScore: number | null;
    aeoReadinessScore: number | null;
    measurementCoverage: number | null;
    configJson: { maxPages?: number; maxRenderPages?: number; concurrency?: number };
  }>;
  rubric: {
    version: string;
    weights: Record<string, number>;
    minimumReliabilityCoverage: number;
    description: string;
  };
  scoringRules: Array<{
    ruleId: string;
    category: string;
    severity: string;
    baseDeduction: number;
    deductionCap: number;
    title: string;
  }>;
  crawlerRegistry: Array<{
    token: string;
    provider: string;
    classification: string;
    purposeCategory: string;
  }>;
}

export default function AdminControlPage() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<AdminOverview>('/api/admin/overview');
      setData(res);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleDeleteAudit = async (auditId: string) => {
    await apiFetch(`/api/admin/audits/${auditId}`, { method: 'DELETE' });
    load();
  };

  const handleRerun = async (auditId: string) => {
    await apiFetch(`/api/audits/${auditId}/rerun`, { method: 'POST' });
    load();
  };

  const handleToggleRole = async (userId: string, currentRole: string) => {
    const nextRole = currentRole === 'admin' ? 'user' : 'admin';
    await apiFetch(`/api/admin/users/${userId}/role`, {
      method: 'POST',
      body: JSON.stringify({ role: nextRole }),
    });
    load();
  };

  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-12 text-sm text-slate-400">Loading R&D Master Control Center...</div>;
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <div className="glass-card rounded-2xl p-6 border-[#FF00E5]/40 text-center space-y-3">
          <ShieldAlert className="mx-auto h-8 w-8 text-[#FF00E5]" />
          <h1 className="font-display text-lg font-semibold text-white">Master Admin Access Required</h1>
          <p className="text-xs text-slate-300">{error || 'Sign in with an admin account to access R&D Master Controls.'}</p>
          <Link
            href="/login"
            className="inline-flex rounded-xl bg-[#00F0FF] px-4 py-2 text-xs font-semibold text-[#0A0A0A]"
          >
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-[#FF00E5]/40 bg-[#FF00E5]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#FF00E5]">
              R&D Master Control
            </span>
            <h1 className="font-display text-2xl font-bold text-white">SEONEXA Admin Console</h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Instance-wide access across all workspaces, audits, user roles, scoring rules, and crawler telemetry.
          </p>
        </div>

        <button
          onClick={load}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/10"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Telemetry
        </button>
      </div>

      {/* System Telemetry */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="glass-card rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Database className="h-4 w-4 text-[#00F0FF]" />
            Storage & DB Driver
          </div>
          <div className="mt-2 font-display text-lg font-bold text-white uppercase">
            {data.system.dbDriver} · {data.system.storageProvider}
          </div>
          <div className="mt-1 text-[11px] font-mono text-slate-400 truncate">{data.system.crawlerUserAgent}</div>
        </div>

        <div className="glass-card rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Users className="h-4 w-4 text-[#39FF14]" />
            Registered Accounts
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-white">{data.system.counts.users}</div>
          <div className="mt-1 text-[11px] text-slate-400">{data.system.counts.organizations} workspace org(s)</div>
        </div>

        <div className="glass-card rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Activity className="h-4 w-4 text-[#00F0FF]" />
            Total Audits (All Workspaces)
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-white">{data.system.counts.audits}</div>
          <div className="mt-1 text-[11px] text-slate-400">Cross-tenant R&D visibility enabled</div>
        </div>

        <div className="glass-card rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Bot className="h-4 w-4 text-[#FF00E5]" />
            Rubric & Crawler Registry
          </div>
          <div className="mt-2 font-display text-lg font-bold text-white">
            v{data.rubric.version} · {data.scoringRules.length} rules
          </div>
          <div className="mt-1 text-[11px] text-slate-400">{data.crawlerRegistry.length} documented crawler tokens</div>
        </div>
      </div>

      {/* All Audits Across Every Workspace */}
      <div className="glass-card rounded-2xl overflow-hidden">
        <div className="border-b border-white/10 px-5 py-4 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-white">All Audits (Instance-Wide)</h2>
          <Link href="/" className="text-xs text-[#00F0FF] hover:underline">
            + Launch R&D Audit
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/10 bg-white/[0.03] text-slate-400">
              <tr>
                <th className="px-4 py-3">Target URL</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Limits</th>
                <th className="px-4 py-3">SEO / AEO</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Master Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {data.audits.map((a) => (
                <tr key={a.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3 font-mono text-[#00F0FF] max-w-xs truncate">{a.targetUrl}</td>
                  <td className="px-4 py-3 uppercase text-slate-200">{a.status}</td>
                  <td className="px-4 py-3 text-slate-400">
                    {a.configJson?.maxPages ?? 100}p · {a.configJson?.concurrency ?? 4}c
                  </td>
                  <td className="px-4 py-3 text-white font-semibold">
                    {a.seoHealthScore ?? '—'} / {a.aeoReadinessScore ?? '—'}
                  </td>
                  <td className="px-4 py-3 text-slate-400">{new Date(a.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                    <Link
                      href={`/audits/${a.id}`}
                      className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-1 text-slate-200 hover:text-[#00F0FF]"
                    >
                      Open <ExternalLink className="h-3 w-3" />
                    </Link>
                    <a
                      href={`${API_BASE_URL}/api/audits/${a.id}/report`}
                      className="inline-flex items-center rounded border border-white/10 px-2 py-1 text-slate-200 hover:text-[#39FF14]"
                    >
                      PDF
                    </a>
                    <button
                      onClick={() => handleRerun(a.id)}
                      className="inline-flex items-center rounded border border-white/10 px-2 py-1 text-slate-200 hover:text-[#00F0FF]"
                    >
                      Re-run
                    </button>
                    <button
                      onClick={() => handleDeleteAudit(a.id)}
                      className="inline-flex items-center rounded border border-[#FF00E5]/30 px-2 py-1 text-[#FF00E5] hover:bg-[#FF00E5]/10"
                      aria-label={`Delete audit ${a.id}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Users & Scoring Rules */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="glass-card rounded-2xl overflow-hidden">
          <div className="border-b border-white/10 px-5 py-4">
            <h2 className="font-display text-base font-semibold text-white">Users & Roles</h2>
          </div>
          <div className="divide-y divide-white/10 text-xs">
            {data.users.map((u) => (
              <div key={u.id} className="flex items-center justify-between px-5 py-3">
                <div>
                  <div className="font-medium text-white">{u.name}</div>
                  <div className="text-slate-400">{u.email}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      u.role === 'admin'
                        ? 'bg-[#FF00E5]/15 text-[#FF00E5] border border-[#FF00E5]/40'
                        : 'bg-white/5 text-slate-300 border border-white/10'
                    }`}
                  >
                    {u.role}
                  </span>
                  <button
                    onClick={() => handleToggleRole(u.id, u.role)}
                    className="rounded border border-white/10 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10"
                  >
                    Switch Role
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="glass-card rounded-2xl overflow-hidden">
          <div className="border-b border-white/10 px-5 py-4">
            <h2 className="font-display text-base font-semibold text-white">Active Rubric v{data.rubric.version} Rules</h2>
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-white/10 text-xs">
            {data.scoringRules.map((r) => (
              <div key={r.ruleId} className="flex items-center justify-between px-5 py-2.5 gap-3">
                <div className="min-w-0">
                  <div className="font-mono text-[#00F0FF]">{r.ruleId}</div>
                  <div className="text-slate-300 truncate">{r.title}</div>
                </div>
                <div className="shrink-0 text-right text-slate-400">
                  <div>{r.severity}</div>
                  <div>-{r.baseDeduction} (cap {r.deductionCap})</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
