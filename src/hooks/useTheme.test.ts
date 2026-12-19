import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, normalizeTheme, THEME_OPTIONS } from './useTheme';

describe('useTheme', () => {
  it('menerima dua mode tema light dan dark', () => {
    expect(normalizeTheme('light')).toBe('light');
    expect(normalizeTheme('dark')).toBe('dark');
  });

  it('memigrasikan nilai legacy tema lama ke light atau dark', () => {
    expect(normalizeTheme('kakeibo-light')).toBe('light');
    expect(normalizeTheme('violet-pink')).toBe('light');
    expect(normalizeTheme('warung-segar')).toBe('light');
    expect(normalizeTheme('cotton-candy')).toBe('light');
    expect(normalizeTheme('kakeibo-dark')).toBe('dark');
    expect(normalizeTheme('berry-velvet')).toBe('dark');
  });

  it('melakukan fallback ke light untuk nilai null atau tidak dikenal', () => {
    expect(normalizeTheme(null)).toBe('light');
    expect(normalizeTheme('')).toBe('light');
    expect(normalizeTheme('unknown-theme')).toBe('light');
  });

  it('menggunakan light sebagai tema default dan menyediakan 2 opsi tema', () => {
    expect(DEFAULT_THEME).toBe('light');
    expect(THEME_OPTIONS).toHaveLength(2);
    expect(THEME_OPTIONS.map((item) => item.id)).toEqual(['light', 'dark']);
  });
});
