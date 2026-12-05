import { describe, expect, it } from 'vitest';
import {
  addQuickNominal,
  BAYAR_QUICK_CHIPS,
  dateInputToStoredTanggal,
  formatTanggalInputHelper,
  getTodayDateInputValue,
  isTransaksiFormDirty,
  KASBON_QUICK_CHIPS,
  MAX_NOMINAL,
  toDateInputValue,
  validateBayarForm,
  validateEditTransaksiForm,
  validateKasbonForm,
} from './transaksiUtils';

describe('transaksiUtils', () => {
  it('provides expected quick chip presets', () => {
    expect(KASBON_QUICK_CHIPS.map((c) => c.amount)).toEqual([10_000, 20_000, 50_000, 100_000]);
    expect(BAYAR_QUICK_CHIPS.map((c) => c.amount)).toEqual([20_000, 50_000, 100_000]);
  });

  it('adds quick nominal additively and clamps at MAX_NOMINAL', () => {
    expect(addQuickNominal(0, 10_000)).toBe(10_000);
    expect(addQuickNominal(15_000, 50_000)).toBe(65_000);
    expect(addQuickNominal(MAX_NOMINAL - 1_000, 20_000)).toBe(MAX_NOMINAL);
    expect(addQuickNominal(-500, 10_000)).toBe(10_000);
  });

  it('formats and converts local date inputs safely', () => {
    const sampleDate = new Date(2026, 11, 5, 23, 55, 0);
    expect(getTodayDateInputValue(sampleDate)).toBe('2026-12-05');
    expect(toDateInputValue('2026-10-25T12:00:00.000Z')).toBe('2026-10-25');
    expect(dateInputToStoredTanggal('2026-12-05')).toBe('2026-12-05T12:00:00.000Z');
    expect(formatTanggalInputHelper('2026-12-05', '2026-12-05')).toBe('Hari ini (05 Des 2026)');
    expect(formatTanggalInputHelper('2026-12-04', '2026-12-05')).toBe('04 Des 2026');

    const lateNightLocal = new Date(2026, 11, 5, 23, 30, 0);
    expect(toDateInputValue(lateNightLocal.toISOString())).toBe('2026-12-05');
  });

  it('detects dirty form state accurately', () => {
    expect(
      isTransaksiFormDirty({
        nominal: 0,
        catatan: '   ',
        tanggal: '2026-12-05',
        initialTanggal: '2026-12-05',
      }),
    ).toBe(false);

    expect(
      isTransaksiFormDirty({
        nominal: 10_000,
        catatan: '',
        tanggal: '2026-12-05',
        initialTanggal: '2026-12-05',
      }),
    ).toBe(true);

    expect(
      isTransaksiFormDirty({
        nominal: 0,
        catatan: 'Barang A',
        tanggal: '2026-12-05',
        initialTanggal: '2026-12-05',
      }),
    ).toBe(true);

    expect(
      isTransaksiFormDirty({
        nominal: 0,
        catatan: '',
        tanggal: '2026-12-04',
        initialTanggal: '2026-12-05',
      }),
    ).toBe(true);
  });

  it('validates kasbon form fields', () => {
    expect(
      validateKasbonForm({
        nominal: 0,
        catatanBarang: '',
        tanggal: '2026-02-30',
      }),
    ).toEqual({
      nominal: 'Jumlah kasbon harus lebih dari Rp 0.',
      catatanBarang: 'Rincian barang wajib diisi.',
      tanggal: 'Tanggal tidak valid.',
    });

    expect(
      validateKasbonForm({
        nominal: 50_000,
        catatanBarang: 'Barang A, Barang B',
        tanggal: '2026-12-05',
      }),
    ).toEqual({});
  });

  it('validates bayar form including overpayment and lunas guard', () => {
    expect(
      validateBayarForm({
        nominal: 20_000,
        sisaUtang: 0,
        catatan: '',
        tanggal: '2026-12-05',
      }),
    ).toEqual({
      nominal: 'Pelanggan ini sudah lunas (tidak ada sisa kasbon).',
    });

    const overpayErrors = validateBayarForm({
      nominal: 150_000,
      sisaUtang: 125_500,
      catatan: '',
      tanggal: '2026-12-05',
    });
    expect(overpayErrors.nominal).toContain('melebihi sisa kasbon');

    expect(
      validateBayarForm({
        nominal: 125_500,
        sisaUtang: 125_500,
        catatan: '',
        tanggal: '2026-12-05',
      }),
    ).toEqual({});
  });

  it('validates edit transaksi form for both utang and bayar', () => {
    expect(
      validateEditTransaksiForm({
        tipe: 'utang',
        nominal: 25_000,
        catatanBarang: '',
        tanggal: '2026-12-05',
      }),
    ).toEqual({
      catatanBarang: 'Rincian barang wajib diisi.',
    });

    expect(
      validateEditTransaksiForm({
        tipe: 'bayar',
        nominal: 25_000,
        catatanBarang: '',
        tanggal: '2026-12-05',
      }),
    ).toEqual({});

    const overMaxBayar = validateEditTransaksiForm({
      tipe: 'bayar',
      nominal: 80_000,
      catatanBarang: 'Bayar',
      tanggal: '2026-12-05',
      maxBayar: 50_000,
    });
    expect(overMaxBayar.nominal).toContain('melebihi total kasbon');
  });
});
