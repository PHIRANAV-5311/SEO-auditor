'use client';

import { useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { useTheme } from '@/components/Providers';
import { SeonexaCubeMark } from '@/components/SeonexaLogo';

export default function LoginPage() {
  const { palette } = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      window.location.href = '/dashboard';
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <div className="seonexa-card rounded-2xl p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <SeonexaCubeMark size={26} />
          <div>
            <h1 className="font-display text-xl font-bold" style={{ color: 'var(--text-primary)' }}>Sign in</h1>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>Access persistent audit history, projects, and integrations.</p>
          </div>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3 text-sm">
          <input
            type="email"
            required
            placeholder="Email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-xl border px-3.5 py-2.5"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
          />
          <input
            type="password"
            required
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-xl border px-3.5 py-2.5"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
          />
          {error && <div role="alert" className="text-xs" style={{ color: palette.red }}>{error}</div>}
          <button type="submit" disabled={loading} className="seonexa-cta-gradient w-full rounded-xl py-2.5 font-semibold disabled:opacity-60">
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
        <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-secondary)' }}>
          <Link href="/forgot-password" className="hover:underline">Forgot password?</Link>
          <Link href="/register" style={{ color: palette.cyan }} className="hover:underline">Create account</Link>
        </div>
      </div>
    </div>
  );
}
