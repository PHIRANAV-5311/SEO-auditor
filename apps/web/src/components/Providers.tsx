'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { MotionConfig } from 'framer-motion';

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
  background: '#050A15',
  secondaryBackground: '#071326',
  surface: '#0A1930',
  elevated: '#0D203B',
  border: 'rgba(0, 217, 255, 0.22)',
  textPrimary: '#F4F8FF',
  textSecondary: '#91A5C2',
  cyan: '#00D9FF',
  blue: '#168BFF',
  violet: '#8657FF',
  green: '#16E6A0',
  orange: '#FFAA35',
  red: '#FF4D65',
};

export const LIGHT_PALETTE: SeonexaThemePalette = {
  background: '#F3F7FC',
  secondaryBackground: '#EAF1FA',
  surface: '#FFFFFF',
  elevated: '#F8FBFF',
  border: 'rgba(15, 23, 42, 0.14)',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  cyan: '#007F9E',
  blue: '#1D63D8',
  violet: '#6D3DF2',
  green: '#0E9F6E',
  orange: '#C26D00',
  red: '#D92D4B',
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
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </ThemeContext.Provider>
  );
}
