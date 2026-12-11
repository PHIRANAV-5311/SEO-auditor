'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';

interface MeInfo {
  userId: string | null;
  organizationId: string;
  isGuest: boolean;
  email: string | null;
  name: string | null;
}

export default function SettingsPage() {
  const [me, setMe] = useState<MeInfo | null>(null);
  const [projects, setProjects] = useState<Array<{ id: string; name: string; createdAt: string }>>([]);
  const [newProjectName, setNewProjectName] = useState('');

  const load = async () => {
    try {
      const m = await apiFetch<MeInfo>('/api/auth/me');
      setMe(m);
      const p = await apiFetch<{ projects: Array<{ id: string; name: string; createdAt: string }> }>('/api/projects');
      setProjects(p.projects);
    } catch {
      setMe(null);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const createProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    await apiFetch('/api/projects', {
      method: 'POST',
      body: JSON.stringify({ name: newProjectName.trim() }),
    });
    setNewProjectName('');
    load();
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">Workspace Settings</h1>
        <p className="text-xs text-slate-400">Account profile, organization isolation, and website projects.</p>
      </div>

      <div className="glass-card rounded-2xl p-5 text-xs space-y-2">
        <div className="font-display text-sm font-semibold text-white">Session & Identity</div>
        {me ? (
          <div className="text-slate-300 space-y-1">
            <div>Mode: {me.isGuest ? 'Guest Session (7-day retention)' : 'Registered Account'}</div>
            <div>Organization ID: <span className="font-mono text-[#00F0FF]">{me.organizationId}</span></div>
            {me.email && <div>Email: {me.email}</div>}
          </div>
        ) : (
          <div className="text-slate-400">No active session. Start an audit or sign in to create a workspace.</div>
        )}
      </div>

      {me && (
        <div className="glass-card rounded-2xl p-5 space-y-4">
          <div className="font-display text-sm font-semibold text-white">Projects</div>
          <form onSubmit={createProject} className="flex gap-2 text-xs">
            <input
              type="text"
              placeholder="New project name"
              value={newProjectName}
              onChange={(e) => setNewProjectName(e.target.value)}
              className="flex-1 rounded-lg border border-white/10 bg-[#0A0A0A] px-3 py-2 text-white"
            />
            <button type="submit" className="rounded-lg bg-[#00F0FF] px-4 py-2 font-semibold text-[#0A0A0A]">
              Create Project
            </button>
          </form>

          <div className="space-y-2 text-xs">
            {projects.map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.02] px-4 py-2.5">
                <span className="font-medium text-white">{p.name}</span>
                <span className="font-mono text-slate-400">{p.id}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
