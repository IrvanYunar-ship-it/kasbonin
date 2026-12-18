import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, normalizeTheme, THEME_OPTIONS } from './useTheme';

describe('useTheme', () => {
  it('menerima dua mode tema Kakeibo Craft (Terang & Gelap)', () => {
    expect(normalizeTheme('kakeibo-light')).toBe('kakeibo-light');
    expect(normalizeTheme('kakeibo-dark')).toBe('kakeibo-dark');
  });

  it('memigrasikan nilai legacy violet-pink, berry-velvet, warung-segar & cotton-candy', () => {
    expect(normalizeTheme('violet-pink')).toBe('kakeibo-light');
    expect(normalizeTheme('warung-segar')).toBe('kakeibo-light');
    expect(normalizeTheme('cotton-candy')).toBe('kakeibo-light');
    expect(normalizeTheme('berry-velvet')).toBe('kakeibo-dark');
  });

  it('melakukan fallback ke kakeibo-light untuk nilai null atau tidak dikenal', () => {
    expect(normalizeTheme(null)).toBe('kakeibo-light');
    expect(normalizeTheme('')).toBe('kakeibo-light');
    expect(normalizeTheme('unknown-theme')).toBe('kakeibo-light');
  });

  it('menggunakan kakeibo-light sebagai tema default dan menyediakan 2 opsi tema', () => {
    expect(DEFAULT_THEME).toBe('kakeibo-light');
    expect(THEME_OPTIONS).toHaveLength(2);
    expect(THEME_OPTIONS.map((item) => item.id)).toEqual(['kakeibo-light', 'kakeibo-dark']);
  });
});
