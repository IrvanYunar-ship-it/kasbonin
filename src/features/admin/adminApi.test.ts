import { describe, expect, it } from 'vitest';
import { formatStorageBytes, formatUsagePercent } from './adminApi';

describe('formatUsagePercent', () => {
  it('returns 0% when usage is truly zero', () => {
    expect(formatUsagePercent(0)).toBe('0%');
    expect(formatUsagePercent(0, 0)).toBe('0%');
  });

  it('returns < 0,01% for tiny non-zero percentages or non-zero bytes rounded to 0', () => {
    expect(formatUsagePercent(0.004)).toBe('< 0,01%');
    expect(formatUsagePercent(0, 7168)).toBe('< 0,01%');
  });

  it('formats values < 10% with two decimals and >= 10% with one decimal', () => {
    expect(formatUsagePercent(0.25, 250000)).toBe('0,25%');
    expect(formatUsagePercent(3.5)).toBe('3,50%');
    expect(formatUsagePercent(12.34)).toBe('12,3%');
    expect(formatUsagePercent(100)).toBe('100,0%');
  });

  it('clamps negative or non-finite values to 0%', () => {
    expect(formatUsagePercent(-5)).toBe('0%');
    expect(formatUsagePercent(Number.NaN)).toBe('0%');
  });
});

describe('formatStorageBytes', () => {
  it('formats KB and MB accurately', () => {
    expect(formatStorageBytes(0)).toBe('0 KB');
    expect(formatStorageBytes(7168)).toBe('7 KB');
    expect(formatStorageBytes(1024 * 1024 * 1.5)).toBe('1,50 MB');
    expect(formatStorageBytes(1024 * 1024 * 1024)).toBe('1.024 MB');
  });
});
