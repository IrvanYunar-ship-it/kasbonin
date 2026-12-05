import { localDb, SESSION_META_KEYS } from '../db/localDb';
import type { SyncPullResponse, SyncPushResponse } from '../types/api';
import type { Pelanggan, SyncQueueItem, Transaksi, WarungSession } from '../types/domain';

export interface SyncResult {
  syncedCount: number;
  failedCount: number;
  skippedOffline: boolean;
  lastSyncedAt?: string;
  error?: string;
}

export interface PullResult {
  success: boolean;
  pelangganCount: number;
  transaksiCount: number;
  skippedOffline: boolean;
  lastSyncedAt?: string;
  error?: string;
}

export interface SyncStatusSnapshot {
  isOnline: boolean;
  isSyncing: boolean;
}

const SYNC_CHUNK_SIZE = 200;

/**
 * Mengelola penyimpanan lokal (IndexedDB) dan sinkronisasi antrean ke Netlify Functions.
 * Selaras dengan class SyncManager pada StarUML.
 */
export class SyncManager {
  private isOnlineState: boolean;
  private activeSyncPromise: Promise<SyncResult> | null = null;
  private activePullPromise: Promise<PullResult> | null = null;
  private statusListeners = new Set<(status: SyncStatusSnapshot) => void>();
  private windowListenersAttached = false;

  constructor() {
    this.isOnlineState = typeof navigator !== 'undefined' ? navigator.onLine : true;
  }

  get isOnline(): boolean {
    return this.isOnlineState;
  }

  get isSyncing(): boolean {
    return this.activeSyncPromise !== null || this.activePullPromise !== null;
  }

  private notifyStatus(): void {
    const snapshot: SyncStatusSnapshot = {
      isOnline: this.isOnlineState,
      isSyncing: this.isSyncing,
    };
    for (const listener of this.statusListeners) {
      listener(snapshot);
    }
  }

  private handleWindowOnline = (): void => {
    this.isOnlineState = true;
    this.notifyStatus();
  };

  private handleWindowOffline = (): void => {
    this.isOnlineState = false;
    this.notifyStatus();
  };

  private attachWindowListeners(): void {
    if (this.windowListenersAttached || typeof window === 'undefined') {
      return;
    }
    window.addEventListener('online', this.handleWindowOnline);
    window.addEventListener('offline', this.handleWindowOffline);
    this.windowListenersAttached = true;
  }

  private detachWindowListenersIfIdle(): void {
    if (
      !this.windowListenersAttached ||
      this.statusListeners.size > 0 ||
      typeof window === 'undefined'
    ) {
      return;
    }
    window.removeEventListener('online', this.handleWindowOnline);
    window.removeEventListener('offline', this.handleWindowOffline);
    this.windowListenersAttached = false;
  }

  subscribeStatus(listener: (status: SyncStatusSnapshot) => void): () => void {
    this.statusListeners.add(listener);
    this.attachWindowListeners();
    listener({
      isOnline: this.isOnlineState,
      isSyncing: this.isSyncing,
    });

    return () => {
      this.statusListeners.delete(listener);
      this.detachWindowListenersIfIdle();
    };
  }

  cekKoneksi(): boolean {
    this.isOnlineState = typeof navigator !== 'undefined' ? navigator.onLine : true;
    return this.isOnlineState;
  }

  async simpanLokal(
    item: Omit<SyncQueueItem, 'id' | 'createdAt' | 'attempts'>,
  ): Promise<number | undefined> {
    const entry: SyncQueueItem = {
      ...item,
      createdAt: new Date().toISOString(),
      attempts: 0,
    };
    return localDb.syncQueue.add(entry);
  }

  async getAntreanLokal(): Promise<SyncQueueItem[]> {
    return localDb.syncQueue.orderBy('id').toArray();
  }

  async getLastSyncedAt(): Promise<string | null> {
    const record = await localDb.sessionMeta.get(SESSION_META_KEYS.LAST_SYNCED_AT);
    return record?.value ?? null;
  }

