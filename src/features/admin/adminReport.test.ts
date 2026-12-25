import { describe, expect, it } from 'vitest';
import type { AdminWarungSummary } from '../../types/api';
import {
  buatPdfLaporanWarung,
  buildAdminAccountsCsv,
  sortAdminAccounts,
} from './adminReport';

const SAMPLE_ACCOUNTS: AdminWarungSummary[] = [
  {
    idWarung: 'w-1',
    namaWarung: 'Warung Berkah',
    nomorWa: '6281234567890',
    isActive: true,
    accountStatus: 'active',
    pelangganCount: 15,
    transaksiCount: 40,
    buktiBayarCount: 3,
    estimatedBytes: 120_000,
    effectiveQuota: {
      maxPelanggan: 500,
      maxTransaksi: 5000,
      maxBuktiBayar: 150,
      maxStorageBytes: 15 * 1024 * 1024,
    },
    createdAt: '2026-12-01T10:00:00.000Z',
  },
  {
    idWarung: 'w-2',
    namaWarung: 'Warung Amanah, Jaya',
    nomorWa: '6289876543210',
    isActive: false,
    accountStatus: 'disabled',
    disabledReason: 'Melebihi kuota "uji coba"',
    pelangganCount: 45,
    transaksiCount: 120,
    buktiBayarCount: 12,
    estimatedBytes: 2_500_000,
    effectiveQuota: {
      maxPelanggan: 500,
      maxTransaksi: 5000,
      maxBuktiBayar: 150,
      maxStorageBytes: 15 * 1024 * 1024,
    },
    createdAt: '2026-12-10T10:00:00.000Z',
  },
];

describe('adminReport', () => {
  it('sorts accounts by storage_desc, pelanggan_desc, name_asc, and newest', () => {
    expect(sortAdminAccounts(SAMPLE_ACCOUNTS, 'storage_desc').map((a) => a.idWarung)).toEqual([
      'w-2',
      'w-1',
    ]);
    expect(sortAdminAccounts(SAMPLE_ACCOUNTS, 'pelanggan_desc').map((a) => a.idWarung)).toEqual([
      'w-2',
      'w-1',
    ]);
    expect(sortAdminAccounts(SAMPLE_ACCOUNTS, 'name_asc').map((a) => a.idWarung)).toEqual([
      'w-2',
      'w-1',
    ]);
    expect(sortAdminAccounts(SAMPLE_ACCOUNTS, 'newest').map((a) => a.idWarung)).toEqual([
      'w-2',
      'w-1',
    ]);
  });

  it('builds RFC-4180 escaped CSV with UTF-8 BOM and disabledReason', () => {
    const csv = buildAdminAccountsCsv(SAMPLE_ACCOUNTS);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Nama Warung,Nomor HP,Status,Alasan Nonaktif');
    expect(csv).toContain('"Warung Amanah, Jaya"');
    expect(csv).toContain('"Melebihi kuota ""uji coba"""');
  });

  it('generates a valid PDF Blob for warung list', async () => {
    const blob = await buatPdfLaporanWarung(SAMPLE_ACCOUNTS, null, '2026-12-25T10:00:00.000Z');
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(500);
  });
});
