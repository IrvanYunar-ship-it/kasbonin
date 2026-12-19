import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { AppShell, BottomNavBar, type MainTabId } from './components/layout';
import { ErrorBoundary, MascotLoader, ToastViewport } from './components/ui';
import { logoutWarung } from './features/auth/authApi';
import { BerandaScreen } from './features/pelanggan/BerandaScreen';
import { AboutAppModal, LogoutConfirmDialog } from './features/settings';
import type { DraftPelangganBaru } from './features/transaksi';
import {
  ToastProvider,
  initPwaInstallListeners,
  isAdminSession,
  parsePwaShortcutAction,
  stripPwaShortcutActionFromUrl,
  useOnlineStatus,
  usePengingatNotif,
  useTheme,
  useToast,
  useWarungSession,
  type PwaShortcutAction,
} from './hooks';
import { syncManager } from './services/syncManager';
import type { AuthLoginResponse } from './types/api';
import type { Pelanggan, Transaksi, WarungSession } from './types/domain';

const AuthFlow = lazy(() =>
  import('./features/auth/AuthFlow').then((m) => ({ default: m.AuthFlow })),
);
const DetailPelangganScreen = lazy(() =>
  import('./features/pelanggan/DetailPelangganScreen').then((m) => ({
    default: m.DetailPelangganScreen,
  })),
);
const PilihPelangganSheet = lazy(() =>
  import('./features/pelanggan/PilihPelangganSheet').then((m) => ({
    default: m.PilihPelangganSheet,
  })),
);
const CatatKasbonScreen = lazy(() =>
  import('./features/transaksi/CatatKasbonScreen').then((m) => ({
    default: m.CatatKasbonScreen,
  })),
);
const BayarCicilScreen = lazy(() =>
  import('./features/transaksi/BayarCicilScreen').then((m) => ({
    default: m.BayarCicilScreen,
  })),
);
const EditTransaksiModal = lazy(() =>
  import('./features/transaksi/EditTransaksiModal').then((m) => ({
    default: m.EditTransaksiModal,
  })),
);
const RekapMingguanScreen = lazy(() =>
  import('./features/rekap').then((m) => ({ default: m.RekapMingguanScreen })),
);
const PratinjauNotaScreen = lazy(() =>
  import('./features/nota').then((m) => ({ default: m.PratinjauNotaScreen })),
);
const PengaturanAkunScreen = lazy(() =>
  import('./features/settings/PengaturanAkunScreen').then((m) => ({
    default: m.PengaturanAkunScreen,
  })),
);
const AdminWorkspace = lazy(() =>
  import('./features/admin').then((m) => ({ default: m.AdminWorkspace })),
);

function RouteLoadingFallback() {
  return (
    <AppShell contentClassName="gap-4 pt-4">
      <div className="clay-skeleton h-12 rounded-[12px]" />
      <div className="clay-skeleton h-32 rounded-[16px]" />
      <div className="clay-skeleton h-48 rounded-[16px]" />
    </AppShell>
  );
}

function AdminLoadingFallback() {
  return (
    <div
      className="min-h-dvh w-full flex items-center justify-center p-6"
      style={{ background: 'var(--bg-outer)' }}
    >
      <MascotLoader size="md" label="Memuat Panel Admin..." />
    </div>
  );
}

type WorkspaceRoute =
  | { name: 'beranda' }
  | { name: 'detail-pelanggan'; idPelanggan: string }
  | { name: 'catat-kasbon'; idPelanggan: string }
  | { name: 'catat-kasbon-baru'; draftPelanggan: DraftPelangganBaru }
  | { name: 'bayar-cicil'; idPelanggan: string }
  | { name: 'pratinjau-nota'; idPelanggan: string }
  | { name: 'rekap-mingguan' }
  | { name: 'pengaturan' };

interface KasboninHistoryState {
  __kasbonin: true;
  depth: number;
  route: WorkspaceRoute;
  overlay?: boolean;
}

