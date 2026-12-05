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
