'use client';

import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/components/Providers';

export function ThemeSwitcher({ variant = 'icon' }: { variant?: 'icon' | 'pill' }) {
  const { theme, palette, toggleTheme, setTheme } = useTheme();

  if (variant === 'pill') {
    return (
      <div
        role="group"
        aria-label="Theme mode selector"
        className="grid grid-cols-2 gap-1 rounded-xl border p-1 text-xs"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-primary)',
        }}
      >
        <button
          type="button"
          onClick={() => setTheme('dark')}
          aria-pressed={theme === 'dark'}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-medium transition"
          style={{
            backgroundColor: theme === 'dark' ? 'var(--bg-elevated)' : 'transparent',
            color: theme === 'dark' ? palette.cyan : 'var(--text-secondary)',
            boxShadow: theme === 'dark' ? 'inset 0 0 0 1px rgba(0,217,255,0.28)' : 'none',
          }}
        >
          <Moon className="h-3.5 w-3.5" aria-hidden="true" />
          Dark
        </button>
        <button
          type="button"
          onClick={() => setTheme('light')}
          aria-pressed={theme === 'light'}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-medium transition"
          style={{
            backgroundColor: theme === 'light' ? 'var(--bg-surface)' : 'transparent',
            color: theme === 'light' ? palette.cyan : 'var(--text-secondary)',
            boxShadow: theme === 'light' ? 'inset 0 0 0 1px rgba(0,127,158,0.28)' : 'none',
          }}
        >
          <Sun className="h-3.5 w-3.5" aria-hidden="true" />
          Light
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
      title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border transition hover:border-[var(--accent-cyan)]"
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: 'var(--bg-surface)',
        color: palette.cyan,
      }}
    >
      {theme === 'dark' ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
    </button>
  );
}