function consumeShortcutActionFromWindow(): PwaShortcutAction | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const action = parsePwaShortcutAction(window.location.search);
  if (!action) {
    return null;
  }

  const nextUrl = stripPwaShortcutActionFromUrl(
    window.location.pathname,
    window.location.search,
    window.location.hash,
  );
  window.history.replaceState(null, '', nextUrl);
  return action;
}

interface AuthenticatedWorkspaceProps {
  session: WarungSession;
  adminWhatsapp: string | null;
  onSetSession: (nextSession: WarungSession) => Promise<void>;
  onUpdateNamaWarung: (namaWarung: string) => Promise<WarungSession | null>;
  onClearSession: (options?: { markPendingLogout?: boolean }) => Promise<void>;
  onExpireSession: () => Promise<{ preservedOfflineData: boolean; pendingCount: number }>;
}

function AuthenticatedWorkspace({
  session,
  adminWhatsapp,
  onSetSession,
  onUpdateNamaWarung,
  onClearSession,
  onExpireSession,
}: AuthenticatedWorkspaceProps) {
  const { isOnline, isSyncing, pendingCount, failedCount, latestRetryableId, triggerSync, pullCloud } =
    useOnlineStatus();
  const { showToast, clearToasts } = useToast();

  const [route, setRoute] = useState<WorkspaceRoute>({ name: 'beranda' });
  const [pilihPelangganOpen, setPilihPelangganOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [editingTxState, setEditingTxState] = useState<{
    transaksi: Transaksi;
    pelanggan: Pelanggan;
  } | null>(null);
  const [pengingatSignal, setPengingatSignal] = useState(0);

  const initialSyncWarungIdRef = useRef<string | null>(null);
  const wasOnlineRef = useRef(isOnline);
  const latestRetryableIdRef = useRef<number | null>(latestRetryableId);
  const lastAutoSyncedIdRef = useRef<number | null>(null);
  const routeRef = useRef<WorkspaceRoute>(route);
  const historyDepthRef = useRef(0);
  const overlayHistoryActiveRef = useRef(false);
  const ignoringNextPopRef = useRef(false);

  routeRef.current = route;
  latestRetryableIdRef.current = latestRetryableId;

  const hasAppOverlay =
    pilihPelangganOpen ||
    aboutOpen ||
    logoutConfirmOpen ||
    editingTxState !== null;

  const closeAllOverlaysState = useCallback(() => {
    setPilihPelangganOpen(false);
    setAboutOpen(false);
    setLogoutConfirmOpen(false);
    setEditingTxState(null);
  }, []);

  const navigateTo = useCallback(
    (nextRoute: WorkspaceRoute, options?: { replace?: boolean }) => {
      closeAllOverlaysState();
      routeRef.current = nextRoute;
      setRoute(nextRoute);

      if (typeof window === 'undefined') {
        return;
      }

      if (overlayHistoryActiveRef.current || options?.replace) {
        overlayHistoryActiveRef.current = false;
        const state: KasboninHistoryState = {
          __kasbonin: true,
          depth: historyDepthRef.current,
          route: nextRoute,
        };
        window.history.replaceState(state, '');
      } else {
        historyDepthRef.current += 1;
        const state: KasboninHistoryState = {
          __kasbonin: true,
          depth: historyDepthRef.current,
          route: nextRoute,
        };
        window.history.pushState(state, '');
      }
    },
    [closeAllOverlaysState],
  );

  const goBack = useCallback(
    (fallbackRoute: WorkspaceRoute) => {
      closeAllOverlaysState();
      if (typeof window !== 'undefined' && historyDepthRef.current > 0) {
        window.history.back();
        return;
      }
      navigateTo(fallbackRoute, { replace: true });
    },
    [closeAllOverlaysState, navigateTo],
  );

  const handleBukaPengingat = useCallback(() => {
    setPengingatSignal((current) => current + 1);
    navigateTo({ name: 'beranda' }, { replace: true });
  }, [navigateTo]);

  usePengingatNotif({
    idWarung: session.idWarung,
    onBukaPengingat: handleBukaPengingat,
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
      document.querySelector('.app-shell-frame')?.scrollTo(0, 0);
    }
  }, [route]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const baseState: KasboninHistoryState = {
      __kasbonin: true,
      depth: 0,
      route: { name: 'beranda' },
    };
    window.history.replaceState(baseState, '');
    historyDepthRef.current = 0;
    overlayHistoryActiveRef.current = false;

    const initialShortcutAction = consumeShortcutActionFromWindow();
    if (initialShortcutAction === 'pengaturan') {
      navigateTo({ name: 'pengaturan' });
    } else if (initialShortcutAction === 'catat-kasbon') {
      setPilihPelangganOpen(true);
    }

    const handlePopState = (event: PopStateEvent) => {
      const state = (event.state ?? null) as Partial<KasboninHistoryState> | null;
      const nextDepth =
        typeof state?.depth === 'number'
          ? state.depth
          : Math.max(0, historyDepthRef.current - 1);

      if (ignoringNextPopRef.current) {
        ignoringNextPopRef.current = false;
        historyDepthRef.current = nextDepth;
        return;
      }

      const shortcutAction = consumeShortcutActionFromWindow();
      if (shortcutAction === 'pengaturan') {
        closeAllOverlaysState();
        overlayHistoryActiveRef.current = false;
        routeRef.current = { name: 'pengaturan' };
        setRoute({ name: 'pengaturan' });
        return;
      }
      if (shortcutAction === 'catat-kasbon') {
        closeAllOverlaysState();
        overlayHistoryActiveRef.current = false;
        routeRef.current = { name: 'beranda' };
        setRoute({ name: 'beranda' });
        setPilihPelangganOpen(true);
        return;
      }

      if (overlayHistoryActiveRef.current) {
        closeAllOverlaysState();
        overlayHistoryActiveRef.current = false;
        historyDepthRef.current = nextDepth;
        return;
      }

      closeAllOverlaysState();
      if (state?.__kasbonin && state.route) {
        historyDepthRef.current = nextDepth;
        routeRef.current = state.route;
        setRoute(state.route);
      } else {
        historyDepthRef.current = 0;
        const berandaRoute: WorkspaceRoute = { name: 'beranda' };
        routeRef.current = berandaRoute;
        setRoute(berandaRoute);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [closeAllOverlaysState, navigateTo]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    if (hasAppOverlay && !overlayHistoryActiveRef.current) {
      historyDepthRef.current += 1;
      overlayHistoryActiveRef.current = true;
      const overlayState: KasboninHistoryState = {
        __kasbonin: true,
        depth: historyDepthRef.current,
        route: routeRef.current,
        overlay: true,
      };
      window.history.pushState(overlayState, '');
    } else if (!hasAppOverlay && overlayHistoryActiveRef.current) {
      overlayHistoryActiveRef.current = false;
      ignoringNextPopRef.current = true;
      window.history.back();
    }
  }, [hasAppOverlay]);

  const handleSessionExpired = useCallback(
    async (customMessage?: string) => {
      overlayHistoryActiveRef.current = false;
      closeAllOverlaysState();
      const { preservedOfflineData, pendingCount: remainingPending } = await onExpireSession();
      clearToasts();
      showToast({
        message:
          customMessage ??
          (preservedOfflineData
            ? `Sesi berakhir. ${remainingPending} catatan offline tetap aman di HP — silakan masuk kembali.`
            : 'Sesi berakhir. Silakan masuk kembali.'),
        tone: 'info',
      });
    },
    [clearToasts, closeAllOverlaysState, onExpireSession, showToast],
  );

  const runPushSync = useCallback(async () => {
    lastAutoSyncedIdRef.current = latestRetryableIdRef.current;
    return triggerSync();
  }, [triggerSync]);

  // Sinkronisasi awal saat membuka workspace dalam kondisi online
  useEffect(() => {
    if (!isOnline || initialSyncWarungIdRef.current === session.idWarung) return;

    let active = true;
    async function syncInitial() {
      const pushResult = await runPushSync();
      if (!active) return;
      if (pushResult.error === 'HTTP 401') {
        await handleSessionExpired();
        return;
      }
      if (pushResult.accountDisabled) {
        await handleSessionExpired(
          'Akun warung sedang dinonaktifkan oleh Admin. Data offline tetap aman di HP.',
        );
        return;
      }

      const pullResult = await pullCloud();
      if (!active) return;
      if (pullResult.error === 'HTTP 401') {
        await handleSessionExpired();
        return;
      }
      if (pullResult.accountDisabled) {
        await handleSessionExpired(
          'Akun warung sedang dinonaktifkan oleh Admin. Data offline tetap aman di HP.',
        );
        return;
      }

      initialSyncWarungIdRef.current = session.idWarung;
    }

    void syncInitial();
    return () => {
      active = false;
    };
  }, [handleSessionExpired, isOnline, pullCloud, runPushSync, session.idWarung]);

  // Auto-sync & verifikasi sesi ketika perangkat kembali online
  useEffect(() => {
    const previouslyOnline = wasOnlineRef.current;
    wasOnlineRef.current = isOnline;

    if (previouslyOnline || !isOnline) {
      return;
    }

    lastAutoSyncedIdRef.current = null;
    let active = true;
    async function handleReconnect() {
      const pushResult = await runPushSync();
      if (!active) return;

      if (pushResult.error === 'HTTP 401') {
        await handleSessionExpired();
        return;
      }
      if (pushResult.accountDisabled) {
        await handleSessionExpired(
          'Akun warung sedang dinonaktifkan oleh Admin. Data offline tetap aman di HP.',
        );
        return;
      }

      if (pushResult.syncedCount > 0) {
        showToast({
          message: `${pushResult.syncedCount} catatan tersinkron otomatis`,
          tone: 'success',
        });
      } else if (pushResult.quotaExceeded) {
        showToast({
          message: 'Kuota penyimpanan penuh. Periksa detailnya di Pengaturan Akun.',
          tone: 'danger',
        });
      }

      const pullResult = await pullCloud();
      if (!active) return;

      if (pullResult.error === 'HTTP 401') {
        await handleSessionExpired();
        return;
      }
      if (pullResult.accountDisabled) {
        await handleSessionExpired(
          'Akun warung sedang dinonaktifkan oleh Admin. Data offline tetap aman di HP.',
        );
        return;
      }
    }

    void handleReconnect();
    return () => {
      active = false;
    };
  }, [
    handleSessionExpired,
    isOnline,
    pullCloud,
    runPushSync,
    showToast,
  ]);

  // Auto-sync debounce ringan (~650ms) setiap kali ada antrean retryable saat online
  useEffect(() => {
    if (!isOnline || isSyncing) {
      return;
    }

    if (latestRetryableId === null) {
      lastAutoSyncedIdRef.current = null;
      return;
    }

    if (latestRetryableId === lastAutoSyncedIdRef.current) {
      return;
    }

    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        const pushResult = await runPushSync();
        if (!active) return;
        if (pushResult.error === 'HTTP 401') {
          await handleSessionExpired();
        } else if (pushResult.accountDisabled) {
          await handleSessionExpired(
            'Akun warung sedang dinonaktifkan oleh Admin. Data offline tetap aman di HP.',
          );
        } else if (pushResult.quotaExceeded) {
          showToast({
            message: 'Kuota penyimpanan warung penuh. Periksa di Pengaturan Akun.',
            tone: 'danger',
          });
        }
      })();
    }, 650);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [handleSessionExpired, isOnline, isSyncing, latestRetryableId, runPushSync, showToast]);

  const handleLogoutConfirm = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    let loggedOutServer = false;
    try {
      if (syncManager.cekKoneksi()) {
        await logoutWarung();
        loggedOutServer = true;
      }
    } catch {
      // Tetap bersihkan sesi lokal jika request logout gagal
    } finally {
      await onClearSession({ markPendingLogout: !loggedOutServer });
      setIsLoggingOut(false);
      overlayHistoryActiveRef.current = false;
      closeAllOverlaysState();
      clearToasts();
      showToast({
        message: 'Berhasil keluar dari akun',
        tone: 'success',
      });
    }
  };

  const handleManualSync = async () => {
    if (!isOnline) {
      showToast({
        message: 'Perangkat sedang offline. Sinkronisasi otomatis saat online.',
        tone: 'info',
      });
      return;
    }

    const pushResult = await runPushSync();
    if (pushResult.error === 'HTTP 401') {
      await handleSessionExpired();
      return;
    }
    if (pushResult.accountDisabled) {
      await handleSessionExpired(
        'Akun warung sedang dinonaktifkan oleh Admin. Data offline tetap aman di HP.',
      );
      return;
    }

    const pullResult = await pullCloud();
    if (pullResult.error === 'HTTP 401') {
      await handleSessionExpired();
      return;
    }
    if (pullResult.accountDisabled) {
      await handleSessionExpired(
        'Akun warung sedang dinonaktifkan oleh Admin. Data offline tetap aman di HP.',
      );
      return;
    }

    if (pushResult.quotaExceeded) {
      showToast({
        message: 'Kuota penyimpanan penuh. Cek detail item gagal di Pengaturan Akun.',
        tone: 'danger',
      });
      return;
    }

    if ((pushResult.permanentFailedCount ?? 0) > 0) {
      showToast({
        message: `${pushResult.permanentFailedCount} perubahan ditolak server. Periksa di Pengaturan Akun.`,
        tone: 'danger',
      });
      return;
    }

    if (pushResult.failedCount > 0 || !pullResult.success) {
      showToast({
        message: 'Sebagian data belum tersinkron. Coba lagi saat koneksi stabil.',
        tone: 'danger',
      });
      return;
    }

    showToast({
      message:
        pushResult.syncedCount > 0
          ? `${pushResult.syncedCount} perubahan tersinkron ke cloud`
          : 'Data warung sudah sinkron',
      tone: 'success',
    });
  };

  const handleSelectMainTab = (tab: MainTabId) => {
    const nextRoute: WorkspaceRoute =
      tab === 'rekap'
        ? { name: 'rekap-mingguan' }
        : tab === 'akun'
          ? { name: 'pengaturan' }
          : { name: 'beranda' };
    const isMainTab =
      route.name === 'beranda' || route.name === 'rekap-mingguan' || route.name === 'pengaturan';
    navigateTo(nextRoute, { replace: isMainTab });
  };

  const renderBottomNav = (activeTab: MainTabId) => (
    <BottomNavBar
      activeTab={activeTab}
      hasAccountAlert={failedCount > 0}
      onSelectTab={handleSelectMainTab}
    />
  );

  return (
    <>
      <Suspense fallback={<RouteLoadingFallback />}>
        {route.name === 'rekap-mingguan' ? (
          <RekapMingguanScreen
            key="rekap-mingguan"
            session={session}
            bottomNav={renderBottomNav('rekap')}
            onSelectPelanggan={(idPelanggan) =>
              navigateTo({ name: 'detail-pelanggan', idPelanggan })
            }
          />
        ) : route.name === 'pengaturan' ? (
          <PengaturanAkunScreen
            key="pengaturan"
            session={session}
            adminWhatsapp={adminWhatsapp}
            bottomNav={renderBottomNav('akun')}
            onOpenAbout={() => setAboutOpen(true)}
            onSessionUpdated={onSetSession}
            onUpdateNamaLokal={onUpdateNamaWarung}
            onManualSync={handleManualSync}
            onRequestLogout={() => setLogoutConfirmOpen(true)}
            onSessionExpired={() => handleSessionExpired()}
          />
        ) : route.name === 'catat-kasbon-baru' ? (
          <CatatKasbonScreen
            key={`catat-kasbon-baru-${route.draftPelanggan.nama}`}
            idWarung={session.idWarung}
            draftPelanggan={route.draftPelanggan}
            onBack={() => goBack({ name: 'beranda' })}
            onSuccess={(createdIdPelanggan) =>
              navigateTo(
                { name: 'detail-pelanggan', idPelanggan: createdIdPelanggan },
                { replace: true },
              )
            }
          />
        ) : route.name === 'catat-kasbon' ? (
          <CatatKasbonScreen
            key={`catat-kasbon-${route.idPelanggan}`}
            idWarung={session.idWarung}
            idPelanggan={route.idPelanggan}
            onBack={() =>
              goBack({ name: 'detail-pelanggan', idPelanggan: route.idPelanggan })
            }
            onSuccess={(targetIdPelanggan) =>
              goBack({ name: 'detail-pelanggan', idPelanggan: targetIdPelanggan })
            }
          />
        ) : route.name === 'bayar-cicil' ? (
          <BayarCicilScreen
            key={`bayar-cicil-${route.idPelanggan}`}
            idWarung={session.idWarung}
            idPelanggan={route.idPelanggan}
            onBack={() =>
              goBack({ name: 'detail-pelanggan', idPelanggan: route.idPelanggan })
            }
            onSuccess={() =>
              goBack({ name: 'detail-pelanggan', idPelanggan: route.idPelanggan })
            }
          />
        ) : route.name === 'pratinjau-nota' ? (
          <PratinjauNotaScreen
            key={`pratinjau-nota-${route.idPelanggan}`}
            warungName={session.namaWarung}
            idPelanggan={route.idPelanggan}
            onBack={() =>
              goBack({ name: 'detail-pelanggan', idPelanggan: route.idPelanggan })
            }
          />
        ) : route.name === 'detail-pelanggan' ? (
          <DetailPelangganScreen
            key={`detail-pelanggan-${route.idPelanggan}`}
            warungName={session.namaWarung}
            idPelanggan={route.idPelanggan}
            onBack={() => goBack({ name: 'beranda' })}
            onCatatKasbon={(pelanggan) => {
              setEditingTxState(null);
              navigateTo({ name: 'catat-kasbon', idPelanggan: pelanggan.idPelanggan });
            }}
            onBayarCicil={(pelanggan) => {
              setEditingTxState(null);
              navigateTo({ name: 'bayar-cicil', idPelanggan: pelanggan.idPelanggan });
            }}
            onLihatNota={(pelanggan) => {
              setEditingTxState(null);
              navigateTo({ name: 'pratinjau-nota', idPelanggan: pelanggan.idPelanggan });
            }}
            onEditTransaksi={(tx, pelanggan) =>
              setEditingTxState({ transaksi: tx, pelanggan })
            }
          />
        ) : (
          <BerandaScreen
            key="beranda"
            session={session}
            bottomNav={renderBottomNav('beranda')}
            onOpenCatatKasbon={() => setPilihPelangganOpen(true)}
            onSelectPelanggan={(pelanggan) =>
              navigateTo({ name: 'detail-pelanggan', idPelanggan: pelanggan.idPelanggan })
            }
            onManualSync={handleManualSync}
            openPengingatSignal={pengingatSignal}
          />
        )}
      </Suspense>

      {pilihPelangganOpen ? (
        <Suspense fallback={null}>
          <PilihPelangganSheet
            open={pilihPelangganOpen}
            idWarung={session.idWarung}
            onClose={() => setPilihPelangganOpen(false)}
            onSelectExisting={(pelanggan) =>
              navigateTo({ name: 'catat-kasbon', idPelanggan: pelanggan.idPelanggan })
            }
            onCreateNewDraft={(draftPelanggan) =>
              navigateTo({ name: 'catat-kasbon-baru', draftPelanggan })
            }
          />
        </Suspense>
      ) : null}

      {editingTxState !== null ? (
        <Suspense fallback={null}>
          <EditTransaksiModal
            open
            transaksi={editingTxState.transaksi}
            pelanggan={editingTxState.pelanggan}
            onClose={() => setEditingTxState(null)}
          />
        </Suspense>
      ) : null}

      <AboutAppModal open={aboutOpen} onClose={() => setAboutOpen(false)} />

      <LogoutConfirmDialog
        open={logoutConfirmOpen}
        pendingCount={pendingCount}
        loading={isLoggingOut}
        onConfirm={handleLogoutConfirm}
        onCancel={() => {
          if (!isLoggingOut) setLogoutConfirmOpen(false);
        }}
      />
    </>
  );
}

