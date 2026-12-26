'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Activity, Bot, Database, ExternalLink, RefreshCw, ShieldAlert, Trash2, Users } from 'lucide-react';
import { API_BASE_URL, apiFetch } from '@/lib/api';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Skeleton } from '@/components/ui/Skeleton';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useToast } from '@/components/ui/ToastProvider';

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
  const { pushToast } = useToast();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [pendingDeleteAuditId, setPendingDeleteAuditId] = useState<string | null>(null);
  const [pendingRoleUser, setPendingRoleUser] = useState<{ id: string; email: string; currentRole: string } | null>(null);
  const [mutating, setMutating] = useState(false);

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

  const confirmDeleteAudit = async () => {
    if (!pendingDeleteAuditId) return;
    setMutating(true);
    try {
      await apiFetch(`/api/admin/audits/${pendingDeleteAuditId}`, { method: 'DELETE' });
      pushToast('Audit deleted.', 'success');
      setPendingDeleteAuditId(null);
      await load();
    } catch (err) {
      pushToast((err as Error).message, 'error');
    } finally {
      setMutating(false);
    }
  };

  const handleRerun = async (auditId: string) => {
    try {
      await apiFetch(`/api/audits/${auditId}/rerun`, { method: 'POST' });
      pushToast('Audit re-run queued.', 'success');
      await load();
    } catch (err) {
      pushToast((err as Error).message, 'error');
    }
  };

  const confirmToggleRole = async () => {
    if (!pendingRoleUser) return;
    const nextRole = pendingRoleUser.currentRole === 'admin' ? 'user' : 'admin';
    setMutating(true);
    try {
      await apiFetch(`/api/admin/users/${pendingRoleUser.id}/role`, {
        method: 'POST',
        body: JSON.stringify({ role: nextRole }),
      });
      pushToast(`Updated ${pendingRoleUser.email} to ${nextRole}.`, 'success');
      setPendingRoleUser(null);
      await load();
    } catch (err) {
      pushToast((err as Error).message, 'error');
    } finally {
      setMutating(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-6">
        <Skeleton className="h-8 w-64" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <div className="seonexa-card rounded-2xl p-6 text-center space-y-3" style={{ borderColor: 'var(--status-danger-border)' }}>
          <ShieldAlert className="mx-auto h-8 w-8" style={{ color: 'var(--status-danger-fg)' }} aria-hidden="true" />
          <h1 className="font-display text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
            Master Admin Access Required
          </h1>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            {error || 'Sign in with an admin account to access R&D Master Controls.'}
          </p>
          <Link href="/login" className="seonexa-cta-gradient inline-flex rounded-lg px-4 py-2 text-xs font-semibold">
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
            <StatusBadge status="R&D Master Control" tone="info" showIcon={false} />
            <h1 className="font-display text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
              CERBOVANT Admin Console
            </h1>
          </div>
          <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
            Instance-wide access across workspaces, audits, user roles, scoring rules, and crawler registry.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium transition hover:bg-[var(--bg-hover)]"
          style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)' }}
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh Telemetry
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="seonexa-card rounded-xl p-4">
          <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
            <Database className="h-4 w-4" style={{ color: 'var(--accent-primary)' }} aria-hidden="true" /> Storage &amp; Driver
          </div>
          <div className="mt-2 font-display text-lg font-bold uppercase" style={{ color: 'var(--text-primary)' }}>
            {data.system.dbDriver} · {data.system.storageProvider}
          </div>
          <div className="mt-1 text-[11px] font-mono truncate" style={{ color: 'var(--text-secondary)' }}>
            {data.system.crawlerUserAgent}
          </div>
        </div>
        <div className="seonexa-card rounded-xl p-4">
          <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
            <Users className="h-4 w-4" style={{ color: 'var(--accent-primary)' }} aria-hidden="true" /> Accounts
          </div>
          <div className="mt-2 font-display text-2xl font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>
            {data.system.counts.users}
          </div>
          <div className="mt-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            {data.system.counts.organizations} workspace(s)
          </div>
        </div>
        <div className="seonexa-card rounded-xl p-4">
          <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
            <Activity className="h-4 w-4" style={{ color: 'var(--accent-primary)' }} aria-hidden="true" /> Instance Audits
          </div>
          <div className="mt-2 font-display text-2xl font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>
            {data.system.counts.audits}
          </div>
          <div className="mt-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            All-tenant R&amp;D visibility
          </div>
        </div>
        <div className="seonexa-card rounded-xl p-4">
          <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
            <Bot className="h-4 w-4" style={{ color: 'var(--accent-primary)' }} aria-hidden="true" /> Rubric &amp; Registry
          </div>
          <div className="mt-2 font-display text-lg font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>
            v{data.rubric.version} · {data.scoringRules.length} rules
          </div>
          <div className="mt-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            {data.crawlerRegistry.length} documented bots
          </div>
        </div>
      </div>

      <div className="seonexa-card rounded-xl overflow-hidden">
        <div className="border-b px-5 py-4 flex items-center justify-between" style={{ borderColor: 'var(--border-default)' }}>
          <h2 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            All Audits (Instance-Wide)
          </h2>
          <Link href="/" className="text-xs font-medium hover:underline" style={{ color: 'var(--accent-primary)' }}>
            + Launch R&amp;D Audit
          </Link>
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
                <th className="px-4 py-3 font-semibold">Limits</th>
                <th className="px-4 py-3 font-semibold">SEO / AEO</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border-default)' }}>
              {data.audits.map((a) => (
                <tr key={a.id} className="transition-colors hover:bg-[var(--bg-hover)]">
                  <td className="px-4 py-3 font-mono max-w-xs truncate" style={{ color: 'var(--accent-primary)' }}>
                    {a.targetUrl}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={a.status} />
                  </td>
                  <td className="px-4 py-3 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                    {a.configJson?.maxPages ?? 100}p · {a.configJson?.concurrency ?? 4}c
                  </td>
                  <td className="px-4 py-3 font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                    {a.seoHealthScore ?? '—'} / {a.aeoReadinessScore ?? '—'}
                  </td>
                  <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                    <Link
                      href={`/audits/${a.id}`}
                      className="inline-flex items-center gap-1 rounded-md border px-2 py-1 transition hover:bg-[var(--bg-hover)]"
                      style={{ borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
                    >
                      Open <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </Link>
                    <a
                      href={`${API_BASE_URL}/api/audits/${a.id}/report`}
                      className="inline-flex items-center rounded-md border px-2 py-1 transition hover:bg-[var(--bg-hover)]"
                      style={{ borderColor: 'var(--status-success-border)', color: 'var(--status-success-fg)' }}
                    >
                      PDF
                    </a>
                    <button
                      type="button"
                      onClick={() => handleRerun(a.id)}
                      className="inline-flex items-center rounded-md border px-2 py-1 transition hover:bg-[var(--bg-hover)]"
                      style={{ borderColor: 'var(--border-default)', color: 'var(--accent-primary)' }}
                    >
                      Re-run
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDeleteAuditId(a.id)}
                      className="inline-flex items-center rounded-md border px-2 py-1 transition hover:bg-[var(--bg-hover)]"
                      style={{ borderColor: 'var(--status-danger-border)', color: 'var(--status-danger-fg)' }}
                      aria-label={`Delete audit ${a.id}`}
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="seonexa-card rounded-xl overflow-hidden">
          <div className="border-b px-5 py-4" style={{ borderColor: 'var(--border-default)' }}>
            <h2 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Users &amp; Roles
            </h2>
          </div>
          <div className="divide-y text-xs" style={{ borderColor: 'var(--border-default)' }}>
            {data.users.map((u) => (
              <div key={u.id} className="flex items-center justify-between px-5 py-3">
                <div>
                  <div className="font-medium" style={{ color: 'var(--text-primary)' }}>{u.name}</div>
                  <div style={{ color: 'var(--text-secondary)' }}>{u.email}</div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={u.role} tone={u.role === 'admin' ? 'info' : 'neutral'} showIcon={false} />
                  <button
                    type="button"
                    onClick={() => setPendingRoleUser({ id: u.id, email: u.email, currentRole: u.role })}
                    className="rounded-md border px-2.5 py-1 text-[11px] font-medium transition hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
                  >
                    Switch Role
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="seonexa-card rounded-xl overflow-hidden">
          <div className="border-b px-5 py-4" style={{ borderColor: 'var(--border-default)' }}>
            <h2 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Active Rubric v{data.rubric.version} Rules
            </h2>
          </div>
          <div className="max-h-72 overflow-y-auto divide-y text-xs" style={{ borderColor: 'var(--border-default)' }}>
            {data.scoringRules.map((r) => (
              <div key={r.ruleId} className="flex items-center justify-between px-5 py-2.5 gap-3">
                <div className="min-w-0">
                  <div className="font-mono" style={{ color: 'var(--accent-primary)' }}>{r.ruleId}</div>
                  <div className="truncate" style={{ color: 'var(--text-primary)' }}>{r.title}</div>
                </div>
                <div className="shrink-0 text-right tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                  <div>{r.severity}</div>
                  <div>-{r.baseDeduction} (cap {r.deductionCap})</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(pendingDeleteAuditId)}
        title="Delete Audit"
        description="Are you sure you want to permanently delete this audit and all its findings, telemetry, and artifacts?"
        confirmLabel="Delete Audit"
        loading={mutating}
        onConfirm={confirmDeleteAudit}
        onCancel={() => setPendingDeleteAuditId(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingRoleUser)}
        title="Change User Role"
        description={`Switch ${pendingRoleUser?.email ?? ''} from "${pendingRoleUser?.currentRole}" to "${pendingRoleUser?.currentRole === 'admin' ? 'user' : 'admin'}"?`}
        confirmLabel="Update Role"
        destructive={false}
        loading={mutating}
        onConfirm={confirmToggleRole}
        onCancel={() => setPendingRoleUser(null)}
      />
    </div>
  );
}
