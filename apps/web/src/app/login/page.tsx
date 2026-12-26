'use client';

import { useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { SeonexaCubeMark } from '@/components/SeonexaLogo';
import { useToast } from '@/components/ui/ToastProvider';

export default function LoginPage() {
  const { pushToast } = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const validate = () => {
    const next: { email?: string; password?: string } = {};
    const trimmed = email.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      next.email = 'Enter a valid email address.';
    }
    if (!password) {
      next.password = 'Enter your password.';
    }
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!validate()) return;
    setLoading(true);
    try {
      await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
      });
      pushToast('Signed in successfully.', 'success');
      window.location.href = '/dashboard';
    } catch (err) {
      const msg = (err as Error).message;
      setError(msg);
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <div className="seonexa-card rounded-2xl p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <SeonexaCubeMark size={26} />
          <div>
            <h1 className="font-display text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
              Sign in
            </h1>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Access persistent audit history, projects, and integrations.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-3.5 text-sm">
          <div className="space-y-1">
            <label htmlFor="login-email" className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Email address
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              placeholder="name@company.com"
              value={email}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
              }}
              className="w-full rounded-lg border px-3.5 py-2.5 text-sm transition"
              style={{
                borderColor: fieldErrors.email ? 'var(--status-danger-fg)' : 'var(--border-default)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            />
            {fieldErrors.email && (
              <p id="login-email-error" role="alert" className="text-xs" style={{ color: 'var(--status-danger-fg)' }}>
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div className="space-y-1">
            <label htmlFor="login-password" className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Password
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
              }}
              className="w-full rounded-lg border px-3.5 py-2.5 text-sm transition"
              style={{
                borderColor: fieldErrors.password ? 'var(--status-danger-fg)' : 'var(--border-default)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            />
            {fieldErrors.password && (
              <p id="login-password-error" role="alert" className="text-xs" style={{ color: 'var(--status-danger-fg)' }}>
                {fieldErrors.password}
              </p>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border px-3 py-2 text-xs"
              style={{
                borderColor: 'var(--status-danger-border)',
                backgroundColor: 'var(--status-danger-bg)',
                color: 'var(--status-danger-fg)',
              }}
            >
              {error}
            </div>
          )}

          <button type="submit" disabled={loading} className="seonexa-cta-gradient w-full rounded-lg py-2.5 text-sm font-semibold disabled:opacity-60">
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-secondary)' }}>
          <Link href="/forgot-password" className="hover:underline">
            Forgot password?
          </Link>
          <Link href="/register" style={{ color: 'var(--accent-primary)' }} className="font-medium hover:underline">
            Create account
          </Link>
        </div>
      </div>
    </div>
  );
}
