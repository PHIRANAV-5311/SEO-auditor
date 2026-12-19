'use client';

import { useEffect, useState } from 'react';
import { FolderKanban, Settings as SettingsIcon } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useTheme } from '@/components/Providers';

interface MeInfo {
  userId: string | null;
  organizationId: string;
  isGuest: boolean;
  email: string | null;
  name: string | null;
}

export default function SettingsPage() {
  const { palette } = useTheme();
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
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex items-center gap-2.5">
        <SettingsIcon className="h-6 w-6" style={{ color: palette.cyan }} />
        <div>
          <h1 className="font-display text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Workspace Settings &amp; Projects
          </h1>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            Account profile, organization data isolation, and website project buckets.
          </p>
        </div>
      </div>

      <div className="seonexa-card rounded-2xl p-5 text-xs space-y-2">
        <div className="font-display text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
          Session &amp; Identity
        </div>
        {me ? (
          <div className="space-y-1" style={{ color: 'var(--text-secondary)' }}>
            <div>Mode: <strong style={{ color: 'var(--text-primary)' }}>{me.isGuest ? 'Guest Session (7-day retention)' : 'Registered Account'}</strong></div>
            <div>Organization ID: <span className="font-mono" style={{ color: palette.cyan }}>{me.organizationId}</span></div>
            {me.email && <div>Email: <strong style={{ color: 'var(--text-primary)' }}>{me.email}</strong></div>}
          </div>
        ) : (
          <div style={{ color: 'var(--text-secondary)' }}>No active session. Start an audit or sign in to create a workspace.</div>
        )}
      </div>

      {me && (
        <div id="projects" className="seonexa-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2 font-display text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            <FolderKanban className="h-4 w-4" style={{ color: palette.violet }} />
            Projects
          </div>
          <form onSubmit={createProject} className="flex flex-wrap gap-2 text-xs">
            <input
              type="text"
              placeholder="New project name"
              value={newProjectName}
              onChange={(e) => setNewProjectName(e.target.value)}
              className="flex-1 min-w-[200px] rounded-lg border px-3 py-2"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
            />
            <button type="submit" className="seonexa-cta-gradient rounded-lg px-4 py-2 font-semibold">
              Create Project
            </button>
          </form>

          <div className="space-y-2 text-xs">
            {projects.map((p) => (
              <div key={p.id} className="seonexa-subcard flex items-center justify-between rounded-xl px-4 py-2.5">
                <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{p.name}</span>
                <span className="font-mono" style={{ color: 'var(--text-secondary)' }}>{p.id}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
