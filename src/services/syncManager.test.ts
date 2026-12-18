import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Pelanggan, SyncQueueItem, Transaksi } from '../types/domain';

interface MockState {
  pelanggan: Map<string, Pelanggan>;
  transaksi: Map<string, Transaksi>;
  syncQueue: Map<number, SyncQueueItem>;
  sessionMeta: Map<string, { key: string; value: string }>;
  nextQueueId: number;
}

const mockState: MockState = {
  pelanggan: new Map(),
  transaksi: new Map(),
  syncQueue: new Map(),
  sessionMeta: new Map(),
  nextQueueId: 1,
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
        update: vi.fn(async (id: string, changes: Partial<Pelanggan>) => {
          const current = mockState.pelanggan.get(id);
          if (!current) return 0;
          mockState.pelanggan.set(id, { ...current, ...changes });
          return 1;
        }),
        bulkPut: vi.fn(async (items: Pelanggan[]) => {
          for (const item of items) {
            mockState.pelanggan.set(item.idPelanggan, item);
          }
        }),
        bulkDelete: vi.fn(async (ids: string[]) => {
          for (const id of ids) {
            mockState.pelanggan.delete(id);
          }
        }),
        where: vi.fn((field: keyof Pelanggan) => ({
          equals: (value: string) => ({
            toArray: async () =>
              Array.from(mockState.pelanggan.values()).filter((p) => p[field] === value),
          }),
        })),
      },
      transaksi: {
        update: vi.fn(async (id: string, changes: Partial<Transaksi>) => {
          const current = mockState.transaksi.get(id);
          if (!current) return 0;
          mockState.transaksi.set(id, { ...current, ...changes });
          return 1;
        }),
        bulkPut: vi.fn(async (items: Transaksi[]) => {
          for (const item of items) {
            mockState.transaksi.set(item.idTransaksi, item);
          }
        }),
        bulkDelete: vi.fn(async (ids: string[]) => {
          for (const id of ids) {
            mockState.transaksi.delete(id);
          }
        }),
        where: vi.fn((field: keyof Transaksi) => ({
          equals: (value: string) => ({
            toArray: async () =>
              Array.from(mockState.transaksi.values()).filter((t) => t[field] === value),
          }),
        })),
      },
      syncQueue: {
        add: vi.fn(async (item: SyncQueueItem) => {
          const id = mockState.nextQueueId++;
          mockState.syncQueue.set(id, { ...item, id });
          return id;
        }),
        orderBy: vi.fn((field: keyof SyncQueueItem) => ({
          toArray: async () =>
            Array.from(mockState.syncQueue.values()).sort((a, b) => {
              if (field === 'id') {
                return (a.id ?? 0) - (b.id ?? 0);
              }
              return a.createdAt.localeCompare(b.createdAt);
            }),
        })),
        bulkDelete: vi.fn(async (ids: number[]) => {
          for (const id of ids) {
            mockState.syncQueue.delete(id);
          }
        }),
        delete: vi.fn(async (id: number) => {
          mockState.syncQueue.delete(id);
        }),
        get: vi.fn(async (id: number) => mockState.syncQueue.get(id)),
        update: vi.fn(async (id: number, changes: Partial<SyncQueueItem>) => {
          const current = mockState.syncQueue.get(id);
          if (!current) return 0;
          mockState.syncQueue.set(id, { ...current, ...changes });
          return 1;
        }),
      },
      sessionMeta: {
        get: vi.fn(async (key: string) => mockState.sessionMeta.get(key)),
        put: vi.fn(async (entry: { key: string; value: string }) => {
          mockState.sessionMeta.set(entry.key, entry);
          return entry.key;
        }),
      },
    },
  };
});

import { MAX_SYNC_ATTEMPTS, SyncManager, isQueueItemRetryable } from './syncManager';

