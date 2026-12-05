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
  | { name: 'pengaturan' };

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
  const { isOnline, isSyncing, pendingCount, triggerSync, pullCloud } = useOnlineStatus();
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

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
  }, [route]);

  const applyShortcutRoute = useCallback(() => {
    const shortcutRoute = consumeShortcutActionFromWindow();
    if (!shortcutRoute) {
      return;
    }
    setSidebarOpen(false);
    setThemeSheetOpen(false);
    setAboutOpen(false);
    setLogoutConfirmOpen(false);
    setEditingTxState(null);
    setRoute(shortcutRoute);
  }, []);

  useEffect(() => {
    applyShortcutRoute();
    if (typeof window === 'undefined') {
      return;
    }
    window.addEventListener('popstate', applyShortcutRoute);
    return () => {
      window.removeEventListener('popstate', applyShortcutRoute);
    };
  }, [applyShortcutRoute]);

  const handleSessionExpired = useCallback(async () => {
    setSidebarOpen(false);
    setThemeSheetOpen(false);
    setAboutOpen(false);
    setLogoutConfirmOpen(false);
    setEditingTxState(null);
    await onClearSession();
    clearToasts();
    showToast({
      message: 'Sesi berakhir. Silakan masuk kembali.',
      tone: 'info',
    });
  }, [clearToasts, onClearSession, showToast]);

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
      setLogoutConfirmOpen(false);
      setSidebarOpen(false);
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
      {route.name === 'pengaturan' ? (
        <PengaturanAkunScreen
          session={session}
          onBack={() => setRoute({ name: 'beranda' })}
          onSessionUpdated={onSetSession}
          onUpdateNamaLokal={onUpdateNamaWarung}
          onManualSync={handleManualSync}
          onRequestLogout={() => setLogoutConfirmOpen(true)}
          onSessionExpired={handleSessionExpired}
        />
      ) : route.name === 'tambah-pelanggan' ? (
        <TambahPelangganScreen
          idWarung={session.idWarung}
          onBack={() => setRoute({ name: 'beranda' })}
          onSuccess={(created) =>
            setRoute({ name: 'detail-pelanggan', idPelanggan: created.idPelanggan })
          }
        />
      ) : route.name === 'catat-kasbon' ? (
        <CatatKasbonScreen
          idWarung={session.idWarung}
          idPelanggan={route.idPelanggan}
          onBack={() => setRoute({ name: 'detail-pelanggan', idPelanggan: route.idPelanggan })}
          onSuccess={() => setRoute({ name: 'detail-pelanggan', idPelanggan: route.idPelanggan })}
        />
      ) : route.name === 'bayar-cicil' ? (
        <BayarCicilScreen
          idWarung={session.idWarung}
          idPelanggan={route.idPelanggan}
          onBack={() => setRoute({ name: 'detail-pelanggan', idPelanggan: route.idPelanggan })}
          onSuccess={() => setRoute({ name: 'detail-pelanggan', idPelanggan: route.idPelanggan })}
        />
      ) : route.name === 'pratinjau-nota' ? (
        <PratinjauNotaScreen
          warungName={session.namaWarung}
          idPelanggan={route.idPelanggan}
          onBack={() => setRoute({ name: 'detail-pelanggan', idPelanggan: route.idPelanggan })}
        />
      ) : route.name === 'detail-pelanggan' ? (
        <DetailPelangganScreen
          idPelanggan={route.idPelanggan}
          onBack={() => {
            setEditingTxState(null);
            setRoute({ name: 'beranda' });
          }}
          onCatatKasbon={(pelanggan) => {
            setEditingTxState(null);
            setRoute({ name: 'catat-kasbon', idPelanggan: pelanggan.idPelanggan });
          }}
          onBayarCicil={(pelanggan) => {
            setEditingTxState(null);
            setRoute({ name: 'bayar-cicil', idPelanggan: pelanggan.idPelanggan });
          }}
          onLihatNota={(pelanggan) => {
            setEditingTxState(null);
            setRoute({ name: 'pratinjau-nota', idPelanggan: pelanggan.idPelanggan });
          }}
          onEditTransaksi={(tx, pelanggan) =>
            setEditingTxState({ transaksi: tx, pelanggan })
          }
        />
      ) : (
        <BerandaScreen
          session={session}
          onOpenSidebar={() => setSidebarOpen(true)}
          onAddPelanggan={() => setRoute({ name: 'tambah-pelanggan' })}
          onSelectPelanggan={(pelanggan) =>
            setRoute({ name: 'detail-pelanggan', idPelanggan: pelanggan.idPelanggan })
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
        isOnline={isOnline}
        isSyncing={isSyncing}
        pendingCount={pendingCount}
        onClose={() => setSidebarOpen(false)}
        onOpenSettings={() => setRoute({ name: 'pengaturan' })}
        onOpenTheme={() => setThemeSheetOpen(true)}
        onSyncNow={() => void handleManualSync()}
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
