import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SESSION_META_KEYS,
  clearWarungLocalData,
  expireWarungSession,
  localDb,
} from './localDb';

describe('localDb session protection', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('preserves offline pelanggan, transaksi, and syncQueue when expireWarungSession runs with queued items', async () => {
    const metaStore = new Map<string, { key: string; value: string }>([
      [
        SESSION_META_KEYS.WARUNG_SESSION,
        {
          key: SESSION_META_KEYS.WARUNG_SESSION,
          value: JSON.stringify({
            idWarung: 'warung-1',
            namaWarung: 'Warung Maju',
            loggedInAt: '2026-12-06T08:00:00.000Z',
          }),
        },
      ],
      [
        SESSION_META_KEYS.LAST_SYNCED_AT,
        { key: SESSION_META_KEYS.LAST_SYNCED_AT, value: '2026-12-06T07:00:00.000Z' },
      ],
    ]);

    const pelangganClear = vi.fn(async () => undefined);
    const transaksiClear = vi.fn(async () => undefined);
    const syncQueueClear = vi.fn(async () => undefined);

    vi.spyOn(localDb, 'transaction').mockImplementation((async (
      _mode: unknown,
      _tables: unknown,
      fn: () => Promise<unknown>,
    ) => fn()) as never);
    vi.spyOn(localDb.pelanggan, 'clear').mockImplementation(pelangganClear as never);
    vi.spyOn(localDb.transaksi, 'clear').mockImplementation(transaksiClear as never);
    vi.spyOn(localDb.syncQueue, 'clear').mockImplementation(syncQueueClear as never);
    vi.spyOn(localDb.syncQueue, 'count').mockResolvedValue(2 as never);
    vi.spyOn(localDb.sessionMeta, 'get').mockImplementation(
      (async (key: string) => metaStore.get(key)) as never,
    );
    vi.spyOn(localDb.sessionMeta, 'put').mockImplementation((async (entry: {
      key: string;
      value: string;
    }) => {
      metaStore.set(entry.key, entry);
      return entry.key;
    }) as never);
    vi.spyOn(localDb.sessionMeta, 'delete').mockImplementation((async (key: string) => {
      metaStore.delete(key);
    }) as never);

    const result = await expireWarungSession();

    expect(result).toEqual({ preservedOfflineData: true, pendingCount: 2 });
    expect(pelangganClear).not.toHaveBeenCalled();
    expect(transaksiClear).not.toHaveBeenCalled();
    expect(syncQueueClear).not.toHaveBeenCalled();
    expect(metaStore.has(SESSION_META_KEYS.WARUNG_SESSION)).toBe(false);
    expect(metaStore.get(SESSION_META_KEYS.LOCAL_DATA_OWNER_ID)?.value).toBe('warung-1');
    expect(metaStore.get(SESSION_META_KEYS.LAST_SYNCED_AT)?.value).toBe(
      '2026-12-06T07:00:00.000Z',
    );
  });

  it('clears all local tables when expireWarungSession runs with an empty queue and when clearWarungLocalData runs', async () => {
    const metaStore = new Map<string, { key: string; value: string }>([
      [
        SESSION_META_KEYS.LOCAL_DATA_OWNER_ID,
        { key: SESSION_META_KEYS.LOCAL_DATA_OWNER_ID, value: 'warung-1' },
      ],
      [SESSION_META_KEYS.WARUNG_SESSION, { key: SESSION_META_KEYS.WARUNG_SESSION, value: '{}' }],
    ]);

    const pelangganClear = vi.fn(async () => undefined);
    const transaksiClear = vi.fn(async () => undefined);
    const syncQueueClear = vi.fn(async () => undefined);

    vi.spyOn(localDb, 'transaction').mockImplementation((async (
      _mode: unknown,
      _tables: unknown,
      fn: () => Promise<unknown>,
    ) => fn()) as never);
    vi.spyOn(localDb.pelanggan, 'clear').mockImplementation(pelangganClear as never);
    vi.spyOn(localDb.transaksi, 'clear').mockImplementation(transaksiClear as never);
    vi.spyOn(localDb.syncQueue, 'clear').mockImplementation(syncQueueClear as never);
    vi.spyOn(localDb.syncQueue, 'count').mockResolvedValue(0 as never);
    vi.spyOn(localDb.sessionMeta, 'put').mockImplementation((async (entry: {
      key: string;
      value: string;
    }) => {
      metaStore.set(entry.key, entry);
      return entry.key;
    }) as never);
    vi.spyOn(localDb.sessionMeta, 'delete').mockImplementation((async (key: string) => {
      metaStore.delete(key);
    }) as never);

    const emptyRes = await expireWarungSession();
    expect(emptyRes).toEqual({ preservedOfflineData: false, pendingCount: 0 });
    expect(pelangganClear).toHaveBeenCalledTimes(1);
    expect(transaksiClear).toHaveBeenCalledTimes(1);
    expect(syncQueueClear).toHaveBeenCalledTimes(1);
    expect(metaStore.has(SESSION_META_KEYS.LOCAL_DATA_OWNER_ID)).toBe(false);

    await clearWarungLocalData({ markPendingLogout: true });
    expect(pelangganClear).toHaveBeenCalledTimes(2);
    expect(metaStore.get(SESSION_META_KEYS.PENDING_LOGOUT)?.value).toBe('1');
  });
});
