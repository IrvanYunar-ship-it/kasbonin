import { useCallback, useEffect, useState } from 'react';
import type { ThemeName } from '../types/domain';

const THEME_STORAGE_KEY = 'kasbonin:theme';

const THEME_COLORS: Record<ThemeName, string> = {
  'violet-pink': '#9333EA',
  'cotton-candy': '#A855F7',
  'berry-velvet': '#7E22CE',
};

const themeListeners = new Set<(theme: ThemeName) => void>();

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
    description: 'Seimbang, cerah, dan elegan',
  },
  {
    id: 'cotton-candy',
    label: 'Cotton Candy',
    description: 'Pastel lembut dan ceria',
  },
  {
    id: 'berry-velvet',
    label: 'Berry Velvet',
    description: 'Pekat, tegas, dan mewah',
  },
];

function isValidTheme(value: string | null): value is ThemeName {
  return value === 'violet-pink' || value === 'cotton-candy' || value === 'berry-velvet';
}

function readStoredTheme(): ThemeName {
  if (typeof window === 'undefined') return 'violet-pink';
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isValidTheme(stored) ? stored : 'violet-pink';
  } catch {
    return 'violet-pink';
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
      const nextTheme = isValidTheme(event.newValue) ? event.newValue : 'violet-pink';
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
