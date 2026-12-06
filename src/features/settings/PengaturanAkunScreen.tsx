import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Download,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import { AppShell, TopBar } from '../../components/layout';
import {
  Badge,
  ClayButton,
  ClayCard,
  ClayInput,
  IconButton,
} from '../../components/ui';
import { useOnlineStatus, usePwaInstall, useToast } from '../../hooks';
import { bersihkanAntreanNamaWarung } from '../../services/kasbonService';
import type { WarungSession } from '../../types/domain';
import { ChangePasswordModal } from './ChangePasswordModal';
import { InstallGuideModal } from './InstallGuideModal';
import { RecoveryCodeRegenerateModal } from './RecoveryCodeRegenerateModal';
import { SettingsApiError, updateNamaWarungServer } from './settingsApi';
import { formatLastSynced, validateNamaWarung } from './settingsUtils';

export interface PengaturanAkunScreenProps {
  session: WarungSession;
  onBack: () => void;
  onSessionUpdated: (nextSession: WarungSession) => Promise<void>;
  onUpdateNamaLokal: (namaWarung: string) => Promise<WarungSession | null>;
  onManualSync: () => Promise<void>;
  onRequestLogout: () => void;
  onSessionExpired: () => Promise<void>;
}

export function PengaturanAkunScreen({
  session,
  onBack,
  onSessionUpdated,
  onUpdateNamaLokal,
  onManualSync,
  onRequestLogout,
  onSessionExpired,
}: PengaturanAkunScreenProps) {
  const { isOnline, isSyncing, pendingCount, lastSyncedAt } = useOnlineStatus();
  const { platform, isIos, isSafariIos, isInstalled, canPrompt, isPrompting, promptInstall } =
    usePwaInstall();
  const { showToast } = useToast();

  const [namaWarung, setNamaWarung] = useState(session.namaWarung);
  const [namaError, setNamaError] = useState<string | undefined>(undefined);
  const [isSavingNama, setIsSavingNama] = useState(false);

  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [recoveryModalOpen, setRecoveryModalOpen] = useState(false);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);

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

  useEffect(() => {
    setNamaWarung(session.namaWarung);
  }, [session.namaWarung]);

  const hasNamaChanged =
    namaWarung.trim().length > 0 && namaWarung.trim() !== session.namaWarung;

  const handleSaveNamaWarung = async (event: FormEvent) => {
    event.preventDefault();
    if (isSavingNama) return;

    const error = validateNamaWarung(namaWarung);
    setNamaError(error);
    if (error) return;

    const trimmed = namaWarung.trim();
    if (trimmed === session.namaWarung) {
      showToast({
        message: 'Nama warung tidak berubah',
        tone: 'info',
      });
      return;
    }

    setIsSavingNama(true);
    try {
      if (isOnline) {
        try {
          const response = await updateNamaWarungServer({ namaWarung: trimmed });
          await bersihkanAntreanNamaWarung(session.idWarung);
          await onSessionUpdated({
            ...session,
            namaWarung: response.warung.namaWarung,
          });
          showToast({
            message: 'Nama warung berhasil diperbarui',
            tone: 'success',
          });
          return;
        } catch (err) {
          if (err instanceof SettingsApiError) {
            if (err.status === 401) {
              await onSessionExpired();
              return;
            }
            if (err.status === 400 || err.status === 409) {
              setNamaError(err.message);
              return;
            }
          }
          // Gangguan jaringan atau server sementara: simpan lokal & antrekan sync
        }
      }

      await onUpdateNamaLokal(trimmed);
      showToast({
        message: 'Nama warung disimpan lokal · akan disinkronkan saat online',
        tone: 'info',
      });
    } finally {
      setIsSavingNama(false);
    }
  };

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
          <RecoveryCodeRegenerateModal
            open={recoveryModalOpen}
            isOnline={isOnline}
            namaWarung={session.namaWarung}
            onClose={() => setRecoveryModalOpen(false)}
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
      <section className="flex flex-col gap-2">
        <h2
          className="m-0 px-1 text-xs font-extrabold uppercase tracking-wider"
          style={{ color: 'var(--text-secondary)' }}
        >
          Profil Warung
        </h2>
        <ClayCard padding="md">
          <form onSubmit={(e) => void handleSaveNamaWarung(e)} className="flex flex-col gap-3">
            <ClayInput
              label="Nama Warung"
              placeholder="Masukkan nama warung"
              value={namaWarung}
              error={namaError}
              disabled={isSavingNama}
              onChange={(e) => {
                setNamaWarung(e.target.value);
                if (namaError) setNamaError(undefined);
              }}
            />
            <ClayButton
              type="submit"
              variant={hasNamaChanged ? 'primary' : 'secondary'}
              size="md"
              fullWidth
              loading={isSavingNama}
              disabled={isSavingNama || !hasNamaChanged}
            >
              Simpan Nama Warung
            </ClayButton>
          </form>
        </ClayCard>
      </section>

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
              className="w-9 h-9 rounded-[12px] inline-flex items-center justify-center shrink-0"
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
              {pendingCount > 0 ? (
                <div
                  className="tabular text-xs font-bold mt-1"
                  style={{ color: 'var(--debt)' }}
                >
                  {`${pendingCount} catatan menunggu sinkron`}
                </div>
              ) : null}
            </div>
          </div>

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
            className="clay-press w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <span
                className="w-9 h-9 rounded-[12px] inline-flex items-center justify-center shrink-0"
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

          <button
            type="button"
            onClick={() => setRecoveryModalOpen(true)}
            className="clay-press w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer"
            style={{
              color: 'var(--text-primary)',
              borderTop: '1px solid var(--border-input)',
            }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <span
                className="w-9 h-9 rounded-[12px] inline-flex items-center justify-center shrink-0"
                style={{
                  background: 'var(--primary-tint)',
                  color: 'var(--primary)',
                }}
              >
                <KeyRound className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="text-sm font-bold tracking-tight">Kode Pemulihan</div>
                <div
                  className="text-xs truncate mt-0.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Buat kode pemulihan baru
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
          </button>
        </ClayCard>
      </section>

      <section className="flex flex-col gap-2">
        <h2
          className="m-0 px-1 text-xs font-extrabold uppercase tracking-wider"
          style={{ color: 'var(--text-secondary)' }}
        >
          Aplikasi
        </h2>
        <ClayCard padding="md" className="flex flex-col gap-3">
          <div className="flex items-start gap-3">
            <span
              className="w-9 h-9 rounded-[12px] inline-flex items-center justify-center shrink-0"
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
        </ClayCard>
      </section>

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
