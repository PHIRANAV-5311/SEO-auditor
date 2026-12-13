'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { MotionConfig } from 'framer-motion';

export type ThemeMode = 'dark' | 'light';

export interface SeonexaThemePalette {
  background: string;
  surface: string;
  surfaceSecondary: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  cyan: string;
  blue: string;
  violet: string;
  green: string;
  gold: string;
  red: string;
}

export const DARK_PALETTE: SeonexaThemePalette = {
  background: '#050A15',
  surface: '#0B1527',
  surfaceSecondary: '#101F35',
  border: '#263B59',
  textPrimary: '#EAF4FF',
  textSecondary: '#92A8C4',
  cyan: '#00E6FF',
  blue: '#438DFF',
  violet: '#A77AFF',
  green: '#32E5A0',
  gold: '#FFCA72',
  red: '#FF637F',
};

export const LIGHT_PALETTE: SeonexaThemePalette = {
  background: '#F3F7FC',
  surface: '#FFFFFF',
  surfaceSecondary: '#EAF1FA',
  border: '#CBD9EB',
  textPrimary: '#12243D',
  textSecondary: '#506783',
  cyan: '#007F9E',
  blue: '#2369CF',
  violet: '#7448C7',
  green: '#168453',
  gold: '#986000',
  red: '#C93656',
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
      palette: theme === 'light' ? LIGHT_PALETTE : DARK_PALETTE,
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
