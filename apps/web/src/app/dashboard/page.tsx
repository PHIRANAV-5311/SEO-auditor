'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, Plus, RefreshCw } from 'lucide-react';
import { apiFetch } from '@/lib/api';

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
  const [audits, setAudits] = useState<AuditListRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">Workspace Audits</h1>
          <p className="text-xs text-slate-400">
            Persistent audit history, coverage metrics, and score comparisons isolated to your workspace.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-200 hover:bg-white/10"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#00F0FF] px-4 py-2 text-xs font-semibold text-[#0A0A0A]"
          >
            <Plus className="h-4 w-4" />
            New Audit
          </Link>
        </div>
      </div>

      {error && (
        <div className="glass-card rounded-2xl p-5 text-sm text-slate-300">
          Sign in or run your first audit from the home page to view workspace audit history. ({error})
        </div>
      )}

      {loading ? (
        <div className="text-sm text-slate-400">Loading workspace audits...</div>
      ) : (
        <div className="glass-card rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 bg-white/[0.03] text-slate-400">
                <tr>
                  <th className="px-4 py-3">Website</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">SEO Health</th>
                  <th className="px-4 py-3">AEO Score</th>
                  <th className="px-4 py-3">Coverage</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {audits.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                      No audits found yet.
                    </td>
                  </tr>
                ) : (
                  audits.map((a) => (
                    <tr key={a.id} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3 font-mono text-[#00F0FF]">{a.targetUrl}</td>
                      <td className="px-4 py-3 uppercase text-slate-200">{a.status}</td>
                      <td className="px-4 py-3 font-semibold text-white">
                        {a.seoHealthScore !== null ? `${a.seoHealthScore}/100` : '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-200">
                        {a.aeoReadinessScore !== null ? `${a.aeoReadinessScore}/100` : '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-300">
                        {a.measurementCoverage !== null ? `${a.measurementCoverage}%` : '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-400">
                        {new Date(a.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/audits/${a.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-slate-200 hover:border-[#00F0FF]/50 hover:text-[#00F0FF]"
                        >
                          Open <ExternalLink className="h-3 w-3" />
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
