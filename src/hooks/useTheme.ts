import { useCallback, useEffect, useState } from 'react';
import type { ThemeName } from '../types/domain';

export const DEFAULT_THEME: ThemeName = 'kakeibo-light';

const THEME_STORAGE_KEY = 'kasbonin:theme:v2';

const THEME_COLORS: Record<ThemeName, string> = {
  'kakeibo-light': '#FFFBF2',
  'kakeibo-dark': '#171513',
};

const themeListeners = new Set<(theme: ThemeName) => void>();

export function normalizeTheme(value: string | null): ThemeName {
  if (value === 'kakeibo-dark' || value === 'berry-velvet') {
    return 'kakeibo-dark';
  }
  return DEFAULT_THEME;
}

function applyThemeToDom(nextTheme: ThemeName): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', nextTheme);
  document.body.setAttribute('data-theme', nextTheme);
  const metaThemeColor = document.querySelector('meta[name="theme-color"]');
  if (metaThemeColor) {
    metaThemeColor.setAttribute('content', THEME_COLORS[nextTheme]);
  }
}

export interface ThemeOption {
  id: ThemeName;
  label: string;
  description: string;
}

export const THEME_OPTIONS: readonly ThemeOption[] = [
  {
    id: 'kakeibo-light',
    label: 'Mode Terang',
    description: 'Kertas krem hangat, Butter & Matcha',
  },
  {
    id: 'kakeibo-dark',
    label: 'Mode Gelap',
    description: 'Arang hangat (Warm Charcoal) nyaman di mata',
  },
];

function readStoredTheme(): ThemeName {
  if (typeof window === 'undefined') return DEFAULT_THEME;
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    const normalized = normalizeTheme(stored);
    if (
      stored &&
      stored !== 'kakeibo-light' &&
      stored !== 'kakeibo-dark'
    ) {
      window.localStorage.setItem(THEME_STORAGE_KEY, normalized);
    }
    return normalized;
  } catch {
    return DEFAULT_THEME;
  }
}

export function useTheme() {
  const [theme, setThemeState] = useState<ThemeName>(() => readStoredTheme());

  useEffect(() => {
    applyThemeToDom(theme);
  }, [theme]);

  useEffect(() => {
    const listener = (nextTheme: ThemeName) => {
      setThemeState(nextTheme);
    };
    themeListeners.add(listener);

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      const nextTheme = normalizeTheme(event.newValue);
      applyThemeToDom(nextTheme);
      setThemeState(nextTheme);
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', handleStorage);
    }

    return () => {
      themeListeners.delete(listener);
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', handleStorage);
      }
    };
  }, []);

  const setTheme = useCallback((nextTheme: ThemeName) => {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
      } catch {
        // Abaikan jika storage penuh atau diblokir
      }
    }
    applyThemeToDom(nextTheme);
    for (const listener of themeListeners) {
      listener(nextTheme);
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'kakeibo-dark' ? 'kakeibo-light' : 'kakeibo-dark');
  }, [setTheme, theme]);

  return {
    theme,
    isDark: theme === 'kakeibo-dark',
    setTheme,
    toggleTheme,
    themes: THEME_OPTIONS,
  };
}
