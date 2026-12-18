import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, THEME_OPTIONS, normalizeTheme } from './useTheme';

describe('useTheme helpers', () => {
  it('mengembalikan mode terang & gelap yang valid secara langsung', () => {
    expect(normalizeTheme('violet-pink')).toBe('violet-pink');
    expect(normalizeTheme('berry-velvet')).toBe('berry-velvet');
  });

  it('melakukan fallback nilai legacy warung-segar & cotton-candy ke violet-pink', () => {
    expect(normalizeTheme('warung-segar')).toBe('violet-pink');
    expect(normalizeTheme('cotton-candy')).toBe('violet-pink');
  });

  it('melakukan fallback ke violet-pink untuk nilai null atau tidak dikenal', () => {
    expect(normalizeTheme(null)).toBe('violet-pink');
    expect(normalizeTheme('')).toBe('violet-pink');
    expect(normalizeTheme('unknown-theme')).toBe('violet-pink');
  });

  it('menyediakan 2 pilihan mode Pink × Ungu (Terang & Gelap)', () => {
    expect(DEFAULT_THEME).toBe('violet-pink');
    expect(THEME_OPTIONS[0]?.id).toBe(DEFAULT_THEME);
    expect(THEME_OPTIONS.map((item) => item.id)).toEqual(['violet-pink', 'berry-velvet']);
  });
});
