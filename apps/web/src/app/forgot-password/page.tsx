'use client';

import { useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { SeonexaCubeMark } from '@/components/SeonexaLogo';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldError(null);
    setError(null);
    setMessage(null);
    const trimmed = email.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setFieldError('Enter a valid account email address.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: trimmed }),
      });
      setMessage(res.message);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <div className="seonexa-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <SeonexaCubeMark size={28} />
          <div>
            <h1 className="font-display text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
              Password Recovery
            </h1>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
              Enter your account email to request a password reset link.
            </p>
          </div>
        </div>
        <form onSubmit={handleSubmit} noValidate className="space-y-3 text-sm">
          <div className="space-y-1">
            <label htmlFor="recover-email" className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Account email
            </label>
            <input
              id="recover-email"
              type="email"
              placeholder="name@company.com"
              value={email}
              aria-invalid={Boolean(fieldError)}
              aria-describedby={fieldError ? 'recover-email-error' : undefined}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldError) setFieldError(null);
              }}
              className="w-full rounded-lg border px-3.5 py-2.5 text-sm"
              style={{
                borderColor: fieldError ? 'var(--status-danger-fg)' : 'var(--border-default)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            />
            {fieldError && (
              <p id="recover-email-error" role="alert" className="text-xs" style={{ color: 'var(--status-danger-fg)' }}>
                {fieldError}
              </p>
            )}
          </div>
          <button type="submit" disabled={loading} className="seonexa-cta-gradient w-full rounded-lg py-2.5 text-sm font-semibold disabled:opacity-60">
            {loading ? 'Requesting...' : 'Request Reset Link'}
          </button>
        </form>
        {message && (
          <p
            role="status"
            className="rounded-lg border px-3 py-2 text-xs"
            style={{
              borderColor: 'var(--status-success-border)',
              backgroundColor: 'var(--status-success-bg)',
              color: 'var(--status-success-fg)',
            }}
          >
            {message}
          </p>
        )}
        {error && (
          <p role="alert" className="text-xs" style={{ color: 'var(--status-danger-fg)' }}>
            {error}
          </p>
        )}
        <div className="text-xs">
          <Link href="/login" style={{ color: 'var(--accent-primary)' }} className="font-medium hover:underline">
            Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
