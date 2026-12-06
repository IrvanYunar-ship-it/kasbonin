import { useCallback, useEffect, useState } from 'react';
import type { ThemeName } from '../types/domain';

export const DEFAULT_THEME: ThemeName = 'violet-pink';

const THEME_STORAGE_KEY = 'kasbonin:theme:v2';

const THEME_COLORS: Record<ThemeName, string> = {
  'violet-pink': '#F7F3FB',
  'warung-segar': '#FAF7F2',
  'berry-velvet': '#140D1E',
};

const themeListeners = new Set<(theme: ThemeName) => void>();

export function normalizeTheme(value: string | null): ThemeName {
  if (value === 'cotton-candy') {
    return 'warung-segar';
  }
  if (value === 'violet-pink' || value === 'warung-segar' || value === 'berry-velvet') {
    return value;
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
    label: 'Violet Pink',
    description: 'Ungu & pink cerah',
  },
  {
    id: 'warung-segar',
    label: 'Warung Segar',
    description: 'Krem hangat & hijau',
  },
  {
    id: 'berry-velvet',
    label: 'Berry Velvet',
    description: 'Mode gelap plum',
  },
];

function readStoredTheme(): ThemeName {
  if (typeof window === 'undefined') return DEFAULT_THEME;
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    const normalized = normalizeTheme(stored);
    if (stored === 'cotton-candy') {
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

  return {
    theme,
    setTheme,
    themes: THEME_OPTIONS,
  };
}
