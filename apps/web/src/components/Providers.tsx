'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import { ToastProvider } from '@/components/ui/ToastProvider';

export type ThemeMode = 'dark' | 'light';

export interface SeonexaThemePalette {
  background: string;
  secondaryBackground: string;
  surface: string;
  elevated: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  cyan: string;
  blue: string;
  violet: string;
  green: string;
  orange: string;
  red: string;
}

export const DARK_PALETTE: SeonexaThemePalette = {
  background: '#070B14',
  secondaryBackground: '#0A101D',
  surface: '#0E1626',
  elevated: '#131D31',
  border: 'rgba(148, 163, 184, 0.16)',
  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  cyan: '#38BDF8',
  blue: '#3B82F6',
  violet: '#8B5CF6',
  green: '#10B981',
  orange: '#F59E0B',
  red: '#EF4444',
};

export const LIGHT_PALETTE: SeonexaThemePalette = {
  background: '#F8FAFC',
  secondaryBackground: '#F1F5F9',
  surface: '#FFFFFF',
  elevated: '#F8FAFC',
  border: 'rgba(15, 23, 42, 0.10)',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  cyan: '#0284C7',
  blue: '#2563EB',
  violet: '#7C3AED',
  green: '#059669',
  orange: '#D97706',
  red: '#DC2626',
};

interface ThemeContextValue {
  theme: ThemeMode;
  palette: SeonexaThemePalette;
  prefersReducedMotion: boolean;
  toggleTheme: () => void;
  setTheme: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'dark',
  palette: DARK_PALETTE,
  prefersReducedMotion: false,
  toggleTheme: () => undefined,
  setTheme: () => undefined,
});

export function useTheme() {
  return useContext(ThemeContext);
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>('dark');
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem('seonexa-theme');
    const initial: ThemeMode = saved === 'light' ? 'light' : 'dark';
    setThemeState(initial);
    document.documentElement.classList.remove('dark', 'light');
    document.documentElement.classList.add(initial);
    document.documentElement.style.colorScheme = initial;

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const applyTheme = (mode: ThemeMode) => {
    setThemeState(mode);
    window.localStorage.setItem('seonexa-theme', mode);
    document.documentElement.classList.remove('dark', 'light');
    document.documentElement.classList.add(mode);
    document.documentElement.style.colorScheme = mode;
  };

  const toggleTheme = () => {
    applyTheme(theme === 'dark' ? 'light' : 'dark');
  };

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      palette: theme === 'dark' ? DARK_PALETTE : LIGHT_PALETTE,
      prefersReducedMotion,
      toggleTheme,
      setTheme: applyTheme,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [theme, prefersReducedMotion],
  );

  return (
    <ThemeContext.Provider value={value}>
      <MotionConfig reducedMotion="user">
        <ToastProvider>{children}</ToastProvider>
      </MotionConfig>
    </ThemeContext.Provider>
  );
}
