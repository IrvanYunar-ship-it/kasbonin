import { localDb, SESSION_META_KEYS } from '../db/localDb';
import type { SyncFailedItem, SyncPullResponse, SyncPushResponse } from '../types/api';
import type {
  Pelanggan,
  SyncFailureReason,
  SyncQueueItem,
  Transaksi,
  WarungSession,
} from '../types/domain';

export const MAX_SYNC_ATTEMPTS = 5;

export function isQueueItemRetryable(item: SyncQueueItem): boolean {
  return !item.permanentFailure && item.attempts < MAX_SYNC_ATTEMPTS;
}

export interface SyncResult {
  syncedCount: number;
  failedCount: number;
  permanentFailedCount?: number;
  skippedOffline: boolean;
  lastSyncedAt?: string;
  error?: string;
  errorCode?: string;
  quotaExceeded?: boolean;
  accountDisabled?: boolean;
}

export interface PullResult {
  success: boolean;
  pelangganCount: number;
  transaksiCount: number;
  skippedOffline: boolean;
  lastSyncedAt?: string;
  error?: string;
  errorCode?: string;
  accountDisabled?: boolean;
}

export interface SyncStatusSnapshot {
  isOnline: boolean;
  isSyncing: boolean;
}

const SYNC_CHUNK_SIZE = 200;

