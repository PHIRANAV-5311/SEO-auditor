'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, PlugZap, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useTheme } from '@/components/Providers';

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
  const { palette } = useTheme();
  const [status, setStatus] = useState<IntegrationStatusResponse | null>(null);
  const [provider, setProvider] = useState<'moz' | 'ahrefs' | 'semrush' | 'pagespeed' | 'ai_visibility'>('moz');
  const [apiKey, setApiKey] = useState('');
  const [label, setLabel] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    setMessage(null);
    try {
      await apiFetch('/api/integrations', {
        method: 'POST',
        body: JSON.stringify({ provider, apiKey, label: label || provider }),
      });
      setApiKey('');
      setLabel('');
      setMessage(`Encrypted and saved ${provider} integration.`);
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/integrations/${id}`, { method: 'DELETE' });
    load();
  };

  const handleGscConnect = async () => {
    setError(null);
    try {
      const res = await apiFetch<{ authUrl: string }>('/api/integrations/gsc/auth-url');
      window.location.href = res.authUrl;
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex items-center gap-2.5">
        <PlugZap className="h-6 w-6" style={{ color: palette.cyan }} />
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
        <div className="seonexa-card rounded-2xl p-5 grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
          {[
            ['PageSpeed Insights API', status.environmentAvailability.pageSpeedConfigured],
            ['Backlink Provider', status.environmentAvailability.backlinkProviderConfigured],
            ['Google Search Console OAuth', status.environmentAvailability.gscOAuthConfigured],
            ['AI Visibility Provider', status.environmentAvailability.aiVisibilityConfigured],
          ].map(([name, ok]) => (
            <div key={String(name)} className="seonexa-subcard flex items-center justify-between rounded-xl p-3">
              <span style={{ color: 'var(--text-primary)' }}>{String(name)}</span>
              <span className="font-mono font-semibold" style={{ color: ok ? palette.green : 'var(--text-secondary)' }}>
                {ok ? 'Configured' : 'Not configured'}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="seonexa-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            Connect API Provider
          </h2>
          <button
            type="button"
            onClick={handleGscConnect}
            className="rounded-xl border px-3 py-1.5 text-xs font-medium"
            style={{ borderColor: palette.cyan, backgroundColor: 'rgba(0,217,255,0.1)', color: palette.cyan }}
          >
            Connect Google Search Console (OAuth)
          </button>
        </div>

        <form onSubmit={handleConnect} className="grid grid-cols-1 gap-3 sm:grid-cols-4 text-xs">
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value as typeof provider)}
            className="rounded-lg border px-3 py-2"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
          >
            <option value="moz">Moz Links API</option>
            <option value="ahrefs">Ahrefs API v3</option>
            <option value="semrush">Semrush API</option>
            <option value="pagespeed">Google PageSpeed API</option>
            <option value="ai_visibility">AI Visibility Provider</option>
          </select>
          <input
            type="text"
            placeholder="Label (optional)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="rounded-lg border px-3 py-2"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
          />
          <input
            type="password"
            required
            placeholder="API Key / Token"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            className="rounded-lg border px-3 py-2"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
          />
          <button type="submit" className="seonexa-cta-gradient inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 font-semibold">
            <KeyRound className="h-3.5 w-3.5" /> Save Key
          </button>
        </form>

        {message && <div className="text-xs" style={{ color: palette.green }}>{message}</div>}
        {error && <div role="alert" className="text-xs" style={{ color: palette.red }}>{error}</div>}
      </div>

      <div className="seonexa-card rounded-2xl p-5 space-y-3">
        <h2 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
          Connected Workspace Keys
        </h2>
        {!status || status.connections.length === 0 ? (
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>No workspace-level integrations connected yet.</p>
        ) : (
          <div className="space-y-2">
            {status.connections.map((c) => (
              <div key={c.id} className="seonexa-subcard flex items-center justify-between rounded-xl px-4 py-3 text-xs">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4" style={{ color: palette.green }} />
                  <span className="font-semibold uppercase" style={{ color: 'var(--text-primary)' }}>{c.provider}</span>
                  <span style={{ color: 'var(--text-secondary)' }}>{c.label}</span>
                </div>
                <button type="button" onClick={() => handleDelete(c.id)} className="inline-flex items-center gap-1" style={{ color: palette.red }}>
                  <Trash2 className="h-3.5 w-3.5" /> Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
