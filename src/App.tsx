import { useCallback, useEffect, useRef, useState } from 'react';
import { AppShell } from './components/layout';
import { AppLogo, ClayCard, ToastViewport } from './components/ui';
import { AuthFlow, logoutWarung } from './features/auth';
import { PratinjauNotaScreen } from './features/nota';
import {
  BerandaScreen,
  DetailPelangganScreen,
  TambahPelangganScreen,
} from './features/pelanggan';
import { RekapMingguanScreen } from './features/rekap';
import {
  AboutAppModal,
  LogoutConfirmDialog,
  PengaturanAkunScreen,
  SidebarDrawer,
  ThemePickerSheet,
} from './features/settings';
import {
  BayarCicilScreen,
  CatatKasbonScreen,
  EditTransaksiModal,
} from './features/transaksi';
import {
  ToastProvider,
  initPwaInstallListeners,
  parsePwaShortcutAction,
  stripPwaShortcutActionFromUrl,
  useOnlineStatus,
  useTheme,
  useToast,
  useWarungSession,
} from './hooks';
import { syncManager } from './services/syncManager';
import type { WarungProfile } from './types/api';
import type { Pelanggan, Transaksi, WarungSession } from './types/domain';

type WorkspaceRoute =
  | { name: 'beranda' }
  | { name: 'tambah-pelanggan' }
  | { name: 'detail-pelanggan'; idPelanggan: string }
  | { name: 'catat-kasbon'; idPelanggan: string }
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

function consumeShortcutActionFromWindow(): WorkspaceRoute | null {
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
  return { name: action };
}

function ThemePickerSheetContainer({ onClose }: { onClose: () => void }) {
  const { theme, setTheme, themes } = useTheme();
  const { showToast } = useToast();

  return (
    <ThemePickerSheet
      open
      theme={theme}
      themes={themes}
      onSelectTheme={(nextTheme) => {
        setTheme(nextTheme);
        const chosen = themes.find((item) => item.id === nextTheme);
        showToast({
          message: `Tema ${chosen?.label ?? nextTheme} diaktifkan`,
          tone: 'success',
        });
      }}
      onClose={onClose}
    />
  );
}

interface AuthenticatedWorkspaceProps {
  session: WarungSession;
  onSetSession: (nextSession: WarungSession) => Promise<void>;
  onUpdateNamaWarung: (namaWarung: string) => Promise<WarungSession | null>;
  onRefreshSession: () => Promise<WarungSession | null>;
  onClearSession: (options?: { markPendingLogout?: boolean }) => Promise<void>;
}