/**
 * Mengelola penyimpanan lokal (IndexedDB) dan sinkronisasi antrean ke Vercel Functions.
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

      const retryableQueue = queue.filter(isQueueItemRetryable);
      const existingPermanentCount = queue.length - retryableQueue.length;
      if (retryableQueue.length === 0) {
        return {
          syncedCount: 0,
          failedCount: existingPermanentCount,
          ...(existingPermanentCount > 0 ? { permanentFailedCount: existingPermanentCount } : {}),
          skippedOffline: false,
        };
      }

      let totalSynced = 0;
      let permanentFailedInRun = 0;
      let lastSyncedAt: string | undefined;
      let quotaExceededInRun = false;
      let quotaErrorMessage: string | undefined;

      try {
        for (let i = 0; i < retryableQueue.length; i += SYNC_CHUNK_SIZE) {
          const chunk = retryableQueue.slice(i, i + SYNC_CHUNK_SIZE);
          const wireItems = chunk.map((item) => ({
            ...(item.id !== undefined ? { id: item.id } : {}),
            entityType: item.entityType,
            entityId: item.entityId,
            action: item.action,
            payload: item.payload,
            createdAt: item.createdAt,
            attempts: item.attempts,
          }));

          const response = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ items: wireItems }),
          });

          if (response.status === 401) {
            const totalPermanent = existingPermanentCount + permanentFailedInRun;
            return {
              syncedCount: totalSynced,
              failedCount: Math.max(0, queue.length - totalSynced),
              ...(totalPermanent > 0 ? { permanentFailedCount: totalPermanent } : {}),
              skippedOffline: false,
              ...(lastSyncedAt ? { lastSyncedAt } : {}),
              error: 'HTTP 401',
            };
          }

          if (response.status === 403) {
            let errorMessage = 'Akun warung tidak aktif atau menunggu konfirmasi Admin.';
            let errorCode: string | undefined;
            try {
              const errBody = (await response.json()) as { error?: unknown; code?: unknown };
              if (typeof errBody?.error === 'string' && errBody.error.trim().length > 0) {
                errorMessage = errBody.error;
              }
              if (typeof errBody?.code === 'string' && errBody.code.trim().length > 0) {
                errorCode = errBody.code;
              }
            } catch {
              // Abaikan jika respons bukan JSON
            }
            const totalPermanent = existingPermanentCount + permanentFailedInRun;
            return {
              syncedCount: totalSynced,
              failedCount: Math.max(0, queue.length - totalSynced),
              ...(totalPermanent > 0 ? { permanentFailedCount: totalPermanent } : {}),
              skippedOffline: false,
              ...(lastSyncedAt ? { lastSyncedAt } : {}),
              error: errorMessage,
              ...(errorCode ? { errorCode } : {}),
              accountDisabled: true,
            };
          }

          if (!response.ok) {
            const isPermanentHttp = response.status === 400;
            let errorMessage = `Gagal menyinkronkan (HTTP ${response.status}).`;
            try {
              const errBody = (await response.json()) as { error?: unknown };
              if (typeof errBody?.error === 'string' && errBody.error.trim().length > 0) {
                errorMessage = errBody.error;
              }
            } catch {
              // Abaikan jika respons bukan JSON
            }

            await localDb.transaction(
              'rw',
              [localDb.pelanggan, localDb.transaksi, localDb.syncQueue],
              async () => {
                for (const item of chunk) {
                  if (item.id === undefined) continue;
                  const nextAttempts = item.attempts + 1;
                  const isPermanent = isPermanentHttp || nextAttempts >= MAX_SYNC_ATTEMPTS;
                  if (isPermanent) {
                    permanentFailedInRun += 1;
                  }
                  await localDb.syncQueue.update(item.id, {
                    attempts: nextAttempts,
                    ...(isPermanent
                      ? {
                          permanentFailure: true,
                          failureReason: (isPermanentHttp
                            ? 'invalid_payload'
                            : 'server_error') as SyncFailureReason,
                          failureMessage: isPermanentHttp
                            ? errorMessage
                            : 'Gagal menyinkronkan setelah beberapa percobaan.',
                        }
                      : {}),
                  });

                  if (isPermanent && item.action === 'upsert') {
                    if (item.entityType === 'pelanggan') {
                      await localDb.pelanggan.update(item.entityId, { syncStatus: 'failed' });
                    } else if (item.entityType === 'transaksi') {
                      await localDb.transaksi.update(item.entityId, { syncStatus: 'failed' });
                    }
                  }
                }
              },
            );

            const totalPermanent = existingPermanentCount + permanentFailedInRun;
            return {
              syncedCount: totalSynced,
              failedCount: Math.max(0, queue.length - totalSynced),
              ...(totalPermanent > 0 ? { permanentFailedCount: totalPermanent } : {}),
              skippedOffline: false,
              ...(lastSyncedAt ? { lastSyncedAt } : {}),
              error: `HTTP ${response.status}`,
            };
          }

          const data = (await response.json()) as Partial<SyncPushResponse>;
          const syncedIds = Array.isArray(data.syncedIds) ? data.syncedIds : [];
          const failedIds = Array.isArray(data.failedIds) ? data.failedIds : [];
          const failedItemsMap = new Map<number, SyncFailedItem>();
          if (Array.isArray(data.failedItems)) {
            for (const entry of data.failedItems) {
              if (entry && typeof entry.id === 'number') {
                failedItemsMap.set(entry.id, entry);
                if (entry.reason === 'quota_exceeded') {
                  quotaExceededInRun = true;
                  if (!quotaErrorMessage && typeof entry.message === 'string' && entry.message.trim()) {
                    quotaErrorMessage = entry.message;
                  }
                }
              }
            }
          }

          const syncedIdSet = new Set(syncedIds);
          const failedIdSet = new Set<number>([
            ...failedIds,
            ...Array.from(failedItemsMap.keys()),
          ]);

          await localDb.transaction(
            'rw',
            [localDb.pelanggan, localDb.transaksi, localDb.syncQueue],
            async () => {
              if (syncedIds.length > 0) {
                await localDb.syncQueue.bulkDelete(syncedIds);
              }

              const newlyPermanentFailedEntities: Array<{
                entityType: 'pelanggan' | 'transaksi';
                entityId: string;
              }> = [];

              if (failedIdSet.size > 0) {
                for (const item of chunk) {
                  if (item.id === undefined || !failedIdSet.has(item.id)) continue;
                  const info = failedItemsMap.get(item.id);
                  const nextAttempts = item.attempts + 1;
                  const isPermanent = Boolean(info?.permanent) || nextAttempts >= MAX_SYNC_ATTEMPTS;
                  if (isPermanent) {
                    permanentFailedInRun += 1;
                    if (
                      item.action === 'upsert' &&
                      (item.entityType === 'pelanggan' || item.entityType === 'transaksi')
                    ) {
                      newlyPermanentFailedEntities.push({
                        entityType: item.entityType,
                        entityId: item.entityId,
                      });
                    }
                  }

                  await localDb.syncQueue.update(item.id, {
                    attempts: nextAttempts,
                    ...(isPermanent
                      ? {
                          permanentFailure: true,
                          failureReason: info?.reason ?? 'server_error',
                          failureMessage:
                            info?.message ?? 'Gagal menyinkronkan perubahan ke server.',
                        }
                      : {}),
                  });
                }
              }

              const remainingQueue = await this.getAntreanLokal();
              const pendingRetryableKeys = new Set(
                remainingQueue
                  .filter(isQueueItemRetryable)
                  .map((item) => `${item.entityType}:${item.entityId}`),
              );
              const pendingAnyKeys = new Set(
                remainingQueue.map((item) => `${item.entityType}:${item.entityId}`),
              );

              for (const failedEntity of newlyPermanentFailedEntities) {
                const key = `${failedEntity.entityType}:${failedEntity.entityId}`;
                if (pendingRetryableKeys.has(key)) continue;
                if (failedEntity.entityType === 'pelanggan') {
                  await localDb.pelanggan.update(failedEntity.entityId, { syncStatus: 'failed' });
                } else {
                  await localDb.transaksi.update(failedEntity.entityId, { syncStatus: 'failed' });
                }
              }

              const syncedItems = chunk.filter(
                (item) => item.id !== undefined && syncedIdSet.has(item.id),
              );

              const updatedPelangganIds = new Set<string>();
              const updatedTransaksiIds = new Set<string>();

              for (const item of syncedItems) {
                if (item.action !== 'upsert') continue;
                const key = `${item.entityType}:${item.entityId}`;
                if (pendingAnyKeys.has(key)) continue;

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

        const totalPermanent = existingPermanentCount + permanentFailedInRun;
        return {
          syncedCount: totalSynced,
          failedCount: Math.max(0, queue.length - totalSynced),
          ...(totalPermanent > 0 ? { permanentFailedCount: totalPermanent } : {}),
          skippedOffline: false,
          ...(lastSyncedAt ? { lastSyncedAt } : {}),
          ...(quotaExceededInRun
            ? {
                quotaExceeded: true,
                error: quotaErrorMessage ?? 'Kuota penyimpanan warung telah penuh.',
              }
            : {}),
        };
      } catch (error) {
        const totalPermanent = existingPermanentCount + permanentFailedInRun;
        return {
          syncedCount: totalSynced,
          failedCount: Math.max(0, queue.length - totalSynced),
          ...(totalPermanent > 0 ? { permanentFailedCount: totalPermanent } : {}),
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
          let errorMessage = `HTTP ${response.status}`;
          let errorCode: string | undefined;
          if (response.status === 403) {
            errorMessage = 'Akun warung tidak aktif atau menunggu konfirmasi Admin.';
            try {
              const errBody = (await response.json()) as { error?: unknown; code?: unknown };
              if (typeof errBody?.error === 'string' && errBody.error.trim().length > 0) {
                errorMessage = errBody.error;
              }
              if (typeof errBody?.code === 'string' && errBody.code.trim().length > 0) {
                errorCode = errBody.code;
              }
            } catch {
              // Abaikan jika respons bukan JSON
            }
          }
          return {
            success: false,
            pelangganCount: 0,
            transaksiCount: 0,
            skippedOffline: false,
            error: errorMessage,
            ...(errorCode ? { errorCode } : {}),
            ...(response.status === 403 ? { accountDisabled: true } : {}),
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
                      role: 'warung',
                      namaWarung: data.warung.namaWarung,
                      ...(data.warung.email !== undefined ? { email: data.warung.email } : {}),
                      ...(data.warung.nomorWa !== undefined ? { nomorWa: data.warung.nomorWa } : {}),
                      ...(data.warung.isActive !== undefined ? { isActive: data.warung.isActive } : {}),
                      ...(data.warung.accountStatus !== undefined
                        ? { accountStatus: data.warung.accountStatus }
                        : {}),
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

  async discardQueueItem(queueId: number): Promise<void> {
    await localDb.syncQueue.delete(queueId);
  }

  async retryFailedItems(): Promise<number> {
    const queue = await this.getAntreanLokal();
    const failedItems = queue.filter((item) => !isQueueItemRetryable(item));
    if (failedItems.length === 0) {
      return 0;
    }

    await localDb.transaction(
      'rw',
      [localDb.pelanggan, localDb.transaksi, localDb.syncQueue],
      async () => {
        for (const item of failedItems) {
          if (item.id === undefined) continue;
          await localDb.syncQueue.update(item.id, {
            attempts: 0,
            permanentFailure: false,
            failureReason: undefined,
            failureMessage: undefined,
          });

          if (item.action === 'upsert') {
            if (item.entityType === 'pelanggan') {
              await localDb.pelanggan.update(item.entityId, { syncStatus: 'pending' });
            } else if (item.entityType === 'transaksi') {
              await localDb.transaksi.update(item.entityId, { syncStatus: 'pending' });
            }
          }
        }
      },
    );

    return failedItems.length;
  }
}

export const syncManager = new SyncManager();