  async sinkronKeCloud(endpoint = '/api/sync'): Promise<SyncResult> {
    if (!this.cekKoneksi()) {
      return { syncedCount: 0, failedCount: 0, skippedOffline: true };
    }

    if (this.activeSyncPromise) {
      return this.activeSyncPromise;
    }

    this.activeSyncPromise = (async (): Promise<SyncResult> => {
      const queue = await this.getAntreanLokal();
      if (queue.length === 0) {
        return { syncedCount: 0, failedCount: 0, skippedOffline: false };
      }

      let totalSynced = 0;
      let lastSyncedAt: string | undefined;

      try {
        for (let i = 0; i < queue.length; i += SYNC_CHUNK_SIZE) {
          const chunk = queue.slice(i, i + SYNC_CHUNK_SIZE);
          const response = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ items: chunk }),
          });

          if (response.status === 401) {
            return {
              syncedCount: totalSynced,
              failedCount: Math.max(0, queue.length - totalSynced),
              skippedOffline: false,
              ...(lastSyncedAt ? { lastSyncedAt } : {}),
              error: 'HTTP 401',
            };
          }

          if (!response.ok) {
            await Promise.all(
              chunk.map((item) =>
                item.id !== undefined
                  ? localDb.syncQueue.update(item.id, { attempts: item.attempts + 1 })
                  : Promise.resolve(0),
              ),
            );
            return {
              syncedCount: totalSynced,
              failedCount: Math.max(0, queue.length - totalSynced),
              skippedOffline: false,
              ...(lastSyncedAt ? { lastSyncedAt } : {}),
              error: `HTTP ${response.status}`,
            };
          }

          const data = (await response.json()) as Partial<SyncPushResponse>;
          const syncedIds = Array.isArray(data.syncedIds) ? data.syncedIds : [];
          const failedIds = Array.isArray(data.failedIds) ? data.failedIds : [];
          const syncedIdSet = new Set(syncedIds);
          const failedIdSet = new Set(failedIds);

          await localDb.transaction(
            'rw',
            [localDb.pelanggan, localDb.transaksi, localDb.syncQueue],
            async () => {
              if (syncedIds.length > 0) {
                await localDb.syncQueue.bulkDelete(syncedIds);
              }

              if (failedIdSet.size > 0) {
                await Promise.all(
                  chunk
                    .filter((item) => item.id !== undefined && failedIdSet.has(item.id))
                    .map((item) =>
                      localDb.syncQueue.update(item.id as number, {
                        attempts: item.attempts + 1,
                      }),
                    ),
                );
              }

              const remainingQueue = await this.getAntreanLokal();
              const pendingKeys = new Set(
                remainingQueue.map((item) => `${item.entityType}:${item.entityId}`),
              );

              const syncedItems = chunk.filter(
                (item) => item.id !== undefined && syncedIdSet.has(item.id),
              );

              const updatedPelangganIds = new Set<string>();
              const updatedTransaksiIds = new Set<string>();

              for (const item of syncedItems) {
                if (item.action !== 'upsert') continue;
                const key = `${item.entityType}:${item.entityId}`;
                if (pendingKeys.has(key)) continue;

                if (item.entityType === 'pelanggan') {
                  updatedPelangganIds.add(item.entityId);
                } else if (item.entityType === 'transaksi') {
                  updatedTransaksiIds.add(item.entityId);
                }
              }

              await Promise.all([
                ...Array.from(updatedPelangganIds).map((id) =>
                  localDb.pelanggan.update(id, { syncStatus: 'synced' }),
                ),
                ...Array.from(updatedTransaksiIds).map((id) =>
                  localDb.transaksi.update(id, { syncStatus: 'synced' }),
                ),
              ]);
            },
          );

          totalSynced += syncedIds.length;
          if (syncedIds.length > 0) {
            lastSyncedAt = data.syncedAt ?? new Date().toISOString();
          }
        }

        if (totalSynced > 0 && lastSyncedAt) {
          await localDb.sessionMeta.put({
            key: SESSION_META_KEYS.LAST_SYNCED_AT,
            value: lastSyncedAt,
          });
        }

