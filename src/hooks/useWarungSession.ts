import { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  clearWarungLocalData,
  expireWarungSession,
  localDb,
  SESSION_META_KEYS,
} from '../db/localDb';
import { ubahNamaWarungLokal } from '../services/kasbonService';
import { syncManager } from '../services/syncManager';
import type { AuthMeGetResponse } from '../types/api';
import type { WarungSession } from '../types/domain';

function parseSessionValue(rawValue?: string): WarungSession | null {
  if (!rawValue) return null;
  try {
    const parsed = JSON.parse(rawValue) as Partial<WarungSession>;
    if (parsed.idWarung && parsed.namaWarung) {
      return {
        idWarung: parsed.idWarung,
        namaWarung: parsed.namaWarung,
        loggedInAt: parsed.loggedInAt ?? new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

async function readLocalSession(): Promise<WarungSession | null> {
  const record = await localDb.sessionMeta.get(SESSION_META_KEYS.WARUNG_SESSION);
  return parseSessionValue(record?.value);
}

export function useWarungSession() {
  const [session, setSessionState] = useState<WarungSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const liveSessionMeta = useLiveQuery(
    () => localDb.sessionMeta.get(SESSION_META_KEYS.WARUNG_SESSION),
    [],
    undefined,
  );

  useEffect(() => {
    if (isLoading || liveSessionMeta === undefined) return;
    const parsed = parseSessionValue(liveSessionMeta?.value);
    setSessionState((prev) => {
      if (
        prev?.idWarung === parsed?.idWarung &&
        prev?.namaWarung === parsed?.namaWarung &&
        prev?.loggedInAt === parsed?.loggedInAt
      ) {
        return prev;
      }
      return parsed;
    });
  }, [isLoading, liveSessionMeta]);

  const persistSession = useCallback(async (nextSession: WarungSession) => {
    await localDb.transaction(
      'rw',
      [localDb.pelanggan, localDb.transaksi, localDb.syncQueue, localDb.sessionMeta],
      async () => {
        const existing = await readLocalSession();
        let previousOwnerId = existing?.idWarung ?? null;
        if (!previousOwnerId) {
          const ownerMeta = await localDb.sessionMeta.get(SESSION_META_KEYS.LOCAL_DATA_OWNER_ID);
          if (ownerMeta?.value) {
            previousOwnerId = ownerMeta.value;
          }
        }
        if (!previousOwnerId) {
          const firstPelanggan = await localDb.pelanggan.limit(1).first();
          if (firstPelanggan?.idWarung) {
            previousOwnerId = firstPelanggan.idWarung;
          } else {
            const firstTransaksi = await localDb.transaksi.limit(1).first();
            if (firstTransaksi?.idWarung) {
              previousOwnerId = firstTransaksi.idWarung;
            }
          }
        }

        if (previousOwnerId && previousOwnerId !== nextSession.idWarung) {
          await localDb.pelanggan.clear();
          await localDb.transaksi.clear();
          await localDb.syncQueue.clear();
          await localDb.sessionMeta.delete(SESSION_META_KEYS.LAST_SYNCED_AT);
        }
        await localDb.sessionMeta.delete(SESSION_META_KEYS.PENDING_LOGOUT);
        await localDb.sessionMeta.put({
          key: SESSION_META_KEYS.LOCAL_DATA_OWNER_ID,
          value: nextSession.idWarung,
        });
        await localDb.sessionMeta.put({
          key: SESSION_META_KEYS.WARUNG_SESSION,
          value: JSON.stringify(nextSession),
        });
      },
    );
    setSessionState(nextSession);
  }, []);

  const clearSession = useCallback(async (options?: { markPendingLogout?: boolean }) => {
    await clearWarungLocalData(options);
    setSessionState(null);
  }, []);

  const expireSession = useCallback(async () => {
    const currentLocal = await readLocalSession();
    const result = await expireWarungSession({
      preserveOwnerId: currentLocal?.idWarung,
    });
    setSessionState(null);
    return result;
  }, []);

  const refreshSession = useCallback(async (): Promise<WarungSession | null> => {
    const pendingLogout = await localDb.sessionMeta.get(SESSION_META_KEYS.PENDING_LOGOUT);
    if (pendingLogout?.value === '1') {
      if (syncManager.cekKoneksi()) {
        try {
          await fetch('/api/auth-logout', {
            method: 'POST',
            credentials: 'include',
          });
          await localDb.sessionMeta.delete(SESSION_META_KEYS.PENDING_LOGOUT);
        } catch {
          // Pertahankan penanda agar tetap coba logout saat jaringan tersedia
        }
      }
      setSessionState(null);
      return null;
    }

    const localSession = await readLocalSession();
    setSessionState(localSession);

    if (!syncManager.cekKoneksi()) {
      return localSession;
    }

    try {
      const response = await fetch('/api/auth-me', {
        method: 'GET',
        credentials: 'include',
      });

      if (response.status === 401) {
        await expireSession();
        return null;
      }

      if (!response.ok) {
        return localSession;
      }

      const data = (await response.json()) as Partial<AuthMeGetResponse>;
      if (data.warung?.idWarung && data.warung?.namaWarung) {
        const queuedWarung = await localDb.syncQueue
          .where('entityType')
          .equals('warung')
          .toArray();
        const hasPendingWarung = queuedWarung.some(
          (item) => item.entityId === data.warung?.idWarung,
        );

        const resolvedNamaWarung =
          hasPendingWarung && localSession?.idWarung === data.warung.idWarung
            ? localSession.namaWarung
            : data.warung.namaWarung;

        const nextSession: WarungSession = {
          idWarung: data.warung.idWarung,
          namaWarung: resolvedNamaWarung,
          loggedInAt: localSession?.loggedInAt ?? new Date().toISOString(),
        };
        await persistSession(nextSession);
        return nextSession;
      }

      return localSession;
    } catch {
      return localSession;
    }
  }, [expireSession, persistSession]);

  useEffect(() => {
    let active = true;

    async function init() {
      try {
        const loaded = await refreshSession();
        if (active) {
          setSessionState(loaded);
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void init();
    return () => {
      active = false;
    };
  }, [refreshSession]);

  const setSession = useCallback(
    async (nextSession: WarungSession) => {
      await persistSession(nextSession);
    },
    [persistSession],
  );

  const updateNamaWarung = useCallback(
    async (namaWarung: string): Promise<WarungSession | null> => {
      if (!session) return null;
      const updated = await ubahNamaWarungLokal(session.idWarung, namaWarung);
      setSessionState(updated);
      return updated;
    },
    [session],
  );

  return {
    session,
    isLoading,
    isAuthenticated: session !== null,
    setSession,
    updateNamaWarung,
    refreshSession,
    clearSession,
    expireSession,
  };
}
