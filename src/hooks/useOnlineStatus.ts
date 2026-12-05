import { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { localDb, SESSION_META_KEYS } from '../db/localDb';
import { syncManager, type PullResult, type SyncResult } from '../services/syncManager';

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState<boolean>(() => syncManager.cekKoneksi());
  const [isSyncing, setIsSyncing] = useState<boolean>(() => syncManager.isSyncing);

  const pendingCount = useLiveQuery(() => localDb.syncQueue.count(), [], 0);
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

  return {
    isOnline,
    isSyncing,
    pendingCount,
    lastSyncedAt: lastSyncedRecord?.value ?? null,
    triggerSync,
    pullCloud,
  };
}
