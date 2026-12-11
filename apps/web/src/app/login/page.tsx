'use client';

import { useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';

export default function LoginPage() {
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
      <div className="glass-card rounded-2xl p-6 space-y-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">Sign in</h1>
          <p className="text-xs text-slate-400 mt-1">Access persistent audit history, projects, and integrations.</p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3 text-sm">
          <input
            type="email"
            required
            placeholder="Email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-[#0A0A0A] px-3.5 py-2.5 text-white"
          />
          <input
            type="password"
            required
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-[#0A0A0A] px-3.5 py-2.5 text-white"
          />
          {error && <div className="text-xs text-[#FF00E5]">{error}</div>}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[#00F0FF] py-2.5 font-semibold text-[#0A0A0A] hover:bg-[#00F0FF]/90 disabled:opacity-60"
          >
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
        <div className="flex items-center justify-between text-xs text-slate-400">
          <Link href="/forgot-password" className="hover:text-[#00F0FF]">
            Forgot password?
          </Link>
          <Link href="/register" className="text-[#00F0FF] hover:underline">
            Create account
          </Link>
        </div>
      </div>
    </div>
  );
}