function KasboninRoot() {
  useTheme();
  useEffect(() => {
    initPwaInstallListeners();
  }, []);
  const {
    session,
    adminWhatsapp,
    isLoading,
    isAuthenticated,
    setSession,
    setAdminSession,
    clearAdminSession,
    updateNamaWarung,
    refreshSession,
    clearSession,
    expireSession,
  } = useWarungSession();
  const { toasts, showToast, clearToasts, dismissToast } = useToast();

  const handleAuthenticated = async (result: AuthLoginResponse) => {
    if (result.role === 'admin' && result.admin) {
      setAdminSession({
        role: 'admin',
        username: result.admin.username,
        loggedInAt: new Date().toISOString(),
      });
      return;
    }

    if (result.role === 'warung' && result.warung) {
      await setSession({
        role: 'warung',
        idWarung: result.warung.idWarung,
        namaWarung: result.warung.namaWarung,
        nomorWa: result.warung.nomorWa,
        isActive: result.warung.isActive,
        accountStatus: result.warung.accountStatus,
        loggedInAt: new Date().toISOString(),
      });
      // Ambil info adminWhatsapp privat (bila diisi Admin) setelah login warung
      void refreshSession();
    }
  };

  const handleAdminLogout = async () => {
    try {
      if (syncManager.cekKoneksi()) {
        await logoutWarung();
      }
    } catch {
      // Tetap akhiri sesi Admin di UI tanpa menyentuh IndexedDB warung
    } finally {
      clearAdminSession();
      clearToasts();
      showToast({
        message: 'Berhasil keluar dari Panel Admin',
        tone: 'success',
      });
    }
  };

  const handleAdminSessionExpired = async () => {
    clearAdminSession();
    clearToasts();
    showToast({
      message: 'Sesi Admin telah berakhir (maks. 24 jam). Silakan masuk kembali.',
      tone: 'info',
    });
  };

  return (
    <>
      {isLoading ? (
        <AppShell contentClassName="justify-center items-center py-10">
          <MascotLoader size="md" label="Memuat sesi..." />
        </AppShell>
      ) : !isAuthenticated || !session ? (
        <Suspense fallback={<RouteLoadingFallback />}>
          <AuthFlow onAuthenticated={handleAuthenticated} />
        </Suspense>
      ) : isAdminSession(session) ? (
        <Suspense fallback={<AdminLoadingFallback />}>
          <AdminWorkspace
            session={session}
            onLogout={handleAdminLogout}
            onSessionExpired={handleAdminSessionExpired}
          />
        </Suspense>
      ) : (
        <AuthenticatedWorkspace
          session={session}
          adminWhatsapp={adminWhatsapp}
          onSetSession={setSession}
          onUpdateNamaWarung={updateNamaWarung}
          onClearSession={clearSession}
          onExpireSession={expireSession}
        />
      )}

      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <KasboninRoot />
      </ToastProvider>
    </ErrorBoundary>
  );
}

export default App;