        return {
          syncedCount: totalSynced,
          failedCount: Math.max(0, queue.length - totalSynced),
          skippedOffline: false,
          ...(lastSyncedAt ? { lastSyncedAt } : {}),
        };
      } catch (error) {
        return {
          syncedCount: totalSynced,
          failedCount: Math.max(0, queue.length - totalSynced),
          skippedOffline: false,
          ...(lastSyncedAt ? { lastSyncedAt } : {}),
          error: error instanceof Error ? error.message : 'Gagal menyinkronkan data',
        };
      }
    })();

    this.notifyStatus();
    try {
      return await this.activeSyncPromise;
    } finally {
      this.activeSyncPromise = null;
      this.notifyStatus();
    }
  }

  async pullDariCloud(endpoint = '/api/sync'): Promise<PullResult> {
    if (!this.cekKoneksi()) {
      return {
        success: false,
        pelangganCount: 0,
        transaksiCount: 0,
        skippedOffline: true,
      };
    }

    if (this.activePullPromise) {
      return this.activePullPromise;
    }

    this.activePullPromise = (async (): Promise<PullResult> => {
      if (this.activeSyncPromise) {
        await this.activeSyncPromise;
      }

      try {
        const response = await fetch(endpoint, {
          method: 'GET',
          credentials: 'include',
        });

        if (!response.ok) {
          return {
            success: false,
            pelangganCount: 0,
            transaksiCount: 0,
            skippedOffline: false,
            error: `HTTP ${response.status}`,
          };
        }

        const data = (await response.json()) as SyncPullResponse;
        const lastSyncedAt = data.syncedAt ?? new Date().toISOString();

        await localDb.transaction(
          'rw',
          [localDb.pelanggan, localDb.transaksi, localDb.syncQueue, localDb.sessionMeta],
          async () => {
            const queue = await this.getAntreanLokal();
            const pendingPelangganIds = new Set(
              queue.filter((q) => q.entityType === 'pelanggan').map((q) => q.entityId),
            );
            const pendingTransaksiIds = new Set(
              queue.filter((q) => q.entityType === 'transaksi').map((q) => q.entityId),
            );
            const hasPendingWarung = queue.some(
              (q) => q.entityType === 'warung' && q.entityId === data.warung?.idWarung,
            );

            const pelangganToPut: Pelanggan[] = (data.pelanggan ?? [])
              .filter((p) => !pendingPelangganIds.has(p.idPelanggan))
              .map((p) => ({ ...p, syncStatus: 'synced' }));

            const transaksiToPut: Transaksi[] = (data.transaksi ?? [])
              .filter((t) => !pendingTransaksiIds.has(t.idTransaksi))
              .map((t) => ({ ...t, syncStatus: 'synced' }));

            const cloudPelangganIdSet = new Set((data.pelanggan ?? []).map((p) => p.idPelanggan));
            const cloudTransaksiIdSet = new Set((data.transaksi ?? []).map((t) => t.idTransaksi));

            if (data.warung?.idWarung) {
              const existingPelanggan = await localDb.pelanggan
                .where('idWarung')
                .equals(data.warung.idWarung)
                .toArray();
              const stalePelangganIds = existingPelanggan
                .filter(
                  (p) =>
                    p.syncStatus === 'synced' &&
                    !cloudPelangganIdSet.has(p.idPelanggan) &&
                    !pendingPelangganIds.has(p.idPelanggan),
                )
                .map((p) => p.idPelanggan);

              const existingTransaksi = await localDb.transaksi
                .where('idWarung')
                .equals(data.warung.idWarung)
                .toArray();
              const staleTransaksiIds = existingTransaksi
                .filter(
                  (t) =>
                    t.syncStatus === 'synced' &&
                    !cloudTransaksiIdSet.has(t.idTransaksi) &&
                    !pendingTransaksiIds.has(t.idTransaksi),
                )
                .map((t) => t.idTransaksi);

              if (stalePelangganIds.length > 0) {
                await localDb.pelanggan.bulkDelete(stalePelangganIds);
              }
              if (staleTransaksiIds.length > 0) {
                await localDb.transaksi.bulkDelete(staleTransaksiIds);
              }
            }

            if (pelangganToPut.length > 0) {
              await localDb.pelanggan.bulkPut(pelangganToPut);
            }
            if (transaksiToPut.length > 0) {
              await localDb.transaksi.bulkPut(transaksiToPut);
            }

            await localDb.sessionMeta.put({
              key: SESSION_META_KEYS.LAST_SYNCED_AT,
              value: lastSyncedAt,
            });

            if (data.warung && !hasPendingWarung) {
              const existingSessionMeta = await localDb.sessionMeta.get(
                SESSION_META_KEYS.WARUNG_SESSION,
              );
              if (existingSessionMeta) {
                try {
                  const parsed = JSON.parse(existingSessionMeta.value) as WarungSession;
                  if (parsed.idWarung === data.warung.idWarung) {
                    const updatedSession: WarungSession = {
                      ...parsed,
                      namaWarung: data.warung.namaWarung,
                    };
                    await localDb.sessionMeta.put({
                      key: SESSION_META_KEYS.WARUNG_SESSION,
                      value: JSON.stringify(updatedSession),
                    });
                  }
                } catch {
                  // Abaikan jika JSON sesi lokal rusak
                }
              }
            }
          },
        );

        return {
          success: true,
          pelangganCount: data.pelanggan?.length ?? 0,
          transaksiCount: data.transaksi?.length ?? 0,
          skippedOffline: false,
          lastSyncedAt,
        };
      } catch (error) {
        return {
          success: false,
          pelangganCount: 0,
          transaksiCount: 0,
          skippedOffline: false,
          error: error instanceof Error ? error.message : 'Gagal mengambil data cloud',
        };
      }
    })();

    this.notifyStatus();
    try {
      return await this.activePullPromise;
    } finally {
      this.activePullPromise = null;
      this.notifyStatus();
    }
  }

  startAutoSync(
    onStatusChange?: (online: boolean) => void,
    endpoint = '/api/sync',
  ): () => void {
    if (typeof window === 'undefined') {
      return () => {};
    }

    const handleOnline = () => {
      this.isOnlineState = true;
      onStatusChange?.(true);
      this.notifyStatus();
      void this.sinkronKeCloud(endpoint);
    };

    const handleOffline = () => {
      this.isOnlineState = false;
      onStatusChange?.(false);
      this.notifyStatus();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }
}

export const syncManager = new SyncManager();
