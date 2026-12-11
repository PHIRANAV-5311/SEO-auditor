'use client';

import { useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';

export default function RegisterPage() {
  const [name, setName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await apiFetch('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name,
          organizationName: organizationName || undefined,
          email,
          password,
        }),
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
          <h1 className="font-display text-2xl font-bold text-white">Create Account</h1>
          <p className="text-xs text-slate-400 mt-1">
            Enable persistent audit history, 10,000-page crawls, and encrypted API integrations.
          </p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3 text-sm">
          <input
            type="text"
            required
            placeholder="Full name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-[#0A0A0A] px-3.5 py-2.5 text-white"
          />
          <input
            type="text"
            placeholder="Organization / Workspace name (optional)"
            value={organizationName}
            onChange={(e) => setOrganizationName(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-[#0A0A0A] px-3.5 py-2.5 text-white"
          />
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
            minLength={8}
            placeholder="Password (min 8 chars)"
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
            {loading ? 'Creating account...' : 'Create Account'}
          </button>
        </form>
        <div className="text-xs text-slate-400 text-center">
          Already registered?{' '}
          <Link href="/login" className="text-[#00F0FF] hover:underline">
            Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
