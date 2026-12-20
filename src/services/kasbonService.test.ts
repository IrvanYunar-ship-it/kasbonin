import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Pelanggan, SyncQueueItem, Transaksi } from '../types/domain';

interface MockDbState {
  pelanggan: Map<string, Pelanggan>;
  transaksi: Map<string, Transaksi>;
  syncQueue: SyncQueueItem[];
  sessionMeta: Map<string, { key: string; value: string }>;
}

const state: MockDbState = {
  pelanggan: new Map(),
  transaksi: new Map(),
  syncQueue: [],
  sessionMeta: new Map(),
};

vi.mock('../db/localDb', () => {
  return {
    SESSION_META_KEYS: {
      WARUNG_SESSION: 'warungSession',
      LAST_SYNCED_AT: 'lastSyncedAt',
      PENDING_LOGOUT: 'pendingLogout',
    },
    localDb: {
      transaction: vi.fn(async (_mode: string, _tables: unknown, fn: () => Promise<unknown>) =>
        fn(),
      ),
      pelanggan: {
        get: vi.fn(async (id: string) => state.pelanggan.get(id)),
        put: vi.fn(async (record: Pelanggan) => {
          state.pelanggan.set(record.idPelanggan, record);
          return record.idPelanggan;
        }),
        delete: vi.fn(async (id: string) => {
          state.pelanggan.delete(id);
        }),
      },
      transaksi: {
        get: vi.fn(async (id: string) => state.transaksi.get(id)),
        put: vi.fn(async (record: Transaksi) => {
          state.transaksi.set(record.idTransaksi, record);
          return record.idTransaksi;
        }),
        delete: vi.fn(async (id: string) => {
          state.transaksi.delete(id);
        }),
        bulkDelete: vi.fn(async (ids: string[]) => {
          for (const id of ids) {
            state.transaksi.delete(id);
          }
        }),
        where: vi.fn((field: keyof Transaksi) => ({
          equals: (value: string) => ({
            toArray: async () =>
              Array.from(state.transaksi.values()).filter((tx) => tx[field] === value),
          }),
        })),
      },
      syncQueue: {
        add: vi.fn(async (item: SyncQueueItem) => {
          const id = state.syncQueue.length + 1;
          state.syncQueue.push({ ...item, id });
          return id;
        }),
        bulkDelete: vi.fn(async (ids: number[]) => {
          const idSet = new Set(ids);
          for (let i = state.syncQueue.length - 1; i >= 0; i -= 1) {
            const item = state.syncQueue[i];
            if (item.id !== undefined && idSet.has(item.id)) {
              state.syncQueue.splice(i, 1);
            }
          }
        }),
        where: vi.fn((field: keyof SyncQueueItem) => ({
          equals: (value: unknown) => ({
            toArray: async () => state.syncQueue.filter((item) => item[field] === value),
          }),
        })),
        orderBy: vi.fn(() => ({
          toArray: async () => [...state.syncQueue],
        })),
      },
      sessionMeta: {
        get: vi.fn(async (key: string) => state.sessionMeta.get(key)),
        put: vi.fn(async (entry: { key: string; value: string }) => {
          state.sessionMeta.set(entry.key, entry);
          return entry.key;
        }),
      },
    },
  };
});

import {
  aturTenggatPelanggan,
  bebaskanDendaPelanggan,
  bersihkanAntreanNamaWarung,
  catatKasbonPelangganBaru,
  catatTransaksi,
  hapusPelanggan,
  editPelanggan,
  editTransaksi,
  hapusTransaksi,
  pulihkanTransaksi,
  ubahNamaWarungLokal,
} from './kasbonService';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function seedPelanggan(
  overrides: Partial<Pelanggan> & { idWarung: string; nama: string },
): Pelanggan {
  const now = '2026-12-05T10:00:00.000Z';
  const pelanggan: Pelanggan = {
    idPelanggan: crypto.randomUUID(),
    catatan: '',
    totalUtang: 0,
    totalBayar: 0,
    sisaUtang: 0,
    status: 'lunas',
    lastDate: '2026-12-05T12:00:00.000Z',
    createdAt: now,
    updatedAt: now,
    syncStatus: 'synced',
    ...overrides,
  };
  state.pelanggan.set(pelanggan.idPelanggan, pelanggan);
  return pelanggan;
}

