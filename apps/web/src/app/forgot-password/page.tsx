'use client';

import { useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { useTheme } from '@/components/Providers';

export default function ForgotPasswordPage() {
  const { palette } = useTheme();
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
    setMessage(res.message);
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <div className="seonexa-card rounded-2xl p-6 space-y-4">
        <h1 className="font-display text-xl font-bold" style={{ color: 'var(--text-primary)' }}>Password Recovery</h1>
        <form onSubmit={handleSubmit} className="space-y-3 text-sm">
          <input
            type="email"
            required
            placeholder="Account email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-xl border px-3.5 py-2.5"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
          />
          <button type="submit" className="seonexa-cta-gradient w-full rounded-xl py-2.5 font-semibold">
            Request Reset Link
          </button>
        </form>
        {message && <p className="text-xs" style={{ color: palette.green }}>{message}</p>}
        <div className="text-xs"><Link href="/login" style={{ color: palette.cyan }} className="hover:underline">Back to Sign In</Link></div>
      </div>
    </div>
  );
}
