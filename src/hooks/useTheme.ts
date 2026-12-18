import { useCallback, useEffect, useState } from 'react';
import type { ThemeName } from '../types/domain';

export const DEFAULT_THEME: ThemeName = 'violet-pink';

const THEME_STORAGE_KEY = 'kasbonin:theme:v2';

const THEME_COLORS: Record<ThemeName, string> = {
  'violet-pink': '#FAF8FC',
  'berry-velvet': '#120C1C',
};

const themeListeners = new Set<(theme: ThemeName) => void>();

export function normalizeTheme(value: string | null): ThemeName {
  if (value === 'berry-velvet') {
    return 'berry-velvet';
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
    id: 'violet-pink',
    label: 'Mode Terang',
    description: 'Pink × Ungu cerah & bersih',
  },
  {
    id: 'berry-velvet',
    label: 'Mode Gelap',
    description: 'Plum & pink kontras nyaman',
  },
];

function readStoredTheme(): ThemeName {
  if (typeof window === 'undefined') return DEFAULT_THEME;
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    const normalized = normalizeTheme(stored);
    if (stored === 'cotton-candy' || stored === 'warung-segar') {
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
    setTheme(theme === 'berry-velvet' ? 'violet-pink' : 'berry-velvet');
  }, [setTheme, theme]);

  return {
    theme,
    isDark: theme === 'berry-velvet',
    setTheme,
    toggleTheme,
    themes: THEME_OPTIONS,
  };
}