describe('kasbonService', () => {
  beforeEach(() => {
    state.pelanggan.clear();
    state.transaksi.clear();
    state.syncQueue.length = 0;
    state.sessionMeta.clear();
  });

  it('records transactions, recalculates saldo, supports delete and undo restore', async () => {
    const pelanggan = seedPelanggan({
      idWarung: 'warung-1',
      nama: 'Pelanggan 2',
    });

    const utangRes = await catatTransaksi({
      idWarung: 'warung-1',
      idPelanggan: pelanggan.idPelanggan,
      tipe: 'utang',
      nominal: 80_000,
      catatanBarang: 'Barang A, Barang B',
      tanggal: '2026-12-05T10:00:00.000Z',
    });

    expect(utangRes.transaksi.idTransaksi).toMatch(UUID_REGEX);
    expect(utangRes.pelanggan.totalUtang).toBe(80_000);
    expect(utangRes.pelanggan.sisaUtang).toBe(80_000);
    expect(utangRes.pelanggan.status).toBe('belum_lunas');

    const bayarRes = await catatTransaksi({
      idWarung: 'warung-1',
      idPelanggan: pelanggan.idPelanggan,
      tipe: 'bayar',
      nominal: 30_000,
      catatanBarang: 'Pembayaran tunai',
      tanggal: '2026-12-05T12:00:00.000Z',
    });

    expect(bayarRes.pelanggan.totalBayar).toBe(30_000);
    expect(bayarRes.pelanggan.sisaUtang).toBe(50_000);
    expect(bayarRes.pelanggan.status).toBe('belum_lunas');

    const deletedRes = await hapusTransaksi(bayarRes.transaksi.idTransaksi);
    expect(deletedRes.pelanggan.totalBayar).toBe(0);
    expect(deletedRes.pelanggan.sisaUtang).toBe(80_000);
    expect(state.transaksi.has(bayarRes.transaksi.idTransaksi)).toBe(false);

    const restoredRes = await pulihkanTransaksi(deletedRes.deleted);
    expect(restoredRes.pelanggan.totalBayar).toBe(30_000);
    expect(restoredRes.pelanggan.sisaUtang).toBe(50_000);
    expect(state.transaksi.has(bayarRes.transaksi.idTransaksi)).toBe(true);
  });

  it('throws without leaving orphan transaction when pulihkanTransaksi runs after customer deletion', async () => {
    const pelanggan = seedPelanggan({
      idWarung: 'warung-1',
      nama: 'Pelanggan Sementara',
    });

    const txRes = await catatTransaksi({
      idWarung: 'warung-1',
      idPelanggan: pelanggan.idPelanggan,
      tipe: 'utang',
      nominal: 45_000,
      catatanBarang: 'Barang Uji',
      tanggal: '2026-12-05T12:00:00.000Z',
    });

    const deleted = await hapusTransaksi(txRes.transaksi.idTransaksi);
    await hapusPelanggan(pelanggan.idPelanggan);

    await expect(pulihkanTransaksi(deleted.deleted)).rejects.toThrow(
      'Pelanggan tidak ditemukan.',
    );
    expect(state.transaksi.has(deleted.deleted.idTransaksi)).toBe(false);
  });

  it('cleans queued warung rename entries when bersihkanAntreanNamaWarung is called', async () => {
    await ubahNamaWarungLokal('warung-1', 'Warung Offline A');
    await ubahNamaWarungLokal('warung-1', 'Warung Offline B');

    const warungItemsBefore = state.syncQueue.filter(
      (item) => item.entityType === 'warung' && item.entityId === 'warung-1',
    );
    expect(warungItemsBefore).toHaveLength(1);

    await bersihkanAntreanNamaWarung('warung-1');
    const warungItemsAfter = state.syncQueue.filter(
      (item) => item.entityType === 'warung' && item.entityId === 'warung-1',
    );
    expect(warungItemsAfter).toHaveLength(0);
  });

  it('validates input edge cases (empty names, zero nominal, missing records)', async () => {
    const existing = seedPelanggan({ idWarung: 'w', nama: 'Pelanggan Valid' });
    await expect(editPelanggan(existing.idPelanggan, { nama: '   ' })).rejects.toThrow(
      'Nama pelanggan wajib diisi.',
    );
    await expect(editPelanggan('tidak-ada', { nama: 'Baru' })).rejects.toThrow(
      'Pelanggan tidak ditemukan.',
    );
    await expect(
      catatTransaksi({
        idWarung: 'w',
        idPelanggan: 'tidak-ada',
        tipe: 'utang',
        nominal: 1_000,
        catatanBarang: 'x',
        tanggal: '2026-12-05T12:00:00.000Z',
      }),
    ).rejects.toThrow('Pelanggan tidak ditemukan.');
    await expect(
      editTransaksi('tidak-ada', {
        nominal: 1_000,
        catatanBarang: 'x',
        tanggal: '2026-12-05T12:00:00.000Z',
      }),
    ).rejects.toThrow('Transaksi tidak ditemukan.');
    await expect(hapusTransaksi('tidak-ada')).rejects.toThrow('Transaksi tidak ditemukan.');
    await expect(ubahNamaWarungLokal('w', '  ')).rejects.toThrow('Nama warung wajib diisi.');
    expect(state.syncQueue).toHaveLength(0);
  });

  it('rejects non-positive nominal and does not queue anything', async () => {
    const pelanggan = seedPelanggan({ idWarung: 'w', nama: 'Pelanggan Nominal' });
    const queueBefore = state.syncQueue.length;
    for (const nominal of [0, -500]) {
      await expect(
        catatTransaksi({
          idWarung: 'w',
          idPelanggan: pelanggan.idPelanggan,
          tipe: 'utang',
          nominal,
          catatanBarang: 'x',
          tanggal: '2026-12-05T12:00:00.000Z',
        }),
      ).rejects.toThrow('Nominal harus lebih dari Rp 0.');
    }
    expect(state.syncQueue).toHaveLength(queueBefore);
  });

  it('trims and truncates pelanggan name and catatan', async () => {
    const created = await catatKasbonPelangganBaru({
      idWarung: 'w',
      namaPelanggan: '  ' + 'A'.repeat(200) + '  ',
      catatanPelanggan: 'B'.repeat(900),
      nominal: 10_000,
      catatanBarang: 'Tes',
      tanggal: '2026-12-05T12:00:00.000Z',
    });
    expect(created.pelanggan.nama).toHaveLength(120);
    expect(created.pelanggan.catatan).toHaveLength(500);

    const edited = await editPelanggan(created.pelanggan.idPelanggan, { nama: '  Nama Baru  ' });
    expect(edited.nama).toBe('Nama Baru');
    expect(edited.catatan).toHaveLength(500);
    expect(edited.syncStatus).toBe('pending');
  });

  it('flips status to lunas when payments cover the debt and recalculates after edit', async () => {
    const pelanggan = seedPelanggan({ idWarung: 'w', nama: 'Pelanggan Lunas' });
    await catatTransaksi({
      idWarung: 'w',
      idPelanggan: pelanggan.idPelanggan,
      tipe: 'utang',
      nominal: 50_000,
      catatanBarang: 'Barang',
      tanggal: '2026-12-05T10:00:00.000Z',
    });
    const bayar = await catatTransaksi({
      idWarung: 'w',
      idPelanggan: pelanggan.idPelanggan,
      tipe: 'bayar',
      nominal: 50_000,
      catatanBarang: 'Lunas',
      tanggal: '2026-12-06T10:00:00.000Z',
    });
    expect(bayar.pelanggan.status).toBe('lunas');
    expect(bayar.pelanggan.sisaUtang).toBe(0);

    const edited = await editTransaksi(bayar.transaksi.idTransaksi, {
      nominal: 20_000,
      catatanBarang: 'Cicil',
      tanggal: '2026-12-06T10:00:00.000Z',
    });
    expect(edited.pelanggan.status).toBe('belum_lunas');
    expect(edited.pelanggan.sisaUtang).toBe(30_000);
  });

  it('records itemized utang, updates items, clears items with null, and preserves items on restore', async () => {
    const pelanggan = seedPelanggan({ idWarung: 'w', nama: 'Pelanggan Barang' });

    const created = await catatTransaksi({
      idWarung: 'w',
      idPelanggan: pelanggan.idPelanggan,
      tipe: 'utang',
      nominal: 0,
      catatanBarang: '',
      items: [
        { nama: 'Barang A', qty: 2, harga: 5_000 },
        { nama: 'Barang B', qty: 1, harga: 15_000 },
      ],
      tanggal: '2026-12-05T12:00:00.000Z',
    });

    expect(created.transaksi.nominal).toBe(25_000);
    expect(created.transaksi.catatanBarang).toBe('Barang A ×2, Barang B');
    expect(created.transaksi.items).toEqual([
      { nama: 'Barang A', qty: 2, harga: 5_000 },
      { nama: 'Barang B', qty: 1, harga: 15_000 },
    ]);
    expect(created.pelanggan.sisaUtang).toBe(25_000);

    const updatedItemsRes = await editTransaksi(created.transaksi.idTransaksi, {
      nominal: 0,
      catatanBarang: '',
      items: [{ nama: 'Barang A', qty: 3, harga: 6_000 }],
      tanggal: '2026-12-05T12:00:00.000Z',
    });
    expect(updatedItemsRes.transaksi.nominal).toBe(18_000);
    expect(updatedItemsRes.transaksi.items).toEqual([
      { nama: 'Barang A', qty: 3, harga: 6_000 },
    ]);
    expect(updatedItemsRes.pelanggan.sisaUtang).toBe(18_000);

    const deleted = await hapusTransaksi(created.transaksi.idTransaksi);
    expect(deleted.deleted.items).toEqual([{ nama: 'Barang A', qty: 3, harga: 6_000 }]);

    const restored = await pulihkanTransaksi(deleted.deleted);
    expect(restored.transaksi.items).toEqual([{ nama: 'Barang A', qty: 3, harga: 6_000 }]);
    expect(restored.pelanggan.sisaUtang).toBe(18_000);

    const clearedItemsRes = await editTransaksi(created.transaksi.idTransaksi, {
      nominal: 30_000,
      catatanBarang: 'Kasbon bulat',
      items: null,
      tanggal: '2026-12-05T12:00:00.000Z',
    });
    expect(clearedItemsRes.transaksi.nominal).toBe(30_000);
    expect(clearedItemsRes.transaksi.items).toBeUndefined();
    expect('items' in clearedItemsRes.transaksi).toBe(false);
    expect(clearedItemsRes.pelanggan.sisaUtang).toBe(30_000);
  });

  it('atomically creates pelanggan and first kasbon transaction via catatKasbonPelangganBaru', async () => {
    const directRes = await catatKasbonPelangganBaru({
      idWarung: 'warung-1',
      namaPelanggan: 'Pelanggan Atomic',
      catatanPelanggan: 'Depan pos',
      nominal: 45_000,
      catatanBarang: 'Beras 3kg',
      tanggal: '2026-12-06T12:00:00.000Z',
    });

    expect(directRes.pelanggan.idPelanggan).toMatch(UUID_REGEX);
    expect(directRes.transaksi.idTransaksi).toMatch(UUID_REGEX);
    expect(directRes.pelanggan.nama).toBe('Pelanggan Atomic');
    expect(directRes.pelanggan.catatan).toBe('Depan pos');
    expect(directRes.pelanggan.totalUtang).toBe(45_000);
    expect(directRes.pelanggan.sisaUtang).toBe(45_000);
    expect(directRes.pelanggan.status).toBe('belum_lunas');
    expect(directRes.pelanggan.lastDate).toBe('2026-12-06T12:00:00.000Z');
    expect(directRes.pelanggan.syncStatus).toBe('pending');
    expect(directRes.transaksi.syncStatus).toBe('pending');
    expect(state.pelanggan.get(directRes.pelanggan.idPelanggan)).toEqual(directRes.pelanggan);
    expect(state.transaksi.get(directRes.transaksi.idTransaksi)).toEqual(directRes.transaksi);
    expect(state.syncQueue.map((item) => item.entityType)).toEqual(['pelanggan', 'transaksi']);

    const itemizedRes = await catatKasbonPelangganBaru({
      idWarung: 'warung-1',
      namaPelanggan: 'Pelanggan Rincian',
      nominal: 0,
      catatanBarang: '',
      items: [
        { nama: 'Gula', qty: 2, harga: 15_000 },
        { nama: 'Kopi', qty: 1, harga: 10_000 },
      ],
      tanggal: '2026-12-06T12:00:00.000Z',
    });

    expect(itemizedRes.transaksi.nominal).toBe(40_000);
    expect(itemizedRes.transaksi.catatanBarang).toBe('Gula ×2, Kopi');
    expect(itemizedRes.pelanggan.sisaUtang).toBe(40_000);
  });

  it('does not create orphan pelanggan or sync items when catatKasbonPelangganBaru fails validation', async () => {
    await expect(
      catatKasbonPelangganBaru({
        idWarung: 'warung-1',
        namaPelanggan: '   ',
        nominal: 20_000,
        catatanBarang: 'Mie',
        tanggal: '2026-12-06T12:00:00.000Z',
      }),
    ).rejects.toThrow('Nama pelanggan wajib diisi.');

    await expect(
      catatKasbonPelangganBaru({
        idWarung: 'warung-1',
        namaPelanggan: 'Pelanggan Valid',
        nominal: 0,
        catatanBarang: 'Mie',
        tanggal: '2026-12-06T12:00:00.000Z',
      }),
    ).rejects.toThrow('Nominal harus lebih dari Rp 0.');

    expect(state.pelanggan.size).toBe(0);
    expect(state.transaksi.size).toBe(0);
    expect(state.syncQueue).toHaveLength(0);
  });

  it('supports nomorWa, jatuhTempo, denda rules, aturTenggatPelanggan, and bebaskanDendaPelanggan', async () => {
    const created = await catatKasbonPelangganBaru({
      idWarung: 'warung-1',
      namaPelanggan: 'Pelanggan Tenggat',
      nomorWa: '0812-3456-7890',
      nominal: 100_000,
      catatanBarang: 'Beras 10kg',
      tanggal: '2026-12-01T12:00:00.000Z',
      jatuhTempo: '2026-12-08',
      dendaNominal: 10_000,
      dendaSkema: 'bulanan',
      dendaKeterangan: 'Denda beras',
    });

    expect(created.pelanggan.nomorWa).toBe('6281234567890');
    expect(created.pelanggan.jatuhTempo).toBe('2026-12-08');
    expect(created.pelanggan.dendaNominal).toBe(10_000);
    expect(created.pelanggan.dendaSkema).toBe('bulanan');
    expect(created.pelanggan.dendaKeterangan).toBe('Denda beras');
    expect(created.pelanggan.dendaDibebaskan).toBe(false);

    const bebas = await bebaskanDendaPelanggan(created.pelanggan.idPelanggan, true);
    expect(bebas.dendaDibebaskan).toBe(true);

    const updatedTenggat = await aturTenggatPelanggan(created.pelanggan.idPelanggan, {
      jatuhTempo: '2026-12-15',
      dendaNominal: 5_000,
      dendaSkema: 'harian',
      dendaKeterangan: 'Denda harian',
    });
    expect(updatedTenggat.jatuhTempo).toBe('2026-12-15');
    expect(updatedTenggat.dendaNominal).toBe(5_000);
    expect(updatedTenggat.dendaSkema).toBe('harian');
    expect(updatedTenggat.dendaDibebaskan).toBe(false);
  });

  it('records buktiBayarDataUrl and atomic isDenda transaction on settlement across cycles', async () => {
    const created = await catatKasbonPelangganBaru({
      idWarung: 'warung-1',
      namaPelanggan: 'Pelanggan Denda',
      nominal: 100_000,
      catatanBarang: 'Beras',
      tanggal: '2026-12-01T12:00:00.000Z',
      jatuhTempo: '2026-12-05',
      dendaNominal: 10_000,
      dendaSkema: 'sekali',
    });

    const sampleProof = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
    const settled = await catatTransaksi({
      idWarung: 'warung-1',
      idPelanggan: created.pelanggan.idPelanggan,
      tipe: 'bayar',
      nominal: 110_000,
      catatanBarang: 'Bayar lunas + denda',
      tanggal: '2026-12-10T12:00:00.000Z',
      buktiBayarDataUrl: sampleProof,
      buktiBayarSizeBytes: 512,
      dendaNominalDibayar: 10_000,
      dendaKeterangan: 'Denda keterlambatan',
    });

    expect(settled.dendaTransaksi?.isDenda).toBe(true);
    expect(settled.dendaTransaksi?.tipe).toBe('utang');
    expect(settled.dendaTransaksi?.nominal).toBe(10_000);
    expect(settled.transaksi.buktiBayarDataUrl).toBe(sampleProof);
    expect(settled.transaksi.buktiBayarSizeBytes).toBe(512);
    expect(settled.pelanggan.totalUtang).toBe(110_000);
    expect(settled.pelanggan.totalBayar).toBe(110_000);
    expect(settled.pelanggan.sisaUtang).toBe(0);
    expect(settled.pelanggan.status).toBe('lunas');
    expect(settled.pelanggan.jatuhTempo).toBeUndefined();

    // Siklus kasbon baru berikutnya harus tetap akurat Rp 50.000 (tidak terpotong denda)
    const nextCycle = await catatTransaksi({
      idWarung: 'warung-1',
      idPelanggan: created.pelanggan.idPelanggan,
      tipe: 'utang',
      nominal: 50_000,
      catatanBarang: 'Kasbon siklus baru',
      tanggal: '2026-12-15T12:00:00.000Z',
    });
    expect(nextCycle.pelanggan.sisaUtang).toBe(50_000);

    // Edit transaksi bayar untuk menghapus bukti foto
    const edited = await editTransaksi(settled.transaksi.idTransaksi, {
      nominal: 110_000,
      catatanBarang: 'Bayar tanpa foto',
      tanggal: '2026-12-10T12:00:00.000Z',
      buktiBayarDataUrl: null,
    });
    expect(edited.transaksi.buktiBayarDataUrl).toBeUndefined();
  });

  it('maintains Pelanggan.lastNote automatically across create, bayar, edit, and delete', async () => {
    const created = await catatKasbonPelangganBaru({
      idWarung: 'warung-1',
      namaPelanggan: 'Pelanggan Note',
      nominal: 25_000,
      catatanBarang: 'Kopi & Gula',
      tanggal: '2026-12-10T10:00:00.000Z',
    });
    expect(created.pelanggan.lastNote).toBe('Kopi & Gula');

    const paid = await catatTransaksi({
      idWarung: 'warung-1',
      idPelanggan: created.pelanggan.idPelanggan,
      tipe: 'bayar',
      nominal: 10_000,
      catatanBarang: 'Cicil transfer',
      tanggal: '2026-12-11T10:00:00.000Z',
    });
    expect(paid.pelanggan.lastNote).toBe('Bayar · Cicil transfer');

    const deletedLatest = await hapusTransaksi(paid.transaksi.idTransaksi);
    expect(deletedLatest.pelanggan.lastNote).toBe('Kopi & Gula');

    const deletedAll = await hapusTransaksi(created.transaksi.idTransaksi);
    expect(deletedAll.pelanggan.lastNote).toBeUndefined();
  });
});

