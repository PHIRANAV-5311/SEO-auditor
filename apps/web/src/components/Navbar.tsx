'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Activity, LayoutDashboard, Plug, Settings, ShieldCheck, ShieldAlert, LogOut, LogIn, Sun, Moon } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useTheme } from '@/components/Providers';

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
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    apiFetch<MeResponse>('/api/auth/me')
      .then(setMe)
      .catch(() => setMe(null));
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
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0A0A0A]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-4 py-3 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2.5 group whitespace-nowrap">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#00F0FF]/40 bg-[#00F0FF]/10 text-[#00F0FF]">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <span className="font-display text-base font-bold tracking-wider text-white">
            SEO<span className="text-[#00F0FF]">NEXA</span>
          </span>
        </Link>

        <nav className="hidden lg:flex items-center gap-2" aria-label="Primary navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-white/10 text-[#00F0FF] border border-[#00F0FF]/30'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2.5">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-200 hover:bg-white/10 transition"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4 text-amber-300" />
            ) : (
              <Moon className="h-4 w-4 text-slate-700" />
            )}
          </button>

          {me && !me.isGuest ? (
            <div className="flex items-center gap-2.5">
              {me.role === 'admin' && (
                <span className="hidden sm:inline whitespace-nowrap rounded-full border border-[#FF00E5]/40 bg-[#FF00E5]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#FF00E5]">
                  MASTER ADMIN
                </span>
              )}
              <span className="hidden sm:inline whitespace-nowrap text-xs text-slate-300 border border-white/10 rounded-full px-3 py-1 bg-white/5">
                {me.name || me.email}
              </span>
              <button
                onClick={handleLogout}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" />
                Sign out
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2.5">
              <Link
                href="/login"
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/10 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 transition"
              >
                <LogIn className="h-3.5 w-3.5 shrink-0" />
                Sign in
              </Link>
              <Link
                href="/register"
                className="inline-flex shrink-0 items-center whitespace-nowrap rounded-lg bg-[#00F0FF] px-3.5 py-2 text-xs font-semibold text-[#0A0A0A] hover:bg-[#00F0FF]/90 transition"
              >
                Create Account
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
