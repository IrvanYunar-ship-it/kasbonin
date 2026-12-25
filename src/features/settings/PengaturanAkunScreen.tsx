import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  AlertTriangle,
  Bell,
  ChevronRight,
  Download,
  ExternalLink,
  Info,
  Lock,
  LogOut,
  MessageCircle,
  Moon,
  RefreshCw,
  Smartphone,
  Sun,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { AppShell, TopBar } from '../../components/layout';
import {
  Badge,
  ClayButton,
  ClayCard,
  ClayInput,
} from '../../components/ui';
import { useOnlineStatus, usePwaInstall, useTheme, useToast } from '../../hooks';
import { bersihkanAntreanNamaWarung } from '../../services/kasbonService';
import { buatTautanWa, buatTeksWaBantuanAdmin } from '../../services/notaPrinter';
import {
  bacaPrefPengingat,
  mintaIzinNotifikasi,
  statusIzinNotifikasi,
  tulisPrefPengingat,
} from '../../services/pengingatNotif';
import { isValidNomorWa, normalisasiNomorWa } from '../../services/saldo';
import type { AuthMePatchRequest } from '../../types/api';
import type { SyncQueueItem, WarungSession } from '../../types/domain';
import { ChangePasswordModal } from './ChangePasswordModal';
import { InstallGuideModal } from './InstallGuideModal';
import { SettingsApiError, updateProfilWarungServer } from './settingsApi';
import {
  APP_VERSION,
  detectProfilChanges,
  formatLastSynced,
  validateProfilWarungForm,
  type ProfilWarungFormErrors,
} from './settingsUtils';

function describeFailedQueueItem(item: SyncQueueItem): string {
  if (item.entityType === 'warung') {
    const nama = typeof item.payload?.namaWarung === 'string' ? item.payload.namaWarung.trim() : '';
    return nama ? `Ubah Nama Warung "${nama}"` : 'Ubah Nama Warung';
  }
  if (item.entityType === 'pelanggan') {
    const nama = typeof item.payload?.nama === 'string' ? item.payload.nama.trim() : '';
    return item.action === 'delete'
      ? 'Hapus Pelanggan'
      : nama
        ? `Data Pelanggan "${nama}"`
        : 'Data Pelanggan';
  }
  return item.action === 'delete' ? 'Hapus Transaksi' : 'Catatan Transaksi';
}

function getFailedItemHint(item: SyncQueueItem): string {
  if (item.failureReason === 'quota_exceeded') {
    return (
      item.failureMessage ??
      'Kuota penyimpanan warung sudah penuh. Hapus foto bukti lama atau hubungi Admin untuk menaikkan kuota.'
    );
  }
  if (item.failureReason === 'account_disabled') {
    return (
      item.failureMessage ??
      'Akun warung sedang dinonaktifkan oleh Admin sehingga sinkronisasi ditolak.'
    );
  }
  return (
    item.failureMessage ??
    'Perubahan ini ditolak server dan perlu diperbaiki atau dibuang.'
  );
}

export interface PengaturanAkunScreenProps {
  session: WarungSession;
  adminWhatsapp?: string | null;
  bottomNav?: ReactNode;
  onOpenAbout?: () => void;
  onSessionUpdated: (nextSession: WarungSession) => Promise<void>;
  onUpdateNamaLokal: (namaWarung: string) => Promise<WarungSession | null>;
  onManualSync: () => Promise<void>;
  onRequestLogout: () => void;
  onSessionExpired: () => Promise<void>;
}

