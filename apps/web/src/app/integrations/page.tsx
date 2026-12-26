'use client';

import { useEffect, useState } from 'react';
import { KeyRound, PlugZap, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState } from '@/components/ui/EmptyState';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useToast } from '@/components/ui/ToastProvider';

interface IntegrationRow {
  id: string;
  provider: string;
  label: string | null;
  status: string;
  lastVerifiedAt: string | null;
}

interface IntegrationStatusResponse {
  connections: IntegrationRow[];
  environmentAvailability: {
    pageSpeedConfigured: boolean;
    backlinkProviderConfigured: boolean;
    gscOAuthConfigured: boolean;
    aiVisibilityConfigured: boolean;
  };
}

export default function IntegrationsPage() {
  const { pushToast } = useToast();
  const [status, setStatus] = useState<IntegrationStatusResponse | null>(null);
  const [provider, setProvider] = useState<'moz' | 'ahrefs' | 'semrush' | 'pagespeed' | 'ai_visibility'>('moz');
  const [apiKey, setApiKey] = useState('');
  const [label, setLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<IntegrationRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    const res = await apiFetch<IntegrationStatusResponse>('/api/integrations/status');
    setStatus(res);
  };

  useEffect(() => {
    load().catch((e) => setError((e as Error).message));
  }, []);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!apiKey.trim()) {
      setError('API key or token is required.');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/api/integrations', {
        method: 'POST',
        body: JSON.stringify({ provider, apiKey: apiKey.trim(), label: label.trim() || provider }),
      });
      setApiKey('');
      setLabel('');
      pushToast(`Encrypted and saved ${provider} integration.`, 'success');
      await load();
    } catch (err) {
      const msg = (err as Error).message;
      setError(msg);
      pushToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/integrations/${pendingDelete.id}`, { method: 'DELETE' });
      pushToast(`Removed ${pendingDelete.provider} integration.`, 'success');
      setPendingDelete(null);
      await load();
    } catch (err) {
      pushToast((err as Error).message, 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleGscConnect = async () => {
    setError(null);
    try {
      const res = await apiFetch<{ authUrl: string }>('/api/integrations/gsc/auth-url');
      window.location.href = res.authUrl;
    } catch (err) {
      const msg = (err as Error).message;
      setError(msg);
      pushToast(msg, 'error');
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex items-center gap-2.5">
        <PlugZap className="h-6 w-6" style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
        <div>
          <h1 className="font-display text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Integrations
          </h1>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            All credentials are AES-256-GCM encrypted server-side and never exposed to browsers.
          </p>
        </div>
      </div>

      {status && (
        <div className="seonexa-card rounded-xl p-5 grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
          {[
            ['PageSpeed Insights API', status.environmentAvailability.pageSpeedConfigured],
            ['Backlink Provider', status.environmentAvailability.backlinkProviderConfigured],
            ['Google Search Console OAuth', status.environmentAvailability.gscOAuthConfigured],
            ['AI Visibility Provider', status.environmentAvailability.aiVisibilityConfigured],
          ].map(([name, ok]) => (
            <div key={String(name)} className="seonexa-subcard flex items-center justify-between rounded-lg p-3">
              <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{String(name)}</span>
              <StatusBadge status={ok ? 'Configured' : 'Not configured'} tone={ok ? 'success' : 'neutral'} />
            </div>
          ))}
        </div>
      )}

      <div className="seonexa-card rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            Connect API Provider
          </h2>
          <button
            type="button"
            onClick={handleGscConnect}
            className="rounded-lg border px-3 py-1.5 text-xs font-medium transition hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--accent-primary-soft)', color: 'var(--accent-primary)' }}
          >
            Connect Google Search Console (OAuth)
          </button>
        </div>

        <form onSubmit={handleConnect} noValidate className="grid grid-cols-1 gap-3 sm:grid-cols-4 text-xs">
          <select
            aria-label="Provider"
            value={provider}
            onChange={(e) => setProvider(e.target.value as typeof provider)}
            className="rounded-lg border px-3 py-2"
            style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
          >
            <option value="moz">Moz Links API</option>
            <option value="ahrefs">Ahrefs API v3</option>
            <option value="semrush">Semrush API</option>
            <option value="pagespeed">Google PageSpeed API</option>
            <option value="ai_visibility">AI Visibility Provider</option>
          </select>
          <input
            type="text"
            aria-label="Integration label"
            placeholder="Label (optional)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="rounded-lg border px-3 py-2"
            style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
          />
          <input
            type="password"
            aria-label="API Key or Token"
            placeholder="API Key / Token"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            className="rounded-lg border px-3 py-2"
            style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
          />
          <button
            type="submit"
            disabled={saving}
            className="seonexa-cta-gradient inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 font-semibold disabled:opacity-60"
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" /> {saving ? 'Saving...' : 'Save Key'}
          </button>
        </form>

        {error && (
          <div role="alert" className="text-xs" style={{ color: 'var(--status-danger-fg)' }}>
            {error}
          </div>
        )}
      </div>

      <div className="seonexa-card rounded-xl p-5 space-y-3">
        <h2 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
          Connected Workspace Keys
        </h2>
        {!status || status.connections.length === 0 ? (
          <EmptyState
            icon={KeyRound}
            title="No workspace integrations connected"
            description="Connect a PageSpeed, Backlink, or Google Search Console provider above to unlock full measurement coverage."
          />
        ) : (
          <div className="space-y-2">
            {status.connections.map((c) => (
              <div key={c.id} className="seonexa-subcard flex items-center justify-between rounded-lg px-4 py-3 text-xs">
                <div className="flex items-center gap-2.5">
                  <StatusBadge status={c.status} tone="success" />
                  <span className="font-semibold uppercase" style={{ color: 'var(--text-primary)' }}>{c.provider}</span>
                  <span style={{ color: 'var(--text-secondary)' }}>{c.label}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingDelete(c)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition hover:bg-[var(--bg-hover)]"
                  style={{ color: 'var(--status-danger-fg)' }}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Remove Integration"
        description={`Remove the "${pendingDelete?.label || pendingDelete?.provider}" integration? Future audits will no longer fetch data from this provider.`}
        confirmLabel="Remove Integration"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