function AuthenticatedWorkspace({
  session,
  onSetSession,
  onUpdateNamaWarung,
  onRefreshSession,
  onClearSession,
}: AuthenticatedWorkspaceProps) {
  const { isOnline, pendingCount, triggerSync, pullCloud } = useOnlineStatus();
  const { showToast, clearToasts } = useToast();

  const [route, setRoute] = useState<WorkspaceRoute>({ name: 'beranda' });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [themeSheetOpen, setThemeSheetOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [editingTxState, setEditingTxState] = useState<{
    transaksi: Transaksi;
    pelanggan: Pelanggan;
  } | null>(null);

  const initialSyncWarungIdRef = useRef<string | null>(null);
  const wasOnlineRef = useRef(isOnline);
  const routeRef = useRef<WorkspaceRoute>(route);
  const historyDepthRef = useRef(0);
  const overlayHistoryActiveRef = useRef(false);
  const ignoringNextPopRef = useRef(false);

  routeRef.current = route;

  const hasAppOverlay =
    sidebarOpen ||
    themeSheetOpen ||
    aboutOpen ||
    logoutConfirmOpen ||
    editingTxState !== null;

  const closeAllOverlaysState = useCallback(() => {
    setSidebarOpen(false);
    setThemeSheetOpen(false);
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

    const initialShortcutRoute = consumeShortcutActionFromWindow();
    if (initialShortcutRoute) {
      navigateTo(initialShortcutRoute);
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

      const shortcutRoute = consumeShortcutActionFromWindow();
      if (shortcutRoute) {
        closeAllOverlaysState();
        overlayHistoryActiveRef.current = false;
        routeRef.current = shortcutRoute;
        setRoute(shortcutRoute);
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

  const handleSessionExpired = useCallback(async () => {
    overlayHistoryActiveRef.current = false;
    closeAllOverlaysState();
    await onClearSession();
    clearToasts();
    showToast({
      message: 'Sesi berakhir. Silakan masuk kembali.',
      tone: 'info',
    });
  }, [clearToasts, closeAllOverlaysState, onClearSession, showToast]);

  // Sinkronisasi awal saat membuka workspace dalam kondisi online
  useEffect(() => {
    if (!isOnline || initialSyncWarungIdRef.current === session.idWarung) return;

    let active = true;
    async function syncInitial() {
      const pushResult = await triggerSync();
      if (!active) return;
      if (pushResult.error === 'HTTP 401') {
        await handleSessionExpired();
        return;
      }

      const pullResult = await pullCloud();
      if (!active) return;
      if (pullResult.error === 'HTTP 401') {
        await handleSessionExpired();
        return;
      }

      initialSyncWarungIdRef.current = session.idWarung;
    }

    void syncInitial();
    return () => {
      active = false;
    };
  }, [handleSessionExpired, isOnline, pullCloud, session.idWarung, triggerSync]);

  // Auto-sync & verifikasi sesi ketika perangkat kembali online
  useEffect(() => {
    const previouslyOnline = wasOnlineRef.current;
    wasOnlineRef.current = isOnline;

    if (previouslyOnline || !isOnline) {
      return;
    }

    let active = true;
    async function handleReconnect() {
      const pushResult = await triggerSync();
      if (!active) return;

      if (pushResult.error === 'HTTP 401') {
        await handleSessionExpired();
        return;
      }

      if (pushResult.syncedCount > 0) {
        showToast({
          message: `${pushResult.syncedCount} catatan tersinkron otomatis`,
          tone: 'success',
        });
      }

      const pullResult = await pullCloud();
      if (!active) return;

      if (pullResult.error === 'HTTP 401') {
        await handleSessionExpired();
        return;
      }

      const refreshed = await onRefreshSession();
      if (!refreshed && syncManager.cekKoneksi()) {
        clearToasts();
        showToast({
          message: 'Sesi berakhir. Silakan masuk kembali.',
          tone: 'info',
        });
      }
    }

    void handleReconnect();
    return () => {
      active = false;
    };
  }, [
    clearToasts,
    handleSessionExpired,
    isOnline,
    onRefreshSession,
    pullCloud,
    showToast,
    triggerSync,
  ]);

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

    const pushResult = await triggerSync();
    if (pushResult.error === 'HTTP 401') {
      await handleSessionExpired();
      return;
    }

    const pullResult = await pullCloud();
    if (pullResult.error === 'HTTP 401') {
      await handleSessionExpired();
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

  return (
    <>
      {route.name === 'rekap-mingguan' ? (
        <RekapMingguanScreen
          session={session}
          onBack={() => goBack({ name: 'beranda' })}
          onSelectPelanggan={(idPelanggan) =>
            navigateTo({ name: 'detail-pelanggan', idPelanggan })
          }
        />
      ) : route.name === 'pengaturan' ? (
        <PengaturanAkunScreen
          session={session}
          onBack={() => goBack({ name: 'beranda' })}
          onSessionUpdated={onSetSession}
          onUpdateNamaLokal={onUpdateNamaWarung}
          onManualSync={handleManualSync}
          onRequestLogout={() => setLogoutConfirmOpen(true)}
          onSessionExpired={handleSessionExpired}
        />
      ) : route.name === 'tambah-pelanggan' ? (
        <TambahPelangganScreen
          idWarung={session.idWarung}
          onBack={() => goBack({ name: 'beranda' })}
          onSuccess={(created) =>
            navigateTo(
              { name: 'detail-pelanggan', idPelanggan: created.idPelanggan },
              { replace: true },
            )
          }
        />
      ) : route.name === 'catat-kasbon' ? (
        <CatatKasbonScreen
          idWarung={session.idWarung}
          idPelanggan={route.idPelanggan}
          onBack={() =>
            goBack({ name: 'detail-pelanggan', idPelanggan: route.idPelanggan })
          }
          onSuccess={() =>
            goBack({ name: 'detail-pelanggan', idPelanggan: route.idPelanggan })
          }
        />
      ) : route.name === 'bayar-cicil' ? (
        <BayarCicilScreen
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
          warungName={session.namaWarung}
          idPelanggan={route.idPelanggan}
          onBack={() =>
            goBack({ name: 'detail-pelanggan', idPelanggan: route.idPelanggan })
          }
        />
      ) : route.name === 'detail-pelanggan' ? (
        <DetailPelangganScreen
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
          session={session}
          onOpenSidebar={() => setSidebarOpen(true)}
          onAddPelanggan={() => navigateTo({ name: 'tambah-pelanggan' })}
          onSelectPelanggan={(pelanggan) =>
            navigateTo({ name: 'detail-pelanggan', idPelanggan: pelanggan.idPelanggan })
          }
          onManualSync={handleManualSync}
        />
      )}

      <EditTransaksiModal
        open={editingTxState !== null}
        transaksi={editingTxState?.transaksi ?? null}
        pelanggan={editingTxState?.pelanggan ?? null}
        onClose={() => setEditingTxState(null)}
      />

      <SidebarDrawer
        open={sidebarOpen}
        namaWarung={session.namaWarung}
        onClose={() => setSidebarOpen(false)}
        onOpenRekap={() => navigateTo({ name: 'rekap-mingguan' })}
        onOpenSettings={() => navigateTo({ name: 'pengaturan' })}
        onOpenTheme={() => setThemeSheetOpen(true)}
        onOpenAbout={() => setAboutOpen(true)}
        onRequestLogout={() => setLogoutConfirmOpen(true)}
      />

      {themeSheetOpen ? (
        <ThemePickerSheetContainer onClose={() => setThemeSheetOpen(false)} />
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
    isLoading,
    isAuthenticated,
    setSession,
    updateNamaWarung,
    refreshSession,
    clearSession,
  } = useWarungSession();
  const { toasts, dismissToast } = useToast();

  const handleAuthenticated = async (warung: WarungProfile) => {
    await setSession({
      idWarung: warung.idWarung,
      namaWarung: warung.namaWarung,
      loggedInAt: new Date().toISOString(),
    });
  };

  return (
    <>
      {isLoading ? (
        <AppShell contentClassName="justify-center items-center py-10">
          <ClayCard padding="lg" className="w-full text-center flex flex-col items-center gap-3">
            <AppLogo size="md" />
            <p className="m-0 text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
              Memuat sesi warung...
            </p>
          </ClayCard>
        </AppShell>
      ) : !isAuthenticated || !session ? (
        <AuthFlow onAuthenticated={handleAuthenticated} />
      ) : (
        <AuthenticatedWorkspace
          session={session}
          onSetSession={setSession}
          onUpdateNamaWarung={updateNamaWarung}
          onRefreshSession={refreshSession}
          onClearSession={clearSession}
        />
      )}

      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export function App() {
  return (
    <ToastProvider>
      <KasboninRoot />
    </ToastProvider>
  );
}

export default App;
