'use client';

import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/components/Providers';

export function ThemeSwitcher() {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-pressed={!isDark}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      className="inline-flex h-9 items-center gap-1.5 shrink-0 rounded-lg border px-2.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-cyan)]"
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: 'var(--bg-surface-secondary)',
        color: 'var(--text-primary)',
      }}
    >
      {isDark ? (
        <>
          <Sun className="h-4 w-4 text-[#FFCA72]" aria-hidden="true" />
          <span className="hidden xl:inline text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            Light
          </span>
        </>
      ) : (
        <>
          <Moon className="h-4 w-4 text-[#2369CF]" aria-hidden="true" />
          <span className="hidden xl:inline text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            Dark
          </span>
        </>
      )}
    </button>
  );
}
