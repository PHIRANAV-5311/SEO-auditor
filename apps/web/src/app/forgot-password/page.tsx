'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/api';

export default function ForgotPasswordPage() {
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
      <div className="glass-card rounded-2xl p-6 space-y-4">
        <h1 className="font-display text-xl font-bold text-white">Password Recovery</h1>
        <form onSubmit={handleSubmit} className="space-y-3 text-sm">
          <input
            type="email"
            required
            placeholder="Account email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-[#0A0A0A] px-3.5 py-2.5 text-white"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-[#00F0FF] py-2.5 font-semibold text-[#0A0A0A]"
          >
            Request Reset Link
          </button>
        </form>
        {message && <p className="text-xs text-[#39FF14]">{message}</p>}
      </div>
    </div>
  );
}
