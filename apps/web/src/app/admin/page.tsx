'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Activity, Bot, Database, ExternalLink, RefreshCw, ShieldAlert, Trash2, Users } from 'lucide-react';
import { API_BASE_URL, apiFetch } from '@/lib/api';
import { useTheme } from '@/components/Providers';

interface AdminOverview {
  system: {
    dbDriver: string;
    storageProvider: string;
    crawlerUserAgent: string;
    counts: { users: number; organizations: number; audits: number };
  };
  users: Array<{ id: string; email: string; name: string; role: string; isGuest: boolean; createdAt: string }>;
  audits: Array<{
    id: string;
    targetUrl: string;
    status: string;
    createdAt: string;
    seoHealthScore: number | null;
    aeoReadinessScore: number | null;
    configJson: { maxPages?: number; maxRenderPages?: number; concurrency?: number };
  }>;
  rubric: { version: string; weights: Record<string, number>; minimumReliabilityCoverage: number; description: string };
  scoringRules: Array<{ ruleId: string; category: string; severity: string; baseDeduction: number; deductionCap: number; title: string }>;
  crawlerRegistry: Array<{ token: string; provider: string; classification: string; purposeCategory: string }>;
}

export default function AdminControlPage() {
  const { palette } = useTheme();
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
    await apiFetch(`/api/admin/users/${userId}/role`, {
      method: 'POST',
      body: JSON.stringify({ role: currentRole === 'admin' ? 'user' : 'admin' }),
    });
    load();
  };

  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-12 text-sm" style={{ color: 'var(--text-secondary)' }}>Loading R&amp;D Master Control Center...</div>;
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <div className="seonexa-card rounded-2xl p-6 text-center space-y-3" style={{ borderColor: palette.red }}>
          <ShieldAlert className="mx-auto h-8 w-8" style={{ color: palette.red }} />
          <h1 className="font-display text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>Master Admin Access Required</h1>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>{error || 'Sign in with an admin account to access R&D Master Controls.'}</p>
          <Link href="/login" className="seonexa-cta-gradient inline-flex rounded-xl px-4 py-2 text-xs font-semibold">Sign in</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase" style={{ borderColor: palette.violet, color: palette.violet }}>
              R&amp;D Master Control
            </span>
            <h1 className="font-display text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>SEONEXA Admin Console</h1>
          </div>
          <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
            Instance-wide access across workspaces, audits, user roles, scoring rules, and crawler registry.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh Telemetry
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="seonexa-card rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}><Database className="h-4 w-4" style={{ color: palette.cyan }} /> Storage &amp; Driver</div>
          <div className="mt-2 font-display text-lg font-bold uppercase" style={{ color: 'var(--text-primary)' }}>{data.system.dbDriver} · {data.system.storageProvider}</div>
          <div className="mt-1 text-[11px] font-mono truncate" style={{ color: 'var(--text-secondary)' }}>{data.system.crawlerUserAgent}</div>
        </div>
        <div className="seonexa-card rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}><Users className="h-4 w-4" style={{ color: palette.green }} /> Accounts</div>
          <div className="mt-2 font-display text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>{data.system.counts.users}</div>
          <div className="mt-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>{data.system.counts.organizations} workspace(s)</div>
        </div>
        <div className="seonexa-card rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}><Activity className="h-4 w-4" style={{ color: palette.blue }} /> Instance Audits</div>
          <div className="mt-2 font-display text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>{data.system.counts.audits}</div>
          <div className="mt-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>All-tenant R&amp;D visibility</div>
        </div>
        <div className="seonexa-card rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}><Bot className="h-4 w-4" style={{ color: palette.violet }} /> Rubric &amp; Registry</div>
          <div className="mt-2 font-display text-lg font-bold" style={{ color: 'var(--text-primary)' }}>v{data.rubric.version} · {data.scoringRules.length} rules</div>
          <div className="mt-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>{data.crawlerRegistry.length} documented bots</div>
        </div>
      </div>

      <div className="seonexa-card rounded-2xl overflow-hidden">
        <div className="border-b px-5 py-4 flex items-center justify-between" style={{ borderColor: 'var(--border-subtle)' }}>
          <h2 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>All Audits (Instance-Wide)</h2>
          <Link href="/" className="text-xs font-medium" style={{ color: palette.cyan }}>+ Launch R&amp;D Audit</Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}>
              <tr>
                <th className="px-4 py-3">Target URL</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Limits</th>
                <th className="px-4 py-3">SEO / AEO</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {data.audits.map((a) => (
                <tr key={a.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3 font-mono max-w-xs truncate" style={{ color: palette.cyan }}>{a.targetUrl}</td>
                  <td className="px-4 py-3 uppercase" style={{ color: 'var(--text-primary)' }}>{a.status}</td>
                  <td className="px-4 py-3" style={{ color: 'var(--text-secondary)' }}>{a.configJson?.maxPages ?? 100}p · {a.configJson?.concurrency ?? 4}c</td>
                  <td className="px-4 py-3 font-semibold" style={{ color: 'var(--text-primary)' }}>{a.seoHealthScore ?? '—'} / {a.aeoReadinessScore ?? '—'}</td>
                  <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                    <Link href={`/audits/${a.id}`} className="inline-flex items-center gap-1 rounded border px-2 py-1" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}>
                      Open <ExternalLink className="h-3 w-3" />
                    </Link>
                    <a href={`${API_BASE_URL}/api/audits/${a.id}/report`} className="inline-flex items-center rounded border px-2 py-1" style={{ borderColor: 'var(--border-subtle)', color: palette.green }}>
                      PDF
                    </a>
                    <button type="button" onClick={() => handleRerun(a.id)} className="inline-flex items-center rounded border px-2 py-1" style={{ borderColor: 'var(--border-subtle)', color: palette.cyan }}>
                      Re-run
                    </button>
                    <button type="button" onClick={() => handleDeleteAudit(a.id)} className="inline-flex items-center rounded border px-2 py-1" style={{ borderColor: palette.red, color: palette.red }} aria-label={`Delete audit ${a.id}`}>
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="seonexa-card rounded-2xl overflow-hidden">
          <div className="border-b px-5 py-4" style={{ borderColor: 'var(--border-subtle)' }}>
            <h2 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>Users &amp; Roles</h2>
          </div>
          <div className="divide-y text-xs" style={{ borderColor: 'var(--border-subtle)' }}>
            {data.users.map((u) => (
              <div key={u.id} className="flex items-center justify-between px-5 py-3">
                <div>
                  <div className="font-medium" style={{ color: 'var(--text-primary)' }}>{u.name}</div>
                  <div style={{ color: 'var(--text-secondary)' }}>{u.email}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase" style={{ borderColor: u.role === 'admin' ? palette.violet : 'var(--border-subtle)', color: u.role === 'admin' ? palette.violet : 'var(--text-secondary)' }}>
                    {u.role}
                  </span>
                  <button type="button" onClick={() => handleToggleRole(u.id, u.role)} className="rounded border px-2 py-1 text-[11px]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}>
                    Switch Role
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="seonexa-card rounded-2xl overflow-hidden">
          <div className="border-b px-5 py-4" style={{ borderColor: 'var(--border-subtle)' }}>
            <h2 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>Active Rubric v{data.rubric.version} Rules</h2>
          </div>
          <div className="max-h-72 overflow-y-auto divide-y text-xs" style={{ borderColor: 'var(--border-subtle)' }}>
            {data.scoringRules.map((r) => (
              <div key={r.ruleId} className="flex items-center justify-between px-5 py-2.5 gap-3">
                <div className="min-w-0">
                  <div className="font-mono" style={{ color: palette.cyan }}>{r.ruleId}</div>
                  <div className="truncate" style={{ color: 'var(--text-primary)' }}>{r.title}</div>
                </div>
                <div className="shrink-0 text-right" style={{ color: 'var(--text-secondary)' }}>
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
