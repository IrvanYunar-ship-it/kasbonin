import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { localDb, SESSION_META_KEYS } from '../db/localDb';
import {
  isQueueItemRetryable,
  syncManager,
  type PullResult,
  type SyncResult,
} from '../services/syncManager';

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState<boolean>(() => syncManager.cekKoneksi());
  const [isSyncing, setIsSyncing] = useState<boolean>(() => syncManager.isSyncing);

  const queueItems = useLiveQuery(() => localDb.syncQueue.orderBy('id').toArray(), [], []);
  const lastSyncedRecord = useLiveQuery(
    () => localDb.sessionMeta.get(SESSION_META_KEYS.LAST_SYNCED_AT),
    [],
    undefined,
  );

  useEffect(() => {
    return syncManager.subscribeStatus(({ isOnline: nextOnline, isSyncing: nextSyncing }) => {
      setIsOnline(nextOnline);
      setIsSyncing(nextSyncing);
    });
  }, []);

  const {
    pendingCount,
    retryableCount,
    latestRetryableId,
    failedItems,
    failedCount,
  } = useMemo(() => {
    const retryable = queueItems.filter(isQueueItemRetryable);
    const failed = queueItems.filter((item) => !isQueueItemRetryable(item));
    return {
      pendingCount: queueItems.length,
      retryableCount: retryable.length,
      latestRetryableId: retryable.length > 0 ? (retryable[retryable.length - 1].id ?? null) : null,
      failedItems: failed,
      failedCount: failed.length,
    };
  }, [queueItems]);

  const triggerSync = useCallback(async (): Promise<SyncResult> => {
    const result = await syncManager.sinkronKeCloud();
    setIsOnline(syncManager.cekKoneksi());
    return result;
  }, []);

  const pullCloud = useCallback(async (): Promise<PullResult> => {
    const result = await syncManager.pullDariCloud();
    setIsOnline(syncManager.cekKoneksi());
    return result;
  }, []);

  const retryFailedSync = useCallback(async (): Promise<number> => {
    return syncManager.retryFailedItems();
  }, []);

  const discardFailedItem = useCallback(async (queueId: number): Promise<void> => {
    await syncManager.discardQueueItem(queueId);
  }, []);

  return {
    isOnline,
    isSyncing,
    pendingCount,
    retryableCount,
    latestRetryableId,
    failedItems,
    failedCount,
    lastSyncedAt: lastSyncedRecord?.value ?? null,
    triggerSync,
    pullCloud,
    retryFailedSync,
    discardFailedItem,
  };
}