export function PengaturanAkunScreen({
  session,
  adminWhatsapp = null,
  bottomNav,
  onOpenAbout,
  onSessionUpdated,
  onUpdateNamaLokal,
  onManualSync,
  onRequestLogout,
  onSessionExpired,
}: PengaturanAkunScreenProps) {
  const {
    isOnline,
    isSyncing,
    retryableCount,
    failedItems,
    lastSyncedAt,
    pullCloud,
    retryFailedSync,
    discardFailedItem,
  } = useOnlineStatus();
  const { isDark, toggleTheme } = useTheme();
  const { platform, isIos, isSafariIos, isInstalled, canPrompt, isPrompting, promptInstall } =
    usePwaInstall();
  const { showToast } = useToast();

  const [namaWarung, setNamaWarung] = useState(session.namaWarung);
  const [nomorWa, setNomorWa] = useState(session.nomorWa ?? '');
  const [passwordSaatIni, setPasswordSaatIni] = useState('');
  const [formErrors, setFormErrors] = useState<ProfilWarungFormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSavingProfil, setIsSavingProfil] = useState(false);
  const [isResolvingSync, setIsResolvingSync] = useState(false);

  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);

  const [notifPengingatAktif, setNotifPengingatAktif] = useState<boolean>(() =>
    bacaPrefPengingat(),
  );
  const izinNotifikasi = statusIzinNotifikasi();

  const handleToggleNotifPengingat = async () => {
    const next = !notifPengingatAktif;
    tulisPrefPengingat(next);
    setNotifPengingatAktif(next);
    if (!next) {
      showToast({ message: 'Notifikasi pengingat dimatikan', tone: 'success' });
      return;
    }
    if (statusIzinNotifikasi() === 'default') {
      const hasil = await mintaIzinNotifikasi();
      if (hasil === 'granted') {
        showToast({ message: 'Notifikasi pengingat aktif', tone: 'success' });
      } else if (hasil === 'unsupported') {
        showToast({
          message: 'Perangkat ini tidak mendukung notifikasi sistem',
          tone: 'info',
        });
      } else {
        showToast({
          message: 'Izin notifikasi ditolak. Pengingat tetap tampil di dalam aplikasi.',
          tone: 'info',
        });
      }
      return;
    }
    showToast({ message: 'Notifikasi pengingat aktif', tone: 'success' });
  };

  useEffect(() => {
    setNamaWarung(session.namaWarung);
    setNomorWa(session.nomorWa ?? '');
    setPasswordSaatIni('');
  }, [session.namaWarung, session.nomorWa]);

  const currentProfil = {
    namaWarung: session.namaWarung,
    nomorWa: session.nomorWa ?? '',
  };

  const changes = detectProfilChanges({ namaWarung, nomorWa }, currentProfil);

  const clearFieldError = (field: keyof ProfilWarungFormErrors) => {
    if (formErrors[field]) {
      setFormErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (serverError) setServerError(null);
  };

  const handleInstallShortcut = async () => {
    const outcome = await promptInstall();
    if (outcome === 'accepted') {
      showToast({
        message: 'Kasbonin ditambahkan ke layar utama',
        tone: 'success',
      });
      return;
    }
    if (outcome === 'dismissed') {
      showToast({
        message: 'Pemasangan dibatalkan',
        tone: 'info',
      });
      return;
    }
    setInstallGuideOpen(true);
  };

  const handleRetryFailedItems = async () => {
    if (isResolvingSync || isSyncing) return;
    setIsResolvingSync(true);
    try {
      await retryFailedSync();
      await onManualSync();
    } finally {
      setIsResolvingSync(false);
    }
  };

  const handleDiscardFailedItem = async (item: SyncQueueItem) => {
    if (item.id === undefined || isResolvingSync || isSyncing) return;
    setIsResolvingSync(true);
    try {
      await discardFailedItem(item.id);
      if (item.entityType === 'warung' && isOnline) {
        await pullCloud();
      }
      showToast({
        message: 'Item antrean bermasalah dibuang',
        tone: 'info',
      });
    } finally {
      setIsResolvingSync(false);
    }
  };

  const handleSaveProfil = async (event: FormEvent) => {
    event.preventDefault();
    if (isSavingProfil) return;

    if (!changes.hasAnyChange) {
      showToast({
        message: 'Tidak ada perubahan pada profil warung',
        tone: 'info',
      });
      return;
    }

    const validationErrors = validateProfilWarungForm(
      { namaWarung, nomorWa, passwordSaatIni },
      currentProfil,
    );
    setFormErrors(validationErrors);
    setServerError(null);
    if (Object.keys(validationErrors).length > 0) {
      return;
    }

    if (changes.requiresPassword && !isOnline) {
      setServerError('Mengubah nomor HP / WhatsApp memerlukan koneksi internet aktif.');
      return;
    }

    setIsSavingProfil(true);
    try {
      const trimmedNama = namaWarung.trim();
      const payload: AuthMePatchRequest = {};
      if (changes.namaChanged) {
        payload.namaWarung = trimmedNama;
      }
      if (changes.waChanged) {
        const trimmedWa = nomorWa.trim();
        payload.nomorWa = trimmedWa ? normalisasiNomorWa(trimmedWa) : '';
      }
      if (changes.requiresPassword) {
        payload.passwordSaatIni = passwordSaatIni;
      }

      if (isOnline) {
        try {
          const response = await updateProfilWarungServer(payload);
          if (changes.namaChanged) {
            await bersihkanAntreanNamaWarung(session.idWarung);
          }
          await onSessionUpdated({
            ...session,
            namaWarung: response.warung.namaWarung,
            nomorWa: response.warung.nomorWa,
            isActive: response.warung.isActive,
            accountStatus: response.warung.accountStatus,
          });
          setPasswordSaatIni('');
          showToast({
            message: changes.waChanged
              ? 'Profil & nomor HP diperbarui · sesi perangkat lain diputus'
              : 'Profil warung berhasil diperbarui',
            tone: 'success',
          });
          return;
        } catch (err) {
          if (err instanceof SettingsApiError) {
            if (err.status === 401 || err.status === 403) {
              await onSessionExpired();
              return;
            }
            if (err.status === 400 || err.status === 409) {
              setServerError(err.message);
              return;
            }
          }
          if (changes.requiresPassword) {
            setServerError(
              err instanceof Error
                ? err.message
                : 'Gagal memperbarui nomor HP / WhatsApp. Coba lagi saat koneksi stabil.',
            );
            return;
          }
          // Hanya ubah nama warung & jaringan bermasalah: simpan lokal offline-first
        }
      }

      await onUpdateNamaLokal(trimmedNama);
      showToast({
        message: 'Nama warung disimpan lokal · akan disinkronkan saat online',
        tone: 'info',
      });
    } finally {
      setIsSavingProfil(false);
    }
  };

  const hasQuotaError = failedItems.some((item) => item.failureReason === 'quota_exceeded');
  const validAdminWa = adminWhatsapp && isValidNomorWa(adminWhatsapp) ? adminWhatsapp : null;
  const adminHelpUrl = validAdminWa
    ? buatTautanWa(
        validAdminWa,
        buatTeksWaBantuanAdmin({
          namaWarung: session.namaWarung,
          nomorWa: session.nomorWa,
        }),
      )
    : null;

  return (
    <AppShell
      topBar={
        <TopBar
          title="Akun & Pengaturan"
          subtitle="Profil warung, tampilan & sinkronisasi"
        />
      }
      floatingNav
      bottomBar={bottomNav}
      overlay={
        <>
          <ChangePasswordModal
            open={passwordModalOpen}
            isOnline={isOnline}
            onClose={() => setPasswordModalOpen(false)}
            onSessionExpired={onSessionExpired}
          />
          <InstallGuideModal
            open={installGuideOpen}
            onClose={() => setInstallGuideOpen(false)}
            platform={platform}
            isSafariIos={isSafariIos}
          />
        </>
      }
      contentClassName="gap-5 pt-4"
    >
      {/* PROFIL WARUNG */}
      <section className="flex flex-col gap-2">
        <h2
          className="m-0 px-1 text-xs font-semibold uppercase tracking-wider"
          style={{ color: 'var(--text-secondary)' }}
        >
          Profil Warung
        </h2>
        <ClayCard padding="md">
          <form onSubmit={(e) => void handleSaveProfil(e)} noValidate className="flex flex-col gap-3">
            <ClayInput
              label="Nama Warung"
              placeholder="Masukkan nama warung"
              value={namaWarung}
              error={formErrors.namaWarung}
              disabled={isSavingProfil}
              onChange={(e) => {
                setNamaWarung(e.target.value);
                clearFieldError('namaWarung');
              }}
            />

            <ClayInput
              label="Nomor HP / WhatsApp"
              type="tel"
              inputMode="tel"
              placeholder="0812xxxxxxxx"
              value={nomorWa}
              error={formErrors.nomorWa}
              disabled={isSavingProfil}
              onChange={(e) => {
                setNomorWa(e.target.value);
                clearFieldError('nomorWa');
              }}
            />

            {changes.requiresPassword ? (
              <div
                className="rounded-[12px] p-3 flex flex-col gap-2.5"
                style={{
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border)',
                }}
              >
                {!isOnline ? (
                  <div
                    className="flex items-center gap-1.5 text-xs font-semibold"
                    style={{ color: 'var(--debt)' }}
                  >
                    <WifiOff className="w-3.5 h-3.5 shrink-0" />
                    <span>Mengubah nomor HP / WhatsApp membutuhkan internet aktif.</span>
                  </div>
                ) : null}

                <ClayInput
                  type="password"
                  label="Kata Sandi Saat Ini"
                  placeholder="Konfirmasi dengan kata sandi Anda"
                  autoComplete="current-password"
                  helperText="Perubahan nomor HP otomatis memutus sesi di perangkat lain."
                  value={passwordSaatIni}
                  error={formErrors.passwordSaatIni}
                  disabled={isSavingProfil || !isOnline}
                  onChange={(e) => {
                    setPasswordSaatIni(e.target.value);
                    clearFieldError('passwordSaatIni');
                  }}
                />
              </div>
            ) : null}

            {serverError ? (
              <div
                role="alert"
                className="rounded-[10px] px-3 py-2 flex items-start gap-2 text-xs font-semibold"
                style={{
                  background: 'var(--debt-tint)',
                  border: '1px solid var(--debt-border)',
                  color: 'var(--debt)',
                }}
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{serverError}</span>
              </div>
            ) : null}

            <ClayButton
              type="submit"
              variant={changes.hasAnyChange ? 'primary' : 'secondary'}
              size="md"
              fullWidth
              loading={isSavingProfil}
              disabled={
                isSavingProfil ||
                !changes.hasAnyChange ||
                (changes.requiresPassword && !isOnline)
              }
            >
              Simpan Profil
            </ClayButton>
          </form>
        </ClayCard>
      </section>

      {/* DATA & SINKRONISASI */}
      <section className="flex flex-col gap-2">
        <h2
          className="m-0 px-1 text-xs font-semibold uppercase tracking-wider"
          style={{ color: 'var(--text-secondary)' }}
        >
          Data &amp; Sinkronisasi
        </h2>
        <ClayCard padding="md" className="flex flex-col gap-3">
          <div className="flex items-start gap-3">
            <span
              className="w-9 h-9 rounded-[10px] inline-flex items-center justify-center shrink-0"
              style={{
                background: 'var(--primary-tint)',
                color: 'var(--primary)',
              }}
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`.trim()} />
            </span>

            <div className="min-w-0 flex-1">
              <div
                className="text-sm font-bold tracking-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                Sinkronisasi Data
              </div>
              <div
                className="tabular text-xs mt-0.5 leading-snug"
                style={{ color: 'var(--text-secondary)' }}
              >
                {`Terakhir: ${formatLastSynced(lastSyncedAt)}`}
              </div>
              {retryableCount > 0 ? (
                <div
                  className="tabular text-xs font-bold mt-1"
                  style={{ color: 'var(--primary)' }}
                >
                  {`${retryableCount} catatan menunggu sinkron`}
                </div>
              ) : null}
            </div>
          </div>

          {failedItems.length > 0 ? (
            <div
              className="rounded-[12px] p-3 flex flex-col gap-2.5"
              style={{
                background: 'var(--debt-tint)',
                border: '1px solid var(--debt-border)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div
                  className="flex items-center gap-1.5 text-xs font-semibold"
                  style={{ color: 'var(--debt)' }}
                >
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span className="tabular">{`${failedItems.length} perubahan gagal sinkron`}</span>
                </div>
                {hasQuotaError ? <Badge variant="belum_lunas" label="Kuota Penuh" icon={null} /> : null}
              </div>

              <div className="flex flex-col gap-2">
                {failedItems.map((item, idx) => (
                  <div
                    key={item.id ?? `${item.entityType}-${item.entityId}-${idx}`}
                    className="rounded-[10px] px-2.5 py-2 flex items-start justify-between gap-2"
                    style={{
                      background: 'var(--bg-card)',
                      border: '1px solid var(--debt-border)',
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <div
                        className="text-xs font-bold truncate"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {describeFailedQueueItem(item)}
                      </div>
                      <div
                        className="text-[11px] leading-snug mt-0.5"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {getFailedItemHint(item)}
                      </div>
                    </div>

                    {item.id !== undefined ? (
                      <button
                        type="button"
                        disabled={isResolvingSync || isSyncing}
                        onClick={() => void handleDiscardFailedItem(item)}
                        className="clay-press inline-flex items-center gap-1 rounded-[8px] px-2.5 py-1.5 min-h-[32px] text-[11px] font-bold cursor-pointer shrink-0 disabled:opacity-50"
                        style={{
                          background: 'var(--debt-tint)',
                          color: 'var(--debt)',
                          border: '1px solid var(--debt-border)',
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Buang</span>
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>

              <ClayButton
                variant="secondary"
                size="sm"
                fullWidth
                loading={isResolvingSync}
                disabled={isSyncing || !isOnline}
                onClick={() => void handleRetryFailedItems()}
              >
                Coba Ulang Item Gagal
              </ClayButton>
            </div>
          ) : null}

          <ClayButton
            variant="secondary"
            size="md"
            fullWidth
            loading={isSyncing}
            leftIcon={<RefreshCw className="w-4 h-4" />}
            onClick={() => void onManualSync()}
          >
            Sinkronkan Sekarang
          </ClayButton>
        </ClayCard>
      </section>

      {/* KEAMANAN */}
      <section className="flex flex-col gap-2">
        <h2
          className="m-0 px-1 text-xs font-semibold uppercase tracking-wider"
          style={{ color: 'var(--text-secondary)' }}
        >
          Keamanan
        </h2>
        <ClayCard padding="none" className="overflow-hidden">
          <button
            type="button"
            onClick={() => setPasswordModalOpen(true)}
            className="clay-press w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer bg-transparent hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-primary)' }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <span
                className="w-9 h-9 rounded-[10px] inline-flex items-center justify-center shrink-0"
                style={{
                  background: 'var(--primary-tint)',
                  color: 'var(--primary)',
                }}
              >
                <Lock className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="text-sm font-semibold tracking-tight">Ganti Kata Sandi</div>
                <div
                  className="text-xs truncate mt-0.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Perbarui kata sandi masuk warung
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
          </button>
        </ClayCard>
      </section>

      {/* APLIKASI: TEMA DARK/LIGHT + PWA */}
      <section className="flex flex-col gap-2">
        <h2
          className="m-0 px-1 text-xs font-semibold uppercase tracking-wider"
          style={{ color: 'var(--text-secondary)' }}
        >
          Aplikasi
        </h2>
        <ClayCard padding="none" className="overflow-hidden">
          <div className="px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span
                className="w-9 h-9 rounded-[10px] inline-flex items-center justify-center shrink-0"
                style={{
                  background: 'var(--primary-tint)',
                  color: 'var(--primary)',
                }}
              >
                {isDark ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
              </span>
              <div className="min-w-0">
                <div
                  className="text-sm font-bold tracking-tight"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Tema Tampilan
                </div>
                <div
                  className="text-xs truncate mt-0.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {isDark ? 'Gelap' : 'Terang'}
                </div>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={isDark}
              aria-label="Ganti tema Gelap atau Terang"
              onClick={() => {
                toggleTheme();
                showToast({
                  message: isDark ? 'Tema Terang diaktifkan' : 'Tema Gelap diaktifkan',
                  tone: 'success',
                });
              }}
              className="relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors"
              style={{
                background: isDark ? 'var(--primary)' : 'var(--bg-subtle)',
                border: `1px solid ${isDark ? 'transparent' : 'var(--border-strong)'}`,
              }}
            >
              <span
                aria-hidden="true"
                className={`inline-block h-5 w-5 rounded-full transition-transform ${
                  isDark ? 'translate-x-5' : 'translate-x-0.5'
                }`}
                style={{
                  background: 'var(--surface-white)',
                  boxShadow: 'var(--shadow-sm)',
                }}
              />
            </button>
          </div>

          <div
            className="px-4 py-3.5 flex items-center justify-between gap-3"
            style={{ borderTop: '1px solid var(--border)' }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <span
                className="w-9 h-9 rounded-[10px] inline-flex items-center justify-center shrink-0"
                style={{
                  background: 'var(--primary-tint)',
                  color: 'var(--primary)',
                }}
              >
                <Bell className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div
                  className="text-sm font-bold tracking-tight"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Notifikasi Pengingat
                </div>
                <div
                  className="text-xs line-clamp-2 leading-snug mt-0.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {notifPengingatAktif
                    ? izinNotifikasi === 'denied'
                      ? 'Izin diblokir — pengingat tampil di dalam aplikasi'
                      : izinNotifikasi === 'unsupported'
                        ? 'Perangkat ini tidak mendukung notifikasi'
                        : 'Ingatkan saat kasbon jatuh tempo'
                    : 'Dimatikan'}
                </div>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={notifPengingatAktif}
              aria-label="Nyalakan atau matikan notifikasi pengingat"
              onClick={() => void handleToggleNotifPengingat()}
              className="relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors"
              style={{
                background: notifPengingatAktif ? 'var(--primary)' : 'var(--bg-subtle)',
                border: `1px solid ${notifPengingatAktif ? 'transparent' : 'var(--border-strong)'}`,
              }}
            >
              <span
                aria-hidden="true"
                className={`inline-block h-5 w-5 rounded-full transition-transform ${
                  notifPengingatAktif ? 'translate-x-5' : 'translate-x-0.5'
                }`}
                style={{
                  background: 'var(--surface-white)',
                  boxShadow: 'var(--shadow-sm)',
                }}
              />
            </button>
          </div>

          <div
            className="p-4 flex flex-col gap-3"
            style={{ borderTop: '1px solid var(--border)' }}
          >
            <div className="flex items-start gap-3">
              <span
                className="w-9 h-9 rounded-[10px] inline-flex items-center justify-center shrink-0"
                style={{
                  background: 'var(--primary-tint)',
                  color: 'var(--primary)',
                }}
              >
                <Smartphone className="w-4 h-4" />
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <div
                    className="text-sm font-bold tracking-tight"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Pintasan Layar Utama
                  </div>
                  {isInstalled ? <Badge variant="lunas" label="Terpasang" /> : null}
                </div>

                <div
                  className="text-xs mt-0.5 leading-snug"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {isInstalled
                    ? 'Aplikasi sudah terpasang di layar utama perangkat.'
                    : canPrompt
                      ? 'Buka Kasbonin langsung dari layar utama HP.'
                      : isIos
                        ? 'Tambahkan lewat tombol Bagikan di Safari.'
                        : 'Tambahkan lewat menu browser untuk akses cepat.'}
                </div>
              </div>
            </div>

            {!isInstalled ? (
              canPrompt ? (
                <ClayButton
                  variant="primary"
                  size="md"
                  fullWidth
                  loading={isPrompting}
                  leftIcon={<Download className="w-4 h-4" />}
                  onClick={() => void handleInstallShortcut()}
                >
                  Pasang Pintasan
                </ClayButton>
              ) : (
                <ClayButton
                  variant="secondary"
                  size="md"
                  fullWidth
                  onClick={() => setInstallGuideOpen(true)}
                >
                  Lihat Panduan Pemasangan
                </ClayButton>
              )
            ) : null}
          </div>

          {onOpenAbout ? (
            <button
              type="button"
              onClick={onOpenAbout}
              className="clay-press w-full p-4 flex items-center justify-between gap-3 text-left cursor-pointer bg-transparent hover:bg-[var(--bg-hover)] transition"
              style={{
                borderTop: '1px solid var(--border)',
                color: 'var(--text-primary)',
              }}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className="w-9 h-9 rounded-[10px] inline-flex items-center justify-center shrink-0"
                  style={{
                    background: 'var(--primary-tint)',
                    color: 'var(--primary)',
                  }}
                >
                  <Info className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold tracking-tight">Tentang Aplikasi</div>
                  <div
                    className="text-xs line-clamp-2 leading-snug mt-0.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {`Kasbonin ${APP_VERSION} · Tim Pengembang`}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
            </button>
          ) : null}
        </ClayCard>
      </section>

      {/* BANTUAN ADMIN (hanya tampil bagi warung aktif bila adminWhatsapp diisi oleh Admin) */}
      {adminHelpUrl ? (
        <section className="flex flex-col gap-2">
          <h2
            className="m-0 px-1 text-xs font-semibold uppercase tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            Bantuan Admin
          </h2>
          <ClayCard padding="md" className="flex flex-col gap-3">
            <div className="flex items-start gap-3">
              <span
                className="w-9 h-9 rounded-[10px] inline-flex items-center justify-center shrink-0"
                style={{
                  background: 'var(--paid-tint)',
                  color: 'var(--paid)',
                }}
              >
                <MessageCircle className="w-4 h-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div
                  className="text-sm font-bold tracking-tight"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Butuh Bantuan Akun?
                </div>
                <div
                  className="text-xs mt-0.5 leading-snug"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Hubungi Admin Kasbonin terkait kuota penyimpanan, akun, atau kendala aplikasi.
                </div>
              </div>
            </div>

            <a
              href={adminHelpUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="clay-press min-h-[44px] px-4 py-2 rounded-[11px] text-sm font-bold inline-flex items-center justify-center gap-2 no-underline transition"
              style={{
                background: 'var(--paid-tint)',
                color: 'var(--paid)',
                border: '1px solid var(--paid-border)',
              }}
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>Hubungi Admin via WhatsApp</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-80" />
            </a>
          </ClayCard>
        </section>
      ) : null}

      <div className="pt-2">
        <ClayButton
          variant="debt"
          size="lg"
          fullWidth
          leftIcon={<LogOut className="w-4 h-4" />}
          onClick={onRequestLogout}
        >
          Keluar dari Akun
        </ClayButton>
      </div>
    </AppShell>
  );
}
