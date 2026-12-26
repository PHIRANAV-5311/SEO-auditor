'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  ChevronDown,
  FileBarChart2,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  PlugZap,
  Settings,
  ShieldAlert,
  UserCircle2,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useTheme } from '@/components/Providers';
import { BrandLogo } from '@/components/SeonexaLogo';
import { ThemeSwitcher } from '@/components/ThemeSwitcher';

interface AuthMe {
  userId: string | null;
  email: string | null;
  name: string | null;
  role?: string;
  isGuest: boolean;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { palette, theme } = useTheme();
  const [auth, setAuth] = useState<AuthMe | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<'product' | 'solutions' | 'resources' | null>(null);

  useEffect(() => {
    apiFetch<AuthMe>('/api/auth/me')
      .then(setAuth)
      .catch(() => setAuth(null));
  }, [pathname]);

  useEffect(() => {
    if (!openMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openMenu]);

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    window.location.href = '/login';
  };

  const isLandingOrAuth =
    pathname === '/' ||
    pathname === '/login' ||
    pathname === '/register' ||
    pathname === '/forgot-password';

  if (isLandingOrAuth) {
    const isSignedIn = Boolean(auth && !auth.isGuest);

    return (
      <div className="min-h-screen flex flex-col seonexa-grid-bg">
        {/* Top Navigation Header (Panel 1 Reference) */}
        <header
          className="sticky top-0 z-40 border-b backdrop-blur-xl"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: theme === 'dark' ? 'rgba(5, 10, 21, 0.84)' : 'rgba(255, 255, 255, 0.90)',
          }}
        >
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-8">
              <Link href="/" className="shrink-0">
                <BrandLogo />
              </Link>

