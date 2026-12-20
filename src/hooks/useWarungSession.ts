import { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  clearWarungLocalData,
  expireWarungSession,
  localDb,
  SESSION_META_KEYS,
} from '../db/localDb';
import { DEFAULT_API_TIMEOUT_MS, fetchWithTimeout } from '../services/httpClient';
import { ubahNamaWarungLokal } from '../services/kasbonService';
import { syncManager } from '../services/syncManager';
import type { AuthMeGetResponse } from '../types/api';
import type { AdminSession, AppSession, WarungSession } from '../types/domain';

export function isAdminSession(session: AppSession | null): session is AdminSession {
  return session !== null && session.role === 'admin';
}

export function isWarungSession(session: AppSession | null): session is WarungSession {
  return session !== null && session.role !== 'admin';
}

function parseWarungSessionValue(rawValue?: string): WarungSession | null {
  if (!rawValue) return null;
  try {
    const parsed = JSON.parse(rawValue) as Partial<WarungSession>;
    if (parsed.idWarung && parsed.namaWarung) {
      return {
        role: 'warung',
        idWarung: parsed.idWarung,
        namaWarung: parsed.namaWarung,
        nomorWa: parsed.nomorWa,
        isActive: parsed.isActive,
        accountStatus: parsed.accountStatus,
        loggedInAt: parsed.loggedInAt ?? new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

let persistentStorageRequested = false;

function requestPersistentStorageSilently(): void {
  if (persistentStorageRequested || typeof navigator === 'undefined') {
    return;
  }
  persistentStorageRequested = true;
  try {
    const storageManager = navigator.storage;
    if (storageManager && typeof storageManager.persist === 'function') {
      void storageManager.persist().catch(() => {
        // Abaikan bila browser menolak atau tidak mendukung persistent storage
      });
    }
  } catch {
    // Abaikan error lingkungan non-standar
  }
}

async function readLocalWarungSession(): Promise<WarungSession | null> {
  const record = await localDb.sessionMeta.get(SESSION_META_KEYS.WARUNG_SESSION);
  return parseWarungSessionValue(record?.value);
}

export function useWarungSession() {
  const [session, setSessionState] = useState<AppSession | null>(null);
  const [adminWhatsapp, setAdminWhatsapp] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const liveSessionMeta = useLiveQuery(
    () => localDb.sessionMeta.get(SESSION_META_KEYS.WARUNG_SESSION),
    [],
    undefined,
  );

  useEffect(() => {
    if (isLoading || liveSessionMeta === undefined) return;
    const parsed = parseWarungSessionValue(liveSessionMeta?.value);
    setSessionState((prev) => {
      // Sesi Admin berjalan di memori tanpa menyentuh IndexedDB warung
      if (isAdminSession(prev)) {
        return prev;
      }
      if (
        prev &&
        parsed &&
        prev.idWarung === parsed.idWarung &&
        prev.namaWarung === parsed.namaWarung &&
        prev.nomorWa === parsed.nomorWa &&
        prev.isActive === parsed.isActive &&
        prev.accountStatus === parsed.accountStatus &&
        prev.loggedInAt === parsed.loggedInAt
      ) {
        return prev;
      }
      if (prev === null && parsed === null) {
        return prev;
      }
      return parsed;
    });
  }, [isLoading, liveSessionMeta]);

  const persistWarungSession = useCallback(async (nextSession: WarungSession) => {
    const normalized: WarungSession = {
      ...nextSession,
      role: 'warung',
    };
    await localDb.transaction(
      'rw',
      [localDb.pelanggan, localDb.transaksi, localDb.syncQueue, localDb.sessionMeta],
      async () => {
        const existing = await readLocalWarungSession();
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

        if (previousOwnerId && previousOwnerId !== normalized.idWarung) {
          await localDb.pelanggan.clear();
          await localDb.transaksi.clear();
          await localDb.syncQueue.clear();
          await localDb.sessionMeta.delete(SESSION_META_KEYS.LAST_SYNCED_AT);
        }
        await localDb.sessionMeta.delete(SESSION_META_KEYS.PENDING_LOGOUT);
        await localDb.sessionMeta.put({
          key: SESSION_META_KEYS.LOCAL_DATA_OWNER_ID,
          value: normalized.idWarung,
        });
        await localDb.sessionMeta.put({
          key: SESSION_META_KEYS.WARUNG_SESSION,
          value: JSON.stringify(normalized),
        });
      },
    );
    setSessionState(normalized);
    requestPersistentStorageSilently();
  }, []);

  const setAdminSession = useCallback((nextAdmin: AdminSession) => {
    setAdminWhatsapp(null);
    setSessionState(nextAdmin);
  }, []);

  const clearAdminSession = useCallback(() => {
    setAdminWhatsapp(null);
    setSessionState(null);
  }, []);

  const clearSession = useCallback(async (options?: { markPendingLogout?: boolean }) => {
    await clearWarungLocalData(options);
    setAdminWhatsapp(null);
    setSessionState(null);
  }, []);

  const expireSession = useCallback(async () => {
    const currentLocal = await readLocalWarungSession();
    const result = await expireWarungSession({
      preserveOwnerId: currentLocal?.idWarung,
    });
    setAdminWhatsapp(null);
    setSessionState(null);
    return result;
  }, []);

  const refreshSession = useCallback(async (): Promise<AppSession | null> => {
    const pendingLogout = await localDb.sessionMeta.get(SESSION_META_KEYS.PENDING_LOGOUT);
    if (pendingLogout?.value === '1') {
      if (syncManager.cekKoneksi()) {
        try {
          await fetchWithTimeout(
            '/api/auth-logout',
            {
              method: 'POST',
              credentials: 'include',
            },
            DEFAULT_API_TIMEOUT_MS,
          );
          await localDb.sessionMeta.delete(SESSION_META_KEYS.PENDING_LOGOUT);
        } catch {
          // Pertahankan penanda agar tetap coba logout saat jaringan tersedia
        }
      }
      setAdminWhatsapp(null);
      setSessionState(null);
      return null;
    }

    const localSession = await readLocalWarungSession();
    if (!syncManager.cekKoneksi()) {
      setSessionState(localSession);
      return localSession;
    }

    try {
      const response = await fetchWithTimeout(
        '/api/auth-me',
        {
          method: 'GET',
          credentials: 'include',
        },
        DEFAULT_API_TIMEOUT_MS,
      );

      if (response.status === 401 || response.status === 403) {
        if (localSession) {
          await expireSession();
        } else {
          setAdminWhatsapp(null);
          setSessionState(null);
        }
        return null;
      }

      if (!response.ok) {
        setSessionState(localSession);
        return localSession;
      }

      const data = (await response.json()) as Partial<AuthMeGetResponse>;

      if (data.role === 'admin' && data.admin?.username) {
        const nextAdmin: AdminSession = {
          role: 'admin',
          username: data.admin.username,
          loggedInAt: new Date().toISOString(),
        };
        setAdminWhatsapp(null);
        setSessionState(nextAdmin);
        return nextAdmin;
      }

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
          role: 'warung',
          idWarung: data.warung.idWarung,
          namaWarung: resolvedNamaWarung,
          nomorWa: data.warung.nomorWa,
          isActive: data.warung.isActive,
          accountStatus: data.warung.accountStatus,
          loggedInAt: localSession?.loggedInAt ?? new Date().toISOString(),
        };
        await persistWarungSession(nextSession);
        setAdminWhatsapp(data.adminWhatsapp?.trim() ? data.adminWhatsapp.trim() : null);
        return nextSession;
      }

      setSessionState(localSession);
      return localSession;
    } catch {
      setSessionState(localSession);
      return localSession;
    }
  }, [expireSession, persistWarungSession]);

  useEffect(() => {
    let active = true;

    async function init() {
      let showedLocalImmediately = false;
      try {
        // Stale-While-Revalidate offline-first: tampilkan sesi lokal instan (<50ms)
        // lalu verifikasi /api/auth-me secara paralel di background.
        const [pendingLogout, localSession] = await Promise.all([
          localDb.sessionMeta.get(SESSION_META_KEYS.PENDING_LOGOUT),
          readLocalWarungSession(),
        ]);

        if (active && pendingLogout?.value !== '1' && localSession) {
          setSessionState(localSession);
          setIsLoading(false);
          showedLocalImmediately = true;
          requestPersistentStorageSilently();
        }

        const loaded = await refreshSession();
        if (active) {
          setSessionState(loaded);
        }
      } finally {
        if (active && !showedLocalImmediately) {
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
      await persistWarungSession(nextSession);
    },
    [persistWarungSession],
  );

  const updateNamaWarung = useCallback(
    async (namaWarung: string): Promise<WarungSession | null> => {
      if (!isWarungSession(session)) return null;
      const updated = await ubahNamaWarungLokal(session.idWarung, namaWarung);
      setSessionState(updated);
      return updated;
    },
    [session],
  );

  return {
    session,
    adminWhatsapp,
    isLoading,
    isAuthenticated: session !== null,
    setSession,
    setAdminSession,
    clearAdminSession,
    updateNamaWarung,
    refreshSession,
    clearSession,
    expireSession,
  };
}
