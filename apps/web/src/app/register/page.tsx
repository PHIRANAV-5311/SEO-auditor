'use client';

import { useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { SeonexaCubeMark } from '@/components/SeonexaLogo';
import { useToast } from '@/components/ui/ToastProvider';

export default function RegisterPage() {
  const { pushToast } = useToast();
  const [name, setName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; email?: string; password?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const validate = () => {
    const next: { name?: string; email?: string; password?: string } = {};
    if (!name.trim()) next.name = 'Full name is required.';
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      next.email = 'Enter a valid email address.';
    }
    if (password.length < 8) {
      next.password = 'Password must be at least 8 characters.';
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
      await apiFetch('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          organizationName: organizationName.trim() || undefined,
          email: email.trim(),
          password,
        }),
      });
      pushToast('Account created. Redirecting to workspace...', 'success');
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
            <h1 className="font-display text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
              Create Account
            </h1>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Unlock 10,000-page crawls, history comparison, and API integrations.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-3.5 text-sm">
          <div className="space-y-1">
            <label htmlFor="reg-name" className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Full name
            </label>
            <input
              id="reg-name"
              type="text"
              placeholder="Alex Johnson"
              value={name}
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? 'reg-name-error' : undefined}
              onChange={(e) => {
                setName(e.target.value);
                if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: undefined }));
              }}
              className="w-full rounded-lg border px-3.5 py-2.5 text-sm"
              style={{
                borderColor: fieldErrors.name ? 'var(--status-danger-fg)' : 'var(--border-default)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            />
            {fieldErrors.name && (
              <p id="reg-name-error" role="alert" className="text-xs" style={{ color: 'var(--status-danger-fg)' }}>
                {fieldErrors.name}
              </p>
            )}
          </div>

          <div className="space-y-1">
            <label htmlFor="reg-org" className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Organization / Workspace (optional)
            </label>
            <input
              id="reg-org"
              type="text"
              placeholder="Acme Digital"
              value={organizationName}
              onChange={(e) => setOrganizationName(e.target.value)}
              className="w-full rounded-lg border px-3.5 py-2.5 text-sm"
              style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="reg-email" className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Email address
            </label>
            <input
              id="reg-email"
              type="email"
              autoComplete="email"
              placeholder="name@company.com"
              value={email}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? 'reg-email-error' : undefined}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
              }}
              className="w-full rounded-lg border px-3.5 py-2.5 text-sm"
              style={{
                borderColor: fieldErrors.email ? 'var(--status-danger-fg)' : 'var(--border-default)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            />
            {fieldErrors.email && (
              <p id="reg-email-error" role="alert" className="text-xs" style={{ color: 'var(--status-danger-fg)' }}>
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div className="space-y-1">
            <label htmlFor="reg-password" className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Password (minimum 8 characters)
            </label>
            <input
              id="reg-password"
              type="password"
              autoComplete="new-password"
              placeholder="••••••••"
              value={password}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={fieldErrors.password ? 'reg-password-error' : undefined}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
              }}
              className="w-full rounded-lg border px-3.5 py-2.5 text-sm"
              style={{
                borderColor: fieldErrors.password ? 'var(--status-danger-fg)' : 'var(--border-default)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            />
            {fieldErrors.password && (
              <p id="reg-password-error" role="alert" className="text-xs" style={{ color: 'var(--status-danger-fg)' }}>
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
            {loading ? 'Creating account...' : 'Create Account'}
          </button>
        </form>

        <div className="text-xs text-center" style={{ color: 'var(--text-secondary)' }}>
          Already registered?{' '}
          <Link href="/login" style={{ color: 'var(--accent-primary)' }} className="font-medium hover:underline">
            Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