              <nav aria-label="Landing Navigation" className="hidden lg:flex items-center gap-6 text-xs font-medium">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setOpenMenu((m) => (m === 'product' ? null : 'product'))}
                    className="inline-flex items-center gap-1 transition hover:opacity-80"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Product <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  {openMenu === 'product' && (
                    <div
                      onMouseLeave={() => setOpenMenu(null)}
                      className="seonexa-card absolute left-0 top-7 w-64 rounded-xl p-2 space-y-1 z-50"
                    >
                      <Link href="/#engines" onClick={() => setOpenMenu(null)} className="seonexa-menu-item block rounded-lg px-3 py-2">
                        <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>5 Intelligence Engines</div>
                        <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Technical, On-Page, Speed, AEO &amp; Off-Page</div>
                      </Link>
                      <Link href="/#audit-config" onClick={() => setOpenMenu(null)} className="seonexa-menu-item block rounded-lg px-3 py-2">
                        <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>Audit Configuration</div>
                        <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Crawl limits, concurrency &amp; Chromium profiles</div>
                      </Link>
                      <Link href="/dashboard" onClick={() => setOpenMenu(null)} className="seonexa-menu-item block rounded-lg px-3 py-2">
                        <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>Intelligence Workspace</div>
                        <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Historical audits &amp; PDF exports</div>
                      </Link>
                    </div>
                  )}
                </div>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setOpenMenu((m) => (m === 'solutions' ? null : 'solutions'))}
                    className="inline-flex items-center gap-1 transition hover:opacity-80"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Solutions <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  {openMenu === 'solutions' && (
                    <div
                      onMouseLeave={() => setOpenMenu(null)}
                      className="seonexa-card absolute left-0 top-7 w-64 rounded-xl p-2 space-y-1 z-50"
                    >
                      <Link href="/#use-cases" onClick={() => setOpenMenu(null)} className="seonexa-menu-item block rounded-lg px-3 py-2">
                        <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>SEO &amp; Growth Teams</div>
                        <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Root-cause grouping &amp; score projections</div>
                      </Link>
                      <Link href="/integrations" onClick={() => setOpenMenu(null)} className="seonexa-menu-item block rounded-lg px-3 py-2">
                        <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>AI Search &amp; Backlinks</div>
                        <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>GSC, PageSpeed, Moz, Ahrefs &amp; Semrush</div>
                      </Link>
                    </div>
                  )}
                </div>

                <Link href="/#pricing" className="transition hover:opacity-80" style={{ color: 'var(--text-secondary)' }}>
                  Pricing
                </Link>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setOpenMenu((m) => (m === 'resources' ? null : 'resources'))}
                    className="inline-flex items-center gap-1 transition hover:opacity-80"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Resources <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  {openMenu === 'resources' && (
                    <div
                      onMouseLeave={() => setOpenMenu(null)}
                      className="seonexa-card absolute left-0 top-7 w-56 rounded-xl p-2 space-y-1 z-50"
                    >
                      <Link href="/crawler" onClick={() => setOpenMenu(null)} className="seonexa-menu-item block rounded-lg px-3 py-2">
                        <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>CERBOVANTBot Specs</div>
                        <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>User-Agent &amp; robots compliance</div>
                      </Link>
                      <Link href="/#faq" onClick={() => setOpenMenu(null)} className="seonexa-menu-item block rounded-lg px-3 py-2">
                        <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>FAQ &amp; Methodology</div>
                        <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Deterministic v5.0.0 rubric details</div>
                      </Link>
                    </div>
                  )}
                </div>
              </nav>
            </div>

            <div className="flex items-center gap-2.5">
              <ThemeSwitcher variant="icon" />
              {isSignedIn ? (
                <>
                  <Link
                    href="/dashboard"
                    className="hidden sm:inline-flex items-center rounded-xl border px-3.5 py-2 text-xs font-medium transition hover:border-[var(--accent-cyan)]"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                  >
                    Workspace
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    Sign Out
                  </button>
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="hidden sm:inline-flex items-center rounded-xl border px-3.5 py-2 text-xs font-medium transition hover:border-[var(--accent-cyan)]"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                  >
                    Sign In
                  </Link>
                  <Link
                    href="/register"
                    className="seonexa-cta-gradient inline-flex items-center rounded-full px-4 py-2 text-xs font-semibold transition"
                  >
                    Get Started
                  </Link>
                </>
              )}
              <button
                type="button"
                onClick={() => setMobileOpen((v) => !v)}
                aria-label="Toggle mobile menu"
                className="lg:hidden rounded-xl border p-2"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              >
                {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {mobileOpen && (
            <div className="lg:hidden border-t px-4 py-3 space-y-2 text-xs" style={{ borderColor: 'var(--border-subtle)' }}>
              <Link href="/#engines" onClick={() => setMobileOpen(false)} className="block py-1.5">Intelligence Engines</Link>
              <Link href="/#pricing" onClick={() => setMobileOpen(false)} className="block py-1.5">Pricing &amp; Plans</Link>
              <Link href="/crawler" onClick={() => setMobileOpen(false)} className="block py-1.5">CERBOVANTBot Docs</Link>
              <Link href="/dashboard" onClick={() => setMobileOpen(false)} className="block py-1.5">Dashboard</Link>
              <Link href="/login" onClick={() => setMobileOpen(false)} className="block py-1.5">Sign In</Link>
            </div>
          )}
        </header>

        <main className="flex-1">{children}</main>
      </div>
    );
  }

  // Enterprise Workspace Sidebar Layout
  const navGroups = [
    {
      label: 'Intelligence',
      items: [
        { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, active: pathname === '/dashboard' },
        { href: '/', label: 'Audits', icon: Activity, active: pathname.startsWith('/audits') },
        { href: '/settings#projects', label: 'Projects', icon: FolderKanban, active: false },
      ],
    },
    {
      label: 'Platform',
      items: [
        { href: '/integrations', label: 'Integrations', icon: PlugZap, active: pathname.startsWith('/integrations') },
        { href: '/dashboard#reports', label: 'Reports', icon: FileBarChart2, active: false },
        { href: '/settings', label: 'Settings', icon: Settings, active: pathname === '/settings' },
        { href: '/admin', label: 'Admin', icon: ShieldAlert, active: pathname.startsWith('/admin') },
      ],
    },
  ];

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-6">
        <div className="flex items-center justify-between px-1.5 pt-0.5">
          <Link href="/" onClick={() => setMobileOpen(false)}>
            <BrandLogo compact />
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden rounded-lg p-1"
            style={{ color: 'var(--text-secondary)' }}
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav aria-label="Workspace Sidebar Navigation" className="space-y-5 text-xs">
          {navGroups.map((group) => (
            <div key={group.label} className="space-y-1">
              <div
                className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em]"
                style={{ color: 'var(--text-secondary)' }}
              >
                {group.label}
              </div>
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`seonexa-menu-item flex items-center gap-2.5 rounded-lg px-3 py-2 font-medium transition border-l-2 ${
                      item.active ? 'font-semibold' : 'border-transparent'
                    }`}
                    style={
                      item.active
                        ? {
                            borderColor: palette.cyan,
                            backgroundColor: theme === 'dark' ? 'rgba(56, 189, 248, 0.10)' : 'rgba(2, 132, 199, 0.08)',
                            color: 'var(--text-primary)',
                          }
                        : { color: 'var(--text-secondary)' }
                    }
                  >
                    <Icon
                      className="h-4 w-4 shrink-0"
                      style={{ color: item.active ? palette.cyan : 'var(--text-secondary)' }}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
      </div>

      <div className="space-y-3 pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
        <ThemeSwitcher variant="pill" />

        <div
          className="seonexa-subcard rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border"
              style={{
                borderColor: palette.cyan,
                backgroundColor: 'rgba(0, 217, 255, 0.14)',
                color: palette.cyan,
              }}
            >
              <UserCircle2 className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="truncate font-semibold" style={{ color: 'var(--text-primary)' }}>
                {auth && !auth.isGuest ? auth.name || auth.email || 'Workspace User' : 'Guest Session'}
              </div>
              <div className="truncate text-[10px] font-mono uppercase" style={{ color: 'var(--text-secondary)' }}>
                {auth?.role === 'admin' ? 'Admin Control' : auth && !auth.isGuest ? 'Account Plan' : 'Guest (500p cap)'}
              </div>
            </div>
          </div>

          {auth && !auth.isGuest ? (
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
              className="rounded-lg p-1.5 transition hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : (
            <Link
              href="/login"
              className="rounded-lg border px-2 py-1 text-[10px] font-semibold"
              style={{ borderColor: 'var(--border-subtle)', color: palette.cyan }}
            >
              Sign In
            </Link>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex" style={{ backgroundColor: 'var(--bg-primary)' }}>
      {/* Desktop Fixed Sidebar */}
      <aside
        className="hidden lg:block w-60 shrink-0 border-r sticky top-0 h-screen"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: theme === 'dark' ? '#01122D' : '#FFFFFF',
        }}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside
            className="relative w-64 max-w-[80vw] h-full border-r z-10"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: theme === 'dark' ? '#0A101D' : '#FFFFFF',
            }}
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Desktop Slim Enterprise Top Bar */}
        <header
          className="hidden lg:flex h-12 items-center justify-between border-b px-6 sticky top-0 z-30 backdrop-blur-md"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: theme === 'dark' ? 'rgba(7, 11, 20, 0.86)' : 'rgba(255, 255, 255, 0.92)',
          }}
        >
          <div className="flex items-center gap-2.5 text-xs">
            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>CERBOVANT Enterprise Workspace</span>
            <span style={{ color: 'var(--border-strong)' }}>/</span>
            <span className="font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }} suppressHydrationWarning>
              {pathname.startsWith('/audits') ? 'Audit Intelligence' : pathname === '/dashboard' ? 'Overview' : pathname === '/_not-found' ? 'Not Found' : pathname.replace('/', '') || 'Workspace'}
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <span
              className="rounded-md border px-2 py-0.5 font-mono text-[10px]"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)', backgroundColor: 'var(--bg-elevated)' }}
            >
              Rubric v5.0.0
            </span>
            <Link
              href="/"
              className="seonexa-cta-gradient rounded-lg px-3 py-1.5 text-[11px] font-semibold"
            >
              + New Audit
            </Link>
          </div>
        </header>

        {/* Compact Mobile/Tablet Header */}
        <header
          className="lg:hidden sticky top-0 z-30 flex items-center justify-between border-b px-4 py-3 backdrop-blur-xl"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: theme === 'dark' ? 'rgba(7, 11, 20, 0.90)' : 'rgba(255, 255, 255, 0.94)',
          }}
        >
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open workspace navigation"
            className="rounded-xl border p-2"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </button>
          <BrandLogo compact />
          <ThemeSwitcher variant="icon" />
        </header>

        <main className="flex-1 min-w-0">{children}</main>
      </div>
    </div>
  );
}
