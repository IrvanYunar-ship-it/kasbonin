import { describe, expect, it } from 'vitest';
import {
  addQuickNominal,
  BAYAR_QUICK_CHIPS,
  buildCatatanBarangFromItems,
  clearKasbonItemError,
  createEmptyKasbonItemDraft,
  dateInputToStoredTanggal,
  formatTanggalInputHelper,
  getTodayDateInputValue,
  hitungRingkasanQty,
  hitungSubtotalItem,
  hitungTotalItems,
  isKasbonItemsDirty,
  isTransaksiFormDirty,
  KASBON_QUICK_CHIPS,
  MAX_NOMINAL,
  toDateInputValue,
  toKasbonItemDrafts,
  validateBayarForm,
  validateEditTransaksiForm,
  validateKasbonForm,
  validateKasbonItemsForm,
  type KasbonItemsFormErrors,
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

  it('calculates item subtotals, totals, qty summary, and catatan ringkasan', () => {
    const drafts = [
      { id: '1', nama: 'Barang A', qty: 2, harga: 5_000 },
      { id: '2', nama: 'Barang B', qty: 1, harga: 15_000 },
      { id: '3', nama: '', qty: 1, harga: 0 },
    ];

    expect(hitungSubtotalItem(drafts[0])).toBe(10_000);
    expect(hitungTotalItems(drafts)).toBe(25_000);
    expect(hitungRingkasanQty(drafts)).toEqual({ jenisBarang: 2, totalQty: 3 });
    expect(
      buildCatatanBarangFromItems([
        { nama: 'Barang A', qty: 2, harga: 5_000 },
        { nama: 'Barang B', qty: 1, harga: 15_000 },
      ]),
    ).toBe('Barang A ×2, Barang B');

    const mapped = toKasbonItemDrafts([{ nama: 'Barang C', qty: 3, harga: 2_000 }]);
    expect(mapped).toHaveLength(1);
    expect(mapped[0]).toMatchObject({ nama: 'Barang C', qty: 3, harga: 2_000 });
    expect(toKasbonItemDrafts([])).toHaveLength(1);
  });

  it('detects dirty state for itemized kasbon drafts', () => {
    const cleanDraft = createEmptyKasbonItemDraft('item-1');
    expect(
      isKasbonItemsDirty({
        items: [cleanDraft],
        tanggal: '2026-12-05',
        initialTanggal: '2026-12-05',
      }),
    ).toBe(false);

    expect(
      isKasbonItemsDirty({
        items: [{ ...cleanDraft, qty: 2 }],
        tanggal: '2026-12-05',
        initialTanggal: '2026-12-05',
      }),
    ).toBe(true);

    expect(
      isKasbonItemsDirty({
        items: [{ ...cleanDraft, harga: 5_000 }],
        tanggal: '2026-12-05',
        initialTanggal: '2026-12-05',
      }),
    ).toBe(true);
  });

  it('validates itemized kasbon drafts, ignoring blank trailing rows and flagging partial rows', () => {
    const emptyResult = validateKasbonItemsForm({
      items: [createEmptyKasbonItemDraft('a')],
      tanggal: '2026-12-05',
    });
    expect(emptyResult.errors.items).toBe('Masukkan minimal 1 barang dan harganya.');

    const partialResult = validateKasbonItemsForm({
      items: [
        { id: 'r1', nama: '', qty: 1, harga: 10_000 },
        { id: 'r2', nama: 'Barang B', qty: 0, harga: 0 },
      ],
      tanggal: '2026-12-05',
    });
    expect(partialResult.errors.itemErrors?.r1?.nama).toBe('Nama barang wajib diisi.');
    expect(partialResult.errors.itemErrors?.r2?.qty).toBe('Jumlah harus antara 1 sampai 9999.');
    expect(partialResult.errors.itemErrors?.r2?.harga).toBe('Harga wajib lebih dari Rp 0.');

    const validResult = validateKasbonItemsForm({
      items: [
        { id: 'v1', nama: '  Barang A ', qty: 2, harga: 5_000 },
        { id: 'v2', nama: 'Barang B', qty: 1, harga: 12_000 },
        { id: 'blank', nama: '   ', qty: 1, harga: 0 },
      ],
      tanggal: '2026-12-05',
    });
    expect(validResult.errors).toEqual({});
    expect(validResult.validItems).toEqual([
      { nama: 'Barang A', qty: 2, harga: 5_000 },
      { nama: 'Barang B', qty: 1, harga: 12_000 },
    ]);
    expect(validResult.totalNominal).toBe(22_000);
  });

  it('clears individual item errors without dropping sibling or global errors', () => {
    const initial: KasbonItemsFormErrors = {
      items: 'Global error',
      tanggal: 'Tanggal tidak valid.',
      itemErrors: {
        r1: { nama: 'Nama wajib', harga: 'Harga wajib' },
        r2: { qty: 'Qty tidak valid' },
      },
    };

    expect(clearKasbonItemError(initial, 'r1', 'qty')).toBe(initial);
    expect(clearKasbonItemError(initial, 'missing', 'nama')).toBe(initial);

    const step1 = clearKasbonItemError(initial, 'r1', 'nama');
    expect(step1.itemErrors).toEqual({
      r1: { harga: 'Harga wajib' },
      r2: { qty: 'Qty tidak valid' },
    });
    expect(step1.items).toBe('Global error');
    expect(step1.tanggal).toBe('Tanggal tidak valid.');

    const step2 = clearKasbonItemError(step1, 'r1', 'harga');
    expect(step2.itemErrors).toEqual({
      r2: { qty: 'Qty tidak valid' },
    });

    const step3 = clearKasbonItemError(step2, 'r2', 'qty');
    expect(step3.itemErrors).toBeUndefined();
    expect(step3.items).toBe('Global error');
    expect(step3.tanggal).toBe('Tanggal tidak valid.');
  });
});
