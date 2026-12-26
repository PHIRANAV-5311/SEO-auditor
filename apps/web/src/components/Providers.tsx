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
  background: '#01122D',
  secondaryBackground: '#0A1E38',
  surface: '#1A3344',
  elevated: '#224054',
  border: 'rgba(205, 205, 204, 0.22)',
  textPrimary: '#F5F7FA',
  textSecondary: '#CDCDCC',
  cyan: '#2A9DED',
  blue: '#2A9DED',
  violet: '#A78BFA',
  green: '#34D399',
  orange: '#FBBF24',
  red: '#F87171',
};

export const LIGHT_PALETTE: SeonexaThemePalette = {
  background: '#F4F6F8',
  secondaryBackground: '#EAEEF2',
  surface: '#FFFFFF',
  elevated: '#F4F6F8',
  border: '#CDCDCC',
  textPrimary: '#01122D',
  textSecondary: '#1A3344',
  cyan: '#0B6CB8',
  blue: '#0B6CB8',
  violet: '#6D28D9',
  green: '#047857',
  orange: '#B45309',
  red: '#B91C1C',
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
