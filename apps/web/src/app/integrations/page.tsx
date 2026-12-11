'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';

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
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">Integrations</h1>
        <p className="text-xs text-slate-400">
          Connect optional PageSpeed, Backlink (Moz, Ahrefs, Semrush), AI Visibility, and Google Search Console credentials. All keys are AES-256-GCM encrypted server-side and never exposed to browsers.
        </p>
      </div>

      {status && (
        <div className="glass-card rounded-2xl p-5 grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
          {[
            ['PageSpeed Insights API (Server Env)', status.environmentAvailability.pageSpeedConfigured],
            ['Backlink Provider (Server Env)', status.environmentAvailability.backlinkProviderConfigured],
            ['Google Search Console OAuth', status.environmentAvailability.gscOAuthConfigured],
            ['AI Visibility Provider (Server Env)', status.environmentAvailability.aiVisibilityConfigured],
          ].map(([name, ok]) => (
            <div key={String(name)} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.02] p-3">
              <span className="text-slate-200">{String(name)}</span>
              <span className={ok ? 'text-[#39FF14]' : 'text-slate-400'}>
                {ok ? 'Configured' : 'Not configured'}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="glass-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-white">Connect API Provider</h2>
          <button
            type="button"
            onClick={handleGscConnect}
            className="rounded-lg border border-[#00F0FF]/40 bg-[#00F0FF]/10 px-3 py-1.5 text-xs font-medium text-[#00F0FF] hover:bg-[#00F0FF]/20"
          >
            Connect Google Search Console (OAuth)
          </button>
        </div>

        <form onSubmit={handleConnect} className="grid grid-cols-1 gap-3 sm:grid-cols-4 text-xs">
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value as typeof provider)}
            className="rounded-lg border border-white/10 bg-[#0A0A0A] px-3 py-2 text-white"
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
            className="rounded-lg border border-white/10 bg-[#0A0A0A] px-3 py-2 text-white"
          />
          <input
            type="password"
            placeholder="API Key / Token"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            required
            className="rounded-lg border border-white/10 bg-[#0A0A0A] px-3 py-2 text-white"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#00F0FF] px-4 py-2 font-semibold text-[#0A0A0A]"
          >
            <KeyRound className="h-3.5 w-3.5" />
            Save Key
          </button>
        </form>

        {message && <div className="text-xs text-[#39FF14]">{message}</div>}
        {error && <div className="text-xs text-[#FF00E5]">{error}</div>}
      </div>

      <div className="glass-card rounded-2xl p-5">
        <h2 className="font-display text-base font-semibold text-white mb-3">Connected Workspace Keys</h2>
        {!status || status.connections.length === 0 ? (
          <p className="text-xs text-slate-400">No workspace-level integrations connected yet.</p>
        ) : (
          <div className="space-y-2">
            {status.connections.map((c) => (
              <div key={c.id} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3 text-xs">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#39FF14]" />
                  <span className="font-semibold text-white uppercase">{c.provider}</span>
                  <span className="text-slate-400">{c.label}</span>
                </div>
                <button
                  onClick={() => handleDelete(c.id)}
                  className="inline-flex items-center gap-1 text-rose-400 hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
