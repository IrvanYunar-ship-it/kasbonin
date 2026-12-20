import { describe, expect, it } from 'vitest';
import type { Pelanggan } from '../../types/domain';
import {
  computeBulkDeleteSummary,
  computeWarungSummary,
  filterAndSortPelanggan,
  formatFullDate,
  formatShortDate,
  getPelangganDisplayStatus,
} from './pelangganUtils';

const sampleList: Pelanggan[] = [
  {
    idPelanggan: 'p-1',
    idWarung: 'w-1',
    nama: 'Pelanggan 1',
    catatan: 'Gang Melati',
    totalUtang: 175_500,
    totalBayar: 50_000,
    sisaUtang: 125_500,
    status: 'belum_lunas',
    lastDate: '2026-10-25T08:00:00.000Z',
    createdAt: '2026-10-15T08:00:00.000Z',
    updatedAt: '2026-10-25T08:00:00.000Z',
    syncStatus: 'synced',
  },
  {
    idPelanggan: 'p-2',
    idWarung: 'w-1',
    nama: 'Pelanggan 2',
    catatan: 'Sebelah mushola',
    totalUtang: 240_000,
    totalBayar: 0,
    sisaUtang: 240_000,
    status: 'belum_lunas',
    lastDate: '2026-10-24T08:00:00.000Z',
    createdAt: '2026-10-16T08:00:00.000Z',
    updatedAt: '2026-10-24T08:00:00.000Z',
    syncStatus: 'pending',
  },
  {
    idPelanggan: 'p-3',
    idWarung: 'w-1',
    nama: 'Pelanggan 3',
    catatan: 'Rumah sudut',
    totalUtang: 100_000,
    totalBayar: 100_000,
    sisaUtang: 0,
    status: 'lunas',
    lastDate: '2026-10-20T08:00:00.000Z',
    createdAt: '2026-10-10T08:00:00.000Z',
    updatedAt: '2026-10-20T08:00:00.000Z',
    syncStatus: 'synced',
  },
  {
    idPelanggan: 'p-4',
    idWarung: 'w-1',
    nama: 'Pelanggan Baru',
    catatan: 'Belum pernah belanja',
    totalUtang: 0,
    totalBayar: 0,
    sisaUtang: 0,
    status: 'lunas',
    lastDate: '2026-10-26T08:00:00.000Z',
    createdAt: '2026-10-26T08:00:00.000Z',
    updatedAt: '2026-10-26T08:00:00.000Z',
    syncStatus: 'pending',
  },
];

describe('pelangganUtils', () => {
  it('derives display status distinguishing belum_ada_kasbon from lunas', () => {
    expect(getPelangganDisplayStatus(sampleList[0])).toBe('belum_lunas');
    expect(getPelangganDisplayStatus(sampleList[2])).toBe('lunas');
    expect(getPelangganDisplayStatus(sampleList[3])).toBe('belum_ada_kasbon');
  });

  it('computes warung totals and status counts', () => {
    expect(computeWarungSummary(sampleList)).toEqual({
      totalKasbon: 365_500,
      uangMasuk: 150_000,
      countSemua: 4,
      countBelumLunas: 2,
      countBelumAdaKasbon: 1,
      countLunas: 1,
    });
  });

  it('filters by query and status and sorts by terbaru vs terbesar', () => {
    const byTerbaru = filterAndSortPelanggan(sampleList, {
      query: '',
      filter: 'semua',
      sort: 'terbaru',
    });
    expect(byTerbaru.belumLunas.map((p) => p.idPelanggan)).toEqual(['p-1', 'p-2']);
    expect(byTerbaru.belumAdaKasbon.map((p) => p.idPelanggan)).toEqual(['p-4']);
    expect(byTerbaru.lunas.map((p) => p.idPelanggan)).toEqual(['p-3']);
    expect(byTerbaru.allVisible.map((p) => p.idPelanggan)).toEqual(['p-4', 'p-1', 'p-2', 'p-3']);

    const byLunas = filterAndSortPelanggan(sampleList, {
      query: '',
      filter: 'lunas',
      sort: 'terbaru',
    });
    expect(byLunas.allVisible.map((p) => p.idPelanggan)).toEqual(['p-3']);

    const byTerbesar = filterAndSortPelanggan(sampleList, {
      query: '',
      filter: 'belum_lunas',
      sort: 'terbesar',
    });
    expect(byTerbesar.allVisible.map((p) => p.idPelanggan)).toEqual(['p-2', 'p-1']);

    const bySearch = filterAndSortPelanggan(sampleList, {
      query: 'melati',
      filter: 'semua',
      sort: 'terbaru',
    });
    expect(bySearch.allVisible.map((p) => p.idPelanggan)).toEqual(['p-1']);
  });

  it('calculates guarded bulk delete summary accurately', () => {
    expect(computeBulkDeleteSummary(sampleList, ['p-1', 'p-2'])).toEqual({
      count: 2,
      belumLunasCount: 2,
      totalSisaKasbon: 365_500,
      requiresGuard: true,
    });

    expect(computeBulkDeleteSummary(sampleList, ['p-3'])).toEqual({
      count: 1,
      belumLunasCount: 0,
      totalSisaKasbon: 0,
      requiresGuard: false,
    });
  });

  it('formats dates safely with fallback on invalid dates', () => {
    expect(formatShortDate('2026-10-25T08:00:00.000Z')).toContain('25');
    expect(formatFullDate('2026-10-25T08:00:00.000Z')).toContain('2026');
    expect(formatShortDate('invalid-date')).toBe('invalid-date');
  });
});
