'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  Activity,
  LayoutDashboard,
  Plug,
  Settings,
  ShieldCheck,
  ShieldAlert,
  LogOut,
  LogIn,
  Menu,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { ThemeSwitcher } from '@/components/ThemeSwitcher';

interface MeResponse {
  userId: string | null;
  isGuest: boolean;
  role?: 'user' | 'admin';
  email: string | null;
  name: string | null;
}

export function Navbar() {
  const pathname = usePathname();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    apiFetch<MeResponse>('/api/auth/me')
      .then(setMe)
      .catch(() => setMe(null));
    setMobileMenuOpen(false);
  }, [pathname]);

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    setMe(null);
    window.location.href = '/';
  };

  const navItems = [
    { href: '/', label: 'New Audit', icon: Activity },
    { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/integrations', label: 'Integrations', icon: Plug },
    { href: '/settings', label: 'Settings', icon: Settings },
    ...(me?.role === 'admin' ? [{ href: '/admin', label: 'R&D Admin', icon: ShieldAlert }] : []),
  ];

  return (
    <header className="sticky top-0 z-40 border-b backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2.5 group whitespace-nowrap">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-cyan)]/40 bg-[var(--accent-cyan)]/10 text-[var(--accent-cyan)] shadow-[0_0_14px_rgba(0,230,255,0.2)]">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </div>
          <span className="font-display text-base font-bold tracking-wider" style={{ color: 'var(--text-primary)' }}>
            SEO<span style={{ color: 'var(--accent-cyan)' }}>NEXA</span>
          </span>
        </Link>

        <nav className="hidden lg:flex items-center gap-1" aria-label="Primary navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 xl:px-3.5 py-1.5 text-xs xl:text-sm font-medium transition-colors ${
                  active
                    ? 'border border-[var(--accent-cyan)]/40 bg-[var(--accent-cyan)]/10'
                    : 'hover:bg-white/5'
                }`}
                style={{ color: active ? 'var(--accent-cyan)' : 'var(--text-secondary)' }}
              >
                <Icon className="h-3.5 w-3.5 xl:h-4 xl:w-4 shrink-0" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <ThemeSwitcher />

          {me && !me.isGuest ? (
            <div className="hidden sm:flex items-center gap-2">
              {me.role === 'admin' && (
                <span
                  className="hidden xl:inline whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                  style={{
                    borderColor: 'var(--accent-violet)',
                    color: 'var(--accent-violet)',
                    backgroundColor: 'rgba(167,122,255,0.12)',
                  }}
                >
                  ADMIN
                </span>
              )}
              <span
                className="max-w-[140px] truncate whitespace-nowrap text-xs rounded-full px-2.5 py-1 border"
                title={me.name || me.email || ''}
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface-secondary)',
                  color: 'var(--text-primary)',
                }}
              >
                {me.name || me.email}
              </span>
              <button
                onClick={handleLogout}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium hover:bg-white/10 transition"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Sign out
              </button>
            </div>
          ) : (
            <div className="hidden sm:flex items-center gap-2">
              <Link
                href="/login"
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3.5 py-2 text-xs font-medium hover:bg-white/10 transition"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              >
                <LogIn className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Sign in
              </Link>
              <Link
                href="/register"
                className="inline-flex shrink-0 items-center whitespace-nowrap rounded-lg bg-[#00E6FF] px-3.5 py-2 text-xs font-semibold text-[#050A15] hover:opacity-90 transition"
              >
                Create Account
              </Link>
            </div>
          )}

          <button
            type="button"
            className="inline-flex lg:hidden h-9 w-9 items-center justify-center rounded-lg border"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((v) => !v)}
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div
          className="lg:hidden border-t px-4 py-3 space-y-2"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div className="grid grid-cols-2 gap-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium border"
                  style={{
                    borderColor: active ? 'var(--accent-cyan)' : 'var(--border-subtle)',
                    color: active ? 'var(--accent-cyan)' : 'var(--text-primary)',
                  }}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {item.label}
                </Link>
              );
            })}
          </div>
          <div className="flex items-center justify-between pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            {me && !me.isGuest ? (
              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out ({me.name || me.email})
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <Link href="/login" className="rounded-lg border px-3 py-1.5 text-xs font-medium" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}>
                  Sign in
                </Link>
                <Link href="/register" className="rounded-lg bg-[#00E6FF] px-3 py-1.5 text-xs font-semibold text-[#050A15]">
                  Create Account
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
