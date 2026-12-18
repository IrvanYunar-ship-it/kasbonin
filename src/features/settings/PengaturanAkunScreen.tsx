import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronRight,
  Download,
  ExternalLink,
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
  IconButton,
} from '../../components/ui';
import { useOnlineStatus, usePwaInstall, useTheme, useToast } from '../../hooks';
import { bersihkanAntreanNamaWarung } from '../../services/kasbonService';
import { buatTautanWa, buatTeksWaBantuanAdmin } from '../../services/notaPrinter';
import { isValidNomorWa, normalisasiNomorWa } from '../../services/saldo';
import type { AuthMePatchRequest } from '../../types/api';
import type { SyncQueueItem, WarungSession } from '../../types/domain';
import { ChangePasswordModal } from './ChangePasswordModal';
import { InstallGuideModal } from './InstallGuideModal';
import { SettingsApiError, updateProfilWarungServer } from './settingsApi';
import {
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
  onBack: () => void;
  onSessionUpdated: (nextSession: WarungSession) => Promise<void>;
  onUpdateNamaLokal: (namaWarung: string) => Promise<WarungSession | null>;
  onManualSync: () => Promise<void>;
  onRequestLogout: () => void;
  onSessionExpired: () => Promise<void>;
}

export function PengaturanAkunScreen({
  session,
  adminWhatsapp = null,
  onBack,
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
  const [email, setEmail] = useState(session.email ?? '');
  const [ulangiEmail, setUlangiEmail] = useState('');
  const [nomorWa, setNomorWa] = useState(session.nomorWa ?? '');
  const [passwordSaatIni, setPasswordSaatIni] = useState('');
  const [formErrors, setFormErrors] = useState<ProfilWarungFormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSavingProfil, setIsSavingProfil] = useState(false);
  const [isResolvingSync, setIsResolvingSync] = useState(false);

  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);

  useEffect(() => {
    setNamaWarung(session.namaWarung);
    setEmail(session.email ?? '');
    setNomorWa(session.nomorWa ?? '');
    setUlangiEmail('');
    setPasswordSaatIni('');
  }, [session.namaWarung, session.email, session.nomorWa]);

  const currentProfil = {
    namaWarung: session.namaWarung,
    email: session.email ?? '',
    nomorWa: session.nomorWa ?? '',
  };

  const changes = detectProfilChanges({ namaWarung, email, nomorWa }, currentProfil);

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
      { namaWarung, email, ulangiEmail, nomorWa, passwordSaatIni },
      currentProfil,
    );
    setFormErrors(validationErrors);
    setServerError(null);
    if (Object.keys(validationErrors).length > 0) {
      return;
    }

    if (changes.requiresPassword && !isOnline) {
      setServerError('Mengubah email atau nomor WhatsApp memerlukan koneksi internet aktif.');
      return;
    }

    setIsSavingProfil(true);
    try {
      const trimmedNama = namaWarung.trim();
      const payload: AuthMePatchRequest = {};
      if (changes.namaChanged) {
        payload.namaWarung = trimmedNama;
      }
      if (changes.emailChanged) {
        payload.email = email.trim().toLowerCase();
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
            email: response.warung.email,
            nomorWa: response.warung.nomorWa,
            isActive: response.warung.isActive,
            accountStatus: response.warung.accountStatus,
          });
          setUlangiEmail('');
          setPasswordSaatIni('');
          showToast({
            message: changes.emailChanged
              ? 'Profil & email diperbarui · sesi perangkat lain diputus'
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
                : 'Gagal memperbarui email/nomor WhatsApp. Coba lagi saat koneksi stabil.',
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
          email: session.email,
        }),
      )
    : null;

  return (
    <AppShell
      topBar={
        <TopBar
          title="Pengaturan Akun"
          leftAction={
            <IconButton aria-label="Kembali ke beranda" onClick={onBack}>
              <ArrowLeft className="w-4 h-4" />
            </IconButton>
          }
        />
      }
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
      contentClassName="gap-5 pt-4 pb-6"
    >
      {/* PROFIL WARUNG */}
      <section className="flex flex-col gap-2">
        <h2
          className="m-0 px-1 text-xs font-extrabold uppercase tracking-wider"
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
              label="Email"
              type="email"
              inputMode="email"
              placeholder="Masukkan email akun"
              value={email}
              error={formErrors.email}
              disabled={isSavingProfil}
              onChange={(e) => {
                setEmail(e.target.value);
                clearFieldError('email');
                clearFieldError('ulangiEmail');
              }}
            />

            {changes.emailChanged ? (
              <ClayInput
                label="Ulangi Email Baru"
                type="email"
                inputMode="email"
                placeholder="Ketik ulang email baru"
                value={ulangiEmail}
                error={formErrors.ulangiEmail}
                disabled={isSavingProfil}
                onChange={(e) => {
                  setUlangiEmail(e.target.value);
                  clearFieldError('ulangiEmail');
                }}
              />
            ) : null}

            <ClayInput
              label="Nomor WhatsApp"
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
                    <span>Mengubah email atau nomor WA membutuhkan internet aktif.</span>
                  </div>
                ) : null}

                <ClayInput
                  type="password"
                  label="Password Saat Ini"
                  placeholder="Konfirmasi dengan password Anda"
                  autoComplete="current-password"
                  helperText={
                    changes.emailChanged
                      ? 'Perubahan email otomatis memutus sesi di perangkat lain.'
                      : 'Verifikasi keamanan sebelum menyimpan nomor WhatsApp.'
                  }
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
          className="m-0 px-1 text-xs font-extrabold uppercase tracking-wider"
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
                  className="flex items-center gap-1.5 text-xs font-extrabold"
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
          className="m-0 px-1 text-xs font-extrabold uppercase tracking-wider"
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
                <div className="text-sm font-bold tracking-tight">Ganti Password</div>
                <div
                  className="text-xs truncate mt-0.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Perbarui password masuk warung
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
          </button>
        </ClayCard>
      </section>

      {/* APLIKASI: MODE TERANG/GELAP + PWA */}
      <section className="flex flex-col gap-2">
        <h2
          className="m-0 px-1 text-xs font-extrabold uppercase tracking-wider"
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
                  Mode Gelap
                </div>
                <div
                  className="text-xs truncate mt-0.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {isDark ? 'Berry Velvet (Gelap)' : 'Violet Pink (Terang)'}
                </div>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={isDark}
              aria-label="Aktifkan Mode Gelap"
              onClick={() => {
                toggleTheme();
                showToast({
                  message: isDark ? 'Mode Terang diaktifkan' : 'Mode Gelap diaktifkan',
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
                  background: '#FFFFFF',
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
        </ClayCard>
      </section>

      {/* BANTUAN ADMIN (hanya tampil bagi warung aktif bila adminWhatsapp diisi oleh Admin) */}
      {adminHelpUrl ? (
        <section className="flex flex-col gap-2">
          <h2
            className="m-0 px-1 text-xs font-extrabold uppercase tracking-wider"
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
