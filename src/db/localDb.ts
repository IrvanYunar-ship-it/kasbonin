import Dexie, { type EntityTable } from 'dexie';
import type { Pelanggan, SyncQueueItem, Transaksi } from '../types/domain';

export interface SessionMetaRecord {
  key: string;
  value: string;
}

export class KasboninLocalDB extends Dexie {
  pelanggan!: EntityTable<Pelanggan, 'idPelanggan'>;
  transaksi!: EntityTable<Transaksi, 'idTransaksi'>;
  syncQueue!: EntityTable<SyncQueueItem, 'id'>;
  sessionMeta!: EntityTable<SessionMetaRecord, 'key'>;

  constructor() {
    super('KasboninDB');
    this.version(1).stores({
      pelanggan: 'idPelanggan, idWarung, status, updatedAt, syncStatus',
      transaksi: 'idTransaksi, idPelanggan, idWarung, tanggal, syncStatus',
      syncQueue: '++id, entityType, entityId, createdAt',
      sessionMeta: 'key',
    });
  }
}

export const SESSION_META_KEYS = {
  WARUNG_SESSION: 'warungSession',
  LAST_SYNCED_AT: 'lastSyncedAt',
  PENDING_LOGOUT: 'pendingLogout',
  LOCAL_DATA_OWNER_ID: 'localDataOwnerId',
} as const;

export const localDb = new KasboninLocalDB();

export async function clearWarungLocalData(options?: {
  markPendingLogout?: boolean;
}): Promise<void> {
  await localDb.transaction(
    'rw',
    [localDb.pelanggan, localDb.transaksi, localDb.syncQueue, localDb.sessionMeta],
    async () => {
      await localDb.pelanggan.clear();
      await localDb.transaksi.clear();
      await localDb.syncQueue.clear();
      await localDb.sessionMeta.delete(SESSION_META_KEYS.WARUNG_SESSION);
      await localDb.sessionMeta.delete(SESSION_META_KEYS.LAST_SYNCED_AT);
      await localDb.sessionMeta.delete(SESSION_META_KEYS.LOCAL_DATA_OWNER_ID);
      if (options?.markPendingLogout) {
        await localDb.sessionMeta.put({
          key: SESSION_META_KEYS.PENDING_LOGOUT,
          value: '1',
        });
      } else {
        await localDb.sessionMeta.delete(SESSION_META_KEYS.PENDING_LOGOUT);
      }
    },
  );
}

export async function expireWarungSession(options?: {
  preserveOwnerId?: string;
}): Promise<{ preservedOfflineData: boolean; pendingCount: number }> {
  return localDb.transaction(
    'rw',
    [localDb.pelanggan, localDb.transaksi, localDb.syncQueue, localDb.sessionMeta],
    async () => {
      const queueCount = await localDb.syncQueue.count();
      if (queueCount > 0) {
        let ownerId = options?.preserveOwnerId?.trim() || '';
        if (!ownerId) {
          const existingMeta = await localDb.sessionMeta.get(SESSION_META_KEYS.WARUNG_SESSION);
          if (existingMeta?.value) {
            try {
              const parsed = JSON.parse(existingMeta.value) as { idWarung?: unknown };
              if (typeof parsed.idWarung === 'string' && parsed.idWarung) {
                ownerId = parsed.idWarung;
              }
            } catch {
              // Abaikan JSON rusak
            }
          }
        }
        if (!ownerId) {
          const existingOwner = await localDb.sessionMeta.get(
            SESSION_META_KEYS.LOCAL_DATA_OWNER_ID,
          );
          if (existingOwner?.value) {
            ownerId = existingOwner.value;
          }
        }
        if (!ownerId) {
          const firstPelanggan = await localDb.pelanggan.limit(1).first();
          if (firstPelanggan?.idWarung) {
            ownerId = firstPelanggan.idWarung;
          } else {
            const firstTransaksi = await localDb.transaksi.limit(1).first();
            if (firstTransaksi?.idWarung) {
              ownerId = firstTransaksi.idWarung;
            }
          }
        }

        if (ownerId) {
          await localDb.sessionMeta.put({
            key: SESSION_META_KEYS.LOCAL_DATA_OWNER_ID,
            value: ownerId,
          });
        }
        await localDb.sessionMeta.delete(SESSION_META_KEYS.WARUNG_SESSION);
        await localDb.sessionMeta.delete(SESSION_META_KEYS.PENDING_LOGOUT);
        return { preservedOfflineData: true, pendingCount: queueCount };
      }

      await localDb.pelanggan.clear();
      await localDb.transaksi.clear();
      await localDb.syncQueue.clear();
      await localDb.sessionMeta.delete(SESSION_META_KEYS.WARUNG_SESSION);
      await localDb.sessionMeta.delete(SESSION_META_KEYS.LAST_SYNCED_AT);
      await localDb.sessionMeta.delete(SESSION_META_KEYS.LOCAL_DATA_OWNER_ID);
      await localDb.sessionMeta.delete(SESSION_META_KEYS.PENDING_LOGOUT);
      return { preservedOfflineData: false, pendingCount: 0 };
    },
  );
}