describe('SyncManager', () => {
  beforeEach(() => {
    mockState.pelanggan.clear();
    mockState.transaksi.clear();
    mockState.syncQueue.clear();
    mockState.sessionMeta.clear();
    mockState.nextQueueId = 1;
    vi.restoreAllMocks();
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: true },
      configurable: true,
    });
  });

  it('marks synced records as synced and saves lastSyncedAt after sinkronKeCloud succeeds', async () => {
    const p1: Pelanggan = {
      idPelanggan: 'p-1',
      idWarung: 'w-1',
      nama: 'Pelanggan 1',
      catatan: '',
      totalUtang: 50_000,
      totalBayar: 0,
      sisaUtang: 50_000,
      status: 'belum_lunas',
      lastDate: '2026-12-05T08:00:00.000Z',
      createdAt: '2026-12-05T08:00:00.000Z',
      updatedAt: '2026-12-05T08:00:00.000Z',
      syncStatus: 'pending',
    };
    const t1: Transaksi = {
      idTransaksi: 't-1',
      idPelanggan: 'p-1',
      idWarung: 'w-1',
      tipe: 'utang',
      nominal: 50_000,
      catatanBarang: 'Barang A',
      tanggal: '2026-12-05T08:00:00.000Z',
      createdAt: '2026-12-05T08:00:00.000Z',
      updatedAt: '2026-12-05T08:00:00.000Z',
      syncStatus: 'pending',
    };
    mockState.pelanggan.set(p1.idPelanggan, p1);
    mockState.transaksi.set(t1.idTransaksi, t1);

    const manager = new SyncManager();
    const q1 = await manager.simpanLokal({
      entityType: 'pelanggan',
      entityId: 'p-1',
      action: 'upsert',
      payload: { idPelanggan: 'p-1' },
    });
    const q2 = await manager.simpanLokal({
      entityType: 'transaksi',
      entityId: 't-1',
      action: 'upsert',
      payload: { idTransaksi: 't-1' },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            syncedIds: [q1, q2],
            syncedAt: '2026-12-05T09:00:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const result = await manager.sinkronKeCloud();

    expect(result).toEqual({
      syncedCount: 2,
      failedCount: 0,
      skippedOffline: false,
      lastSyncedAt: '2026-12-05T09:00:00.000Z',
    });
    expect(mockState.syncQueue.size).toBe(0);
    expect(mockState.pelanggan.get('p-1')?.syncStatus).toBe('synced');
    expect(mockState.transaksi.get('t-1')?.syncStatus).toBe('synced');
    expect(await manager.getLastSyncedAt()).toBe('2026-12-05T09:00:00.000Z');
  });

  it('pulls cloud data without overwriting locally queued pending pelanggan', async () => {
    const localPending: Pelanggan = {
      idPelanggan: 'p-pending',
      idWarung: 'w-1',
      nama: 'Versi Lokal',
      catatan: '',
      totalUtang: 25_000,
      totalBayar: 0,
      sisaUtang: 25_000,
      status: 'belum_lunas',
      lastDate: '2026-12-05T10:00:00.000Z',
      createdAt: '2026-12-05T10:00:00.000Z',
      updatedAt: '2026-12-05T10:00:00.000Z',
      syncStatus: 'pending',
    };
    mockState.pelanggan.set(localPending.idPelanggan, localPending);

    const manager = new SyncManager();
    await manager.simpanLokal({
      entityType: 'pelanggan',
      entityId: 'p-pending',
      action: 'upsert',
      payload: { idPelanggan: 'p-pending', nama: 'Versi Lokal' },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            warung: { idWarung: 'w-1', namaWarung: 'Nama Warung' },
            pelanggan: [
              {
                ...localPending,
                nama: 'Versi Cloud Lama',
              },
              {
                idPelanggan: 'p-cloud',
                idWarung: 'w-1',
                nama: 'Pelanggan 2',
                catatan: '',
                totalUtang: 0,
                totalBayar: 0,
                sisaUtang: 0,
                status: 'lunas',
                lastDate: '2026-12-05T07:00:00.000Z',
                createdAt: '2026-12-05T07:00:00.000Z',
                updatedAt: '2026-12-05T07:00:00.000Z',
              },
            ],
            transaksi: [],
            syncedAt: '2026-12-05T10:05:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const pullResult = await manager.pullDariCloud();

    expect(pullResult.success).toBe(true);
    expect(mockState.pelanggan.get('p-pending')?.nama).toBe('Versi Lokal');
    expect(mockState.pelanggan.get('p-pending')?.syncStatus).toBe('pending');
    expect(mockState.pelanggan.get('p-cloud')?.nama).toBe('Pelanggan 2');
    expect(mockState.pelanggan.get('p-cloud')?.syncStatus).toBe('synced');
  });

  it('chunks >200 items, preserves FIFO order by id, and does not wipe queue when syncedIds is missing', async () => {
    const manager = new SyncManager();
    for (let i = 0; i < 205; i += 1) {
      await manager.simpanLokal({
        entityType: 'pelanggan',
        entityId: `p-${i}`,
        action: 'upsert',
        payload: { idPelanggan: `p-${i}`, nama: `Pelanggan ${i}` },
      });
    }
    // Simulasi jam mundur pada item kedua terakhir agar teruji urutan tetap mengikuti id
    const lastItem = mockState.syncQueue.get(205);
    if (lastItem) {
      mockState.syncQueue.set(205, {
        ...lastItem,
        createdAt: '2020-01-01T00:00:00.000Z',
      });
    }

    const batchSizes: number[] = [];
    const lastBatchLastEntityIds: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as { items: SyncQueueItem[] };
        batchSizes.push(parsed.items.length);
        lastBatchLastEntityIds.push(parsed.items[parsed.items.length - 1]?.entityId ?? '');
        return new Response(
          JSON.stringify({
            syncedIds: parsed.items.map((item) => item.id),
            syncedAt: '2026-12-05T11:00:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    const chunkResult = await manager.sinkronKeCloud();
    expect(batchSizes).toEqual([200, 5]);
    expect(lastBatchLastEntityIds[1]).toBe('p-204');
    expect(chunkResult.syncedCount).toBe(205);
    expect(mockState.syncQueue.size).toBe(0);

    // Uji respons 200 tanpa array syncedIds tidak menghapus antrean
    await manager.simpanLokal({
      entityType: 'pelanggan',
      entityId: 'p-safe',
      action: 'upsert',
      payload: { idPelanggan: 'p-safe', nama: 'Aman' },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ syncedAt: '2026-12-05T11:05:00.000Z' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    const malformedResult = await manager.sinkronKeCloud();
    expect(malformedResult.syncedCount).toBe(0);
    expect(malformedResult.failedCount).toBe(1);
    expect(mockState.syncQueue.size).toBe(1);
  });

  it('returns HTTP 401 error and serializes pullDariCloud after in-flight sinkronKeCloud', async () => {
    const manager = new SyncManager();
    await manager.simpanLokal({
      entityType: 'pelanggan',
      entityId: 'p-1',
      action: 'upsert',
      payload: { idPelanggan: 'p-1', nama: 'Pelanggan 1' },
    });

    const callOrder: string[] = [];
    let markPostStarted!: () => void;
    const postStarted = new Promise<void>((resolve) => {
      markPostStarted = resolve;
    });
    let releasePush!: () => void;
    const pushGate = new Promise<void>((resolve) => {
      releasePush = resolve;
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET';
        callOrder.push(`${method}:start`);
        if (method === 'POST') {
          markPostStarted();
          await pushGate;
          callOrder.push('POST:end');
          return new Response(JSON.stringify({ error: 'Sesi tidak aktif.' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        callOrder.push('GET:end');
        return new Response(
          JSON.stringify({
            warung: { idWarung: 'w-1', namaWarung: 'Warung' },
            pelanggan: [],
            transaksi: [],
            syncedAt: '2026-12-05T12:00:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    const pushPromise = manager.sinkronKeCloud();
    const pullPromise = manager.pullDariCloud();
    await postStarted;
    expect(callOrder).toEqual(['POST:start']);

    releasePush();
    const [pushRes, pullRes] = await Promise.all([pushPromise, pullPromise]);

    expect(pushRes.error).toBe('HTTP 401');
    expect(pullRes.success).toBe(true);
    expect(callOrder).toEqual(['POST:start', 'POST:end', 'GET:start', 'GET:end']);
  });

  it('marks permanent failures (warung_name_conflict / invalid_payload), caps MAX_SYNC_ATTEMPTS, skips non-retryable fetches, and supports discard/retry', async () => {
    const p1: Pelanggan = {
      idPelanggan: 'p-bad',
      idWarung: 'w-1',
      nama: 'Pelanggan Bermasalah',
      catatan: '',
      totalUtang: 10_000,
      totalBayar: 0,
      sisaUtang: 10_000,
      status: 'belum_lunas',
      lastDate: '2026-12-06T08:00:00.000Z',
      createdAt: '2026-12-06T08:00:00.000Z',
      updatedAt: '2026-12-06T08:00:00.000Z',
      syncStatus: 'pending',
    };
    mockState.pelanggan.set(p1.idPelanggan, p1);

    const manager = new SyncManager();
    const qWarung = (await manager.simpanLokal({
      entityType: 'warung',
      entityId: 'w-1',
      action: 'upsert',
      payload: { namaWarung: 'Nama Sudah Dipakai' },
    })) as number;
    const qPelanggan = (await manager.simpanLokal({
      entityType: 'pelanggan',
      entityId: 'p-bad',
      action: 'upsert',
      payload: { idPelanggan: 'p-bad' },
    })) as number;

    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          syncedIds: [],
          failedIds: [qWarung, qPelanggan],
          failedItems: [
            {
              id: qWarung,
              reason: 'warung_name_conflict',
              message: 'Nama warung sudah digunakan akun lain.',
              permanent: true,
            },
            {
              id: qPelanggan,
              reason: 'server_error',
              message: 'Gangguan sementara',
              permanent: false,
            },
          ],
          syncedAt: '2026-12-06T09:00:00.000Z',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    // Percobaan 1: warung langsung permanentFailure, pelanggan masih retryable
    const res1 = await manager.sinkronKeCloud();
    expect(res1.permanentFailedCount).toBe(1);
    expect(mockState.syncQueue.get(qWarung)?.permanentFailure).toBe(true);
    expect(mockState.syncQueue.get(qWarung)?.failureReason).toBe('warung_name_conflict');
    expect(isQueueItemRetryable(mockState.syncQueue.get(qWarung) as SyncQueueItem)).toBe(false);
    expect(isQueueItemRetryable(mockState.syncQueue.get(qPelanggan) as SyncQueueItem)).toBe(true);

    // Ulangi sampai qPelanggan mencapai MAX_SYNC_ATTEMPTS
    for (let i = 1; i < MAX_SYNC_ATTEMPTS; i += 1) {
      await manager.sinkronKeCloud();
    }

    expect(mockState.syncQueue.get(qPelanggan)?.attempts).toBe(MAX_SYNC_ATTEMPTS);
    expect(mockState.syncQueue.get(qPelanggan)?.permanentFailure).toBe(true);
    expect(mockState.pelanggan.get('p-bad')?.syncStatus).toBe('failed');

    // Jika tidak ada item retryable tersisa, sinkronKeCloud tidak memanggil fetch lagi
    const callsBeforeSkip = fetchMock.mock.calls.length;
    const skippedRes = await manager.sinkronKeCloud();
    expect(fetchMock.mock.calls.length).toBe(callsBeforeSkip);
    expect(skippedRes.permanentFailedCount).toBe(2);

    // Buang konflik warung, lalu coba ulang item pelanggan yang gagal
    await manager.discardQueueItem(qWarung);
    expect(mockState.syncQueue.has(qWarung)).toBe(false);

    const resetCount = await manager.retryFailedItems();
    expect(resetCount).toBe(1);
    expect(mockState.syncQueue.get(qPelanggan)?.attempts).toBe(0);
    expect(mockState.syncQueue.get(qPelanggan)?.permanentFailure).toBe(false);
    expect(mockState.pelanggan.get('p-bad')?.syncStatus).toBe('pending');
  });

  it('menangani penolakan quota_exceeded dan HTTP 403 account_disabled tanpa menghapus antrean lokal', async () => {
    const manager = new SyncManager();
    vi.stubGlobal('navigator', { onLine: true });

    const qId = (await manager.simpanLokal({
      entityType: 'transaksi',
      entityId: 't-quota',
      action: 'upsert',
      payload: { idTransaksi: 't-quota', idPelanggan: 'p-1', nominal: 10_000 },
    })) as number;

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: 'Akun warung dinonaktifkan oleh Admin.',
            code: 'account_disabled',
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const res403 = await manager.sinkronKeCloud();
    expect(res403.accountDisabled).toBe(true);
    expect(res403.errorCode).toBe('account_disabled');
    expect(res403.error).toContain('dinonaktifkan');
    // Data lokal tetap aman di antrean tanpa menambah attempts
    expect(mockState.syncQueue.get(qId)?.attempts).toBe(0);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            syncedIds: [],
            failedIds: [qId],
            failedItems: [
              {
                id: qId,
                reason: 'quota_exceeded',
                message: 'Kuota foto bukti pembayaran penuh.',
                permanent: true,
              },
            ],
            syncedAt: '2026-12-06T09:00:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const resQuota = await manager.sinkronKeCloud();
    expect(resQuota.quotaExceeded).toBe(true);
    expect(resQuota.error).toBe('Kuota foto bukti pembayaran penuh.');
    expect(mockState.syncQueue.get(qId)?.failureReason).toBe('quota_exceeded');
    expect(mockState.syncQueue.get(qId)?.permanentFailure).toBe(true);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: 'Akun Anda masih menunggu konfirmasi Admin.',
            code: 'account_pending',
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const pull403 = await manager.pullDariCloud();
    expect(pull403.success).toBe(false);
    expect(pull403.accountDisabled).toBe(true);
    expect(pull403.errorCode).toBe('account_pending');
    expect(pull403.error).toContain('menunggu konfirmasi');
  });

  it('coalesces duplicate retryable queue entries for the same entity and splits chunks by byte limit (<= 2 MB)', async () => {
    const manager = new SyncManager();

    // 3x upsert pada pelanggan sama -> ter-coalesce jadi 1 entry terbaru
    await manager.simpanLokal({
      entityType: 'pelanggan',
      entityId: 'p-same',
      action: 'upsert',
      payload: { idPelanggan: 'p-same', nama: 'Versi 1' },
    });
    await manager.simpanLokal({
      entityType: 'pelanggan',
      entityId: 'p-same',
      action: 'upsert',
      payload: { idPelanggan: 'p-same', nama: 'Versi 2' },
    });
    const latestId = await manager.simpanLokal({
      entityType: 'pelanggan',
      entityId: 'p-same',
      action: 'upsert',
      payload: { idPelanggan: 'p-same', nama: 'Versi 3' },
    });

    const queueAfterUpserts = await manager.getAntreanLokal();
    expect(queueAfterUpserts).toHaveLength(1);
    expect(queueAfterUpserts[0].id).toBe(latestId);
    expect(queueAfterUpserts[0].payload.nama).toBe('Versi 3');

    // Delete menyusul upsert pada entitas sama -> menggantikan upsert, tersisa 1 delete
    await manager.simpanLokal({
      entityType: 'pelanggan',
      entityId: 'p-same',
      action: 'delete',
      payload: { idPelanggan: 'p-same' },
    });
    const queueAfterDelete = await manager.getAntreanLokal();
    expect(queueAfterDelete).toHaveLength(1);
    expect(queueAfterDelete[0].action).toBe('delete');

    // Uji byte-aware chunking: 4 item masing-masing ~700 KB (> 2 MB total) harus terpecah > 1 batch
    mockState.syncQueue.clear();
    const largeBlob = 'X'.repeat(700 * 1024);
    for (let i = 0; i < 4; i += 1) {
      await manager.simpanLokal({
        entityType: 'transaksi',
        entityId: `t-big-${i}`,
        action: 'upsert',
        payload: { idTransaksi: `t-big-${i}`, buktiBayarDataUrl: largeBlob },
      });
    }

    const batchCounts: number[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as { items: SyncQueueItem[] };
        batchCounts.push(parsed.items.length);
        return new Response(
          JSON.stringify({
            syncedIds: parsed.items.map((item) => item.id),
            syncedAt: '2026-12-10T11:00:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    const bigSyncRes = await manager.sinkronKeCloud();
    expect(bigSyncRes.syncedCount).toBe(4);
    expect(batchCounts.length).toBeGreaterThanOrEqual(2);
    expect(batchCounts.reduce((sum, n) => sum + n, 0)).toBe(4);
  });

  it('backfills lastNote on pelanggan during pullDariCloud when cloud doc has no lastNote yet', async () => {
    const manager = new SyncManager();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            warung: { idWarung: 'w-1', namaWarung: 'Warung Uji' },
            pelanggan: [
              {
                idPelanggan: 'p-legacy',
                idWarung: 'w-1',
                nama: 'Pelanggan Lama',
                catatan: '',
                totalUtang: 20_000,
                totalBayar: 5_000,
                sisaUtang: 15_000,
                status: 'belum_lunas',
                lastDate: '2026-12-10T12:00:00.000Z',
                createdAt: '2026-12-09T10:00:00.000Z',
                updatedAt: '2026-12-10T12:00:00.000Z',
              },
            ],
            transaksi: [
              {
                idTransaksi: 't-1',
                idPelanggan: 'p-legacy',
                idWarung: 'w-1',
                tipe: 'utang',
                nominal: 20_000,
                catatanBarang: 'Gula 1kg',
                tanggal: '2026-12-09T10:00:00.000Z',
                createdAt: '2026-12-09T10:00:00.000Z',
                updatedAt: '2026-12-09T10:00:00.000Z',
              },
              {
                idTransaksi: 't-2',
                idPelanggan: 'p-legacy',
                idWarung: 'w-1',
                tipe: 'bayar',
                nominal: 5_000,
                catatanBarang: 'Cicil tunai',
                tanggal: '2026-12-10T12:00:00.000Z',
                createdAt: '2026-12-10T12:00:00.000Z',
                updatedAt: '2026-12-10T12:00:00.000Z',
              },
            ],
            syncedAt: '2026-12-10T12:05:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const pullRes = await manager.pullDariCloud();
    expect(pullRes.success).toBe(true);
    expect(mockState.pelanggan.get('p-legacy')?.lastNote).toBe('Bayar · Cicil tunai');
  });
});
